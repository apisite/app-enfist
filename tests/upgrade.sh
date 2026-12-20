#!/usr/bin/env bash
# Run from the project root. All fixtures live in a new database.
set -euo pipefail
export PGDATABASE="enfist_upgrade_${BASHPID}_${RANDOM}"
createdb --maintenance-db=postgres "$PGDATABASE"
trap 'dropdb --maintenance-db=postgres "$PGDATABASE"' EXIT
psql=(psql -X -q -v ON_ERROR_STOP=1)
"${psql[@]}" <<'SQL'
-- Store layout shipped in app-enfist v0.6.12, including a dependent object.
CREATE SCHEMA pers;
CREATE TABLE pers.enfist_tag (
  code text PRIMARY KEY,
  alias_for text REFERENCES pers.enfist_tag(code),
  data text,
  updated_at timestamp(0) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO pers.enfist_tag VALUES
  ('original', NULL, E'X=1\nY="тест"\n', '2018-04-05'),
  ('ref', 'original', NULL, '2018-04-06'),
  ('_enfist_test0_', NULL, '', '2018-04-07'),
  ('XenfistYtest123', NULL, 'matched by old LIKE', '2018-04-08'),
  ('', NULL, 'legacy', '2018-04-09');
CREATE VIEW public.dependent AS SELECT * FROM pers.enfist_tag;
CREATE TABLE public.expected AS SELECT tableoid AS rel, * FROM pers.enfist_tag;
SQL

mig=${PGMIG:-pgmig}
"$mig" init pgmig
for op in init init test reinit; do
  if [[ $op == reinit ]]; then
    "$mig" reinit enfist
  else
    "$mig" "$op" rpc enfist
  fi
  "${psql[@]}" <<'SQL'
DO $$
BEGIN
  IF EXISTS (
    (TABLE public.expected EXCEPT SELECT tableoid,* FROM pers.enfist_tag)
    UNION ALL
    (SELECT tableoid,* FROM pers.enfist_tag EXCEPT TABLE public.expected)
  ) THEN
    RAISE EXCEPTION 'Migration changed the table or its contents';
  END IF;
  IF (SELECT count(*) FROM rpc.index(ARRAY['enfist'])) <> 6 THEN
    RAISE EXCEPTION 'Expected six registered methods';
  END IF;
END;
$$;
SQL
done
"$mig" --mig.test=90_cleanup.test.psql test enfist

# Concurrent creates must produce a single winner. Appends use a separate
# tag so that a replacement cannot legitimately overwrite another line.
"${psql[@]}" <<'SQL'
CREATE TABLE public.results (created boolean, appended boolean);
INSERT INTO pers.enfist_tag(code, data) VALUES ('events', 'start');
SQL
workers=()
for i in {1..16}; do
  "${psql[@]}" -c "INSERT INTO public.results
    SELECT enfist.tag_set('race', '$i'), enfist.tag_append('events', '$i')" &
  workers+=("$!")
done
failed=0
for pid in "${workers[@]}"; do
  wait "$pid" || failed=1
done
if (( failed )); then exit 1; fi

"${psql[@]}" <<'SQL'
DO $$
BEGIN
  IF (SELECT count(*) FILTER (WHERE created) <> 1 OR
             count(*) FILTER (WHERE NOT created) <> 15 OR
             count(*) FILTER (WHERE appended) <> 16 FROM public.results) THEN
    RAISE EXCEPTION 'Unexpected concurrent write results';
  END IF;
  IF (SELECT array_agg(line::int ORDER BY line::int)
        FROM regexp_split_to_table(enfist.tag_vars('events'), E'\n') line
       WHERE line <> 'start') IS DISTINCT FROM ARRAY(SELECT generate_series(1, 16)) THEN
    RAISE EXCEPTION 'Lost or duplicated appends';
  END IF;
END;
$$;
SQL
