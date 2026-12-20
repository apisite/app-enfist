#!/usr/bin/env bash
set -euo pipefail
export GOWORK=off CGO_ENABLED=0
build=$PWD/.build
pgmig=d2f249bbacb16ac4f6f1c08c8551010ae0740601
src=$build/src/$pgmig

if [[ ! -d $src/.git ]]; then
  git clone --quiet --no-checkout https://github.com/pgmig/pgmig.git "$src"
fi
git -C "$src" checkout --quiet --detach "$pgmig"
git -C "$src" submodule update --init sql/pgmig
make -C "$src" gen-sql

build_pgmig() {
  go -C "$src" build -trimpath -mod=readonly -ldflags "-X main.version=${pgmig:0:7}" -o "$1/pgmig" ./cmd/pgmig
}

if [[ $# == 0 ]]; then
  apisite=v0.7.1
  GOBIN="$build/bin" go install -trimpath -ldflags "-X main.version=$apisite" "github.com/apisite/apisite@$apisite"
  build_pgmig "$build/bin"
else
  for arch in "$@"; do
    GOOS=linux GOARCH="$arch" build_pgmig "$build/linux/$arch"
  done
  for pkg in rpc enfist; do
    mkdir -p "$build/sql/$pkg"
    go -C "$src" run github.com/pgmig/gitinfo/cmd/gitinfo --root="$PWD/sql" --stdout "$pkg" > "$build/sql/$pkg/gitinfo.json"
  done
fi
