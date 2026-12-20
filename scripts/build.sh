#!/usr/bin/env bash
# Build the same pinned commands for local use and for the release image.
set -euo pipefail
export GOWORK=off CGO_ENABLED=0
build=$PWD/.build
apisite=f12c5f055415fab218adbc3f4c09b63bd0ddda8b
pgmig=d2f249bbacb16ac4f6f1c08c8551010ae0740601

checkout() {
  local repo=$1 rev=$2 dir=$build/src/$2
  if [[ ! -d $dir/.git ]]; then
    git clone --quiet --no-checkout "https://github.com/$repo.git" "$dir"
  fi
  git -C "$dir" checkout --quiet --detach "$rev"
}
checkout apisite/apisite "$apisite"
checkout pgmig/pgmig "$pgmig"
git -C "$build/src/$pgmig" submodule update --init sql/pgmig
make -C "$build/src/$pgmig" gen-sql

compile() {
  local out=$1
  go -C "$build/src/$apisite" build -trimpath -mod=readonly -ldflags "-X main.version=${apisite:0:7}" -o "$out/apisite" .
  go -C "$build/src/$pgmig" build -trimpath -mod=readonly -ldflags "-X main.version=${pgmig:0:7}" -o "$out/pgmig" ./cmd/pgmig
}

if [[ $# == 0 ]]; then
  compile "$build/bin"
else
  for arch in "$@"; do
    GOOS=linux GOARCH="$arch" compile "$build/linux/$arch"
  done
  for pkg in rpc enfist; do
    mkdir -p "$build/sql/$pkg"
    go -C "$build/src/$pgmig" run github.com/pgmig/gitinfo/cmd/gitinfo --root="$PWD/sql" --stdout "$pkg" > "$build/sql/$pkg/gitinfo.json"
  done
fi
