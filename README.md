# EnFiSt

EnFiSt stores environment files in PostgreSQL and exposes a web editor
and six [RPC methods](sql/enfist/METHODS.md). It runs on
[apisite](https://github.com/apisite/apisite). Templates and browser
assets are local, including the stylesheet.

The stylesheet, theme switcher and GitHub icon come from the pinned
[dcape-app-narra](https://github.com/dopos/dcape-app-narra) submodule.
`make assets` copies these three files into `static/`. It runs automatically
with `deps-local`, `run-local`, `test-integration` and `dist`. The installed
application and the Docker image serve all assets locally and run without
a Narra server. Edit EnFiSt-specific styles in `static/style.css`.

The theme follows your system settings until you choose light or dark
with the ☀️ / 🌙 button in the header. EnFiSt and dcape-app-narra share the
`narra-theme` preference in local storage when served on the same origin.

The editor requires a nonblank tag and contents to save a new file or
save under a different tag. Saving empty or whitespace-only contents under
the original tag requires confirmation. **Reset** restores the last saved
tag and contents.

**Files can contain credentials.** Only allow trusted callers to reach the
service. EnFiSt relies on the deployment for authentication. Protect the
editor, API documentation and RPC endpoints together. Keep the database
credentials and local `.env` out of version control.

## Installation

Use Git, Bash, Make, Go 1.26 or newer and a PostgreSQL database owned by
the application role. For local use, `make deps-local`
installs apisite v0.7.1 with `go install` and builds pgmig from a pinned
checkout under `.build/src`. Both binaries go into `.build/bin`.

```sh
git clone --branch main --recursive https://github.com/apisite/app-enfist.git
cd app-enfist
make deps-local
make config
```

For an existing checkout, run `git submodule update --init --recursive`
after pulling changes. If you launch apisite directly, run `make assets`
before starting it.

Edit the generated `.env` before installing. Use `PGHOST`, `PGPORT`,
`PGDATABASE`, `PGUSER`, `PGPASSWORD` and `PGSSLMODE`. Alternatively, skip
`make config` and provide these variables in the environment. Values in
`.env` take precedence over the environment. Set an appropriate TLS mode
for remote PostgreSQL connections. Local development defaults to `disable`.

```sh
make db-init
make db-test
make run-local
```

Open [the file list](http://127.0.0.1:8080/) or
[the method catalog](http://127.0.0.1:8080/api/). Override the local
listener with `make run-local HTTP_LISTEN=127.0.0.1:8081`.
To use existing binaries, skip `deps-local` and pass `APISITE` and
`PGMIG` as executable paths to make. The pgmig CLI must embed SQL core
v0.35 or later.

## Upgrading from v0.6.12

Back up the database and stop the old service. After updating this
checkout, run

```sh
git submodule sync --recursive
git submodule update --init --recursive
make deps-local
make db-init
make db-test
```

Use the existing connection settings and owner. The installer updates the
embedded pgmig core first, then installs `rpc` and `enfist` in one transaction.
It keeps the table `pers.enfist_tag` and its data. Retire the old Poma
installer. See the [SQL package notes](sql/enfist/README.md).

## Docker and dcape

```sh
make build-dist
docker compose run --rm app make db-init
make up
# Stop and remove the service when finished
make down
```

Use Docker Compose with support for `start_interval` and `--wait`. `make up` waits for an HTTP response from
`/rpc/tag_count`. Use a `PGHOST` reachable from inside the container. For PostgreSQL on the
host set `PGHOST=host.docker.internal` in the Compose environment. For an
existing Docker network set `DCAPE_NET` to its name and `PGHOST` to the
database service name. The Compose service publishes only on loopback,
port `APP_PORT` (default 8080). The [Dockerfile](Dockerfile) uses
`ghcr.io/apisite/apisite:v0.7.1` as its base. The container runs the same
`make db-init` and `make db-test` targets as a local checkout.
Only pgmig is compiled locally for the image. Run `make dist ARCH="amd64 arm64"`
to prepare the web assets, pgmig and SQL metadata before a multi-platform Buildx build.

For the [dcape deployment](https://github.com/dopos/dcape/tree/master/apps/enfist),
update the deployment when switching images.

* Run `docker compose run --rm config make db-init` for database setup.
* Use the image's default command. Remove the old `--db.schema`,
  `--http_addr` and `GIN_MODE` settings.
* Keep authentication and strip the public `/conf` prefix at the proxy.
  Relative links also work at the site root. The application expects
  `/rpc` on the backend. Keep the trailing slash in the public URL `/conf/`.

## Using the API

The list accepts a PostgreSQL regular expression as the mask. Click a tag
to open its file. Saving under another name writes to that name and leaves
the original in place. Write to the source tag when viewing an alias.

Use GET for reads and POST with a JSON object for writes. The default
POST limit is 1 MiB including JSON encoding. Set `HTTP_MAX_BODY_BYTES`
to change it. A successful `tag_set` returns `true` on creation and
`false` on replacement. The method catalog links directly to
`/rpc/func_args` and `/rpc/func_result`.

```sh
curl -fsS http://127.0.0.1:8080/rpc/tag
curl -fsS --get --data-urlencode code=demo http://127.0.0.1:8080/rpc/tag_vars
```

## Tests

Use a test server with PostgreSQL client tools, access to the `postgres`
database and permission to create databases. The suite creates and removes
its own databases. After `make deps-local`, use Node.js 22 or newer and npm.

```sh
npm ci --prefix tests
tests/node_modules/.bin/playwright-core install chromium
make test
```

To use an existing Chromium browser, skip the browser install and set
`CHROMIUM_PATH` to its executable. Run either suite separately with
`make db-test-upgrade` (SQL migration and 16 concurrent writers) or
`make test-integration` (real HTTP server, RPC and browser tests under
a simulated `/conf/` mount).

## License

The MIT License (MIT), see [LICENSE](LICENSE).

Copyright (c) 2018 Aleksei Kovrizhkin <lekovr+apisite@gmail.com>
