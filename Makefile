SHELL := /bin/bash
CFG ?= .env
-include $(CFG)

PGDATABASE ?= enfist
PGUSER ?= enfist
PGHOST ?= localhost
PGPORT ?= 5432
PGSSLMODE ?= disable
PGAPPNAME ?= app-enfist
APISITE ?= apisite
PGMIG ?= pgmig
HTTP_LISTEN ?= 127.0.0.1:8080
IMAGE ?= app-enfist:local
ARCH ?= $(shell go env GOARCH)

APISITE_VERSION := v0.7.1
PGMIG_REV := d2f249bbacb16ac4f6f1c08c8551010ae0740601
BUILD := $(CURDIR)/.build
PGMIG_SRC := $(BUILD)/src/$(PGMIG_REV)
PGMIG_BUILD = go -C "$(PGMIG_SRC)" build -trimpath -mod=readonly \
	-ldflags "-X main.version=$$(git -C "$(PGMIG_SRC)" rev-parse --short=7 HEAD)"

export PATH := $(BUILD)/bin:$(PATH)
export PGHOST PGPORT PGDATABASE PGUSER PGPASSWORD PGSSLMODE PGAPPNAME
export PGMIG APISITE IMAGE

.PHONY: help config assets pgmig-src deps-local db-init db-test db-test-upgrade test-integration test run-local dist build-dist up down

help:
	@grep -A1 '^## ' Makefile

## Create .env without overwriting existing settings
config:
	@umask 077; set -eC; password="$${PGPASSWORD:-$$(openssl rand -hex 16)}"; \
	  printf '%s\n' "PGHOST=$$PGHOST" "PGPORT=$$PGPORT" "PGDATABASE=$$PGDATABASE" \
	    "PGUSER=$$PGUSER" "PGPASSWORD=$$password" "PGSSLMODE=$$PGSSLMODE" \
	    "PGAPPNAME=$$PGAPPNAME" > "$(CFG)"

## Copy the shared UI files from the pinned Narra submodule
assets:
	@test -f narra/html/css/dcape.css || { echo "Run git submodule update --init narra" >&2; exit 1; }
	mkdir -p static/css static/images static/js/own
	cp narra/html/css/dcape.css static/css/
	cp narra/html/js/theme.js static/js/own/
	cp narra/html/images/github.svg static/images/

deps-local dist: export GOWORK := off
deps-local dist: export CGO_ENABLED := 0

pgmig-src:
	@test -d "$(PGMIG_SRC)/.git" || git clone --quiet --no-checkout https://github.com/pgmig/pgmig.git "$(PGMIG_SRC)"
	git -C "$(PGMIG_SRC)" checkout --quiet --detach $(PGMIG_REV)
	$(MAKE) -C "$(PGMIG_SRC)" gen-sql

## Build pinned apisite and pgmig binaries in .build/bin
deps-local: assets pgmig-src
	GOBIN="$(BUILD)/bin" go install -trimpath -ldflags "-X main.version=$(APISITE_VERSION)" github.com/apisite/apisite@$(APISITE_VERSION)
	$(PGMIG_BUILD) -o "$(BUILD)/bin/pgmig" ./cmd/pgmig

## Install or upgrade the SQL packages
db-init:
	$(PGMIG) init pgmig
	$(PGMIG) init rpc enfist

## Test the installed packages
db-test:
	$(PGMIG) test rpc enfist

## Check upgrades and concurrent writes on a disposable database
db-test-upgrade:
	bash tests/upgrade.sh

## Test pages, editor and RPC on a disposable database
test-integration: assets
	node --test tests/integration.cjs

## Run all isolated tests
test: db-test-upgrade test-integration

## Run the server with the standard EnFiSt RPC paths
run-local: assets
	$(APISITE) --api.dsn=postgres:// --http.listen=$(HTTP_LISTEN) --rpc.prefix=/rpc

## Prepare assets, pgmig and SQL metadata for Docker
dist: assets pgmig-src
	set -e; for arch in $(ARCH); do \
	  GOOS=linux GOARCH=$$arch $(PGMIG_BUILD) -o "$(BUILD)/linux/$$arch/pgmig" ./cmd/pgmig; \
	done
	set -e; for pkg in rpc enfist; do \
	  mkdir -p "$(BUILD)/sql/$$pkg"; \
	  go -C "$(PGMIG_SRC)" run github.com/pgmig/gitinfo/cmd/gitinfo \
	    --root="$(CURDIR)/sql" --stdout $$pkg > "$(BUILD)/sql/$$pkg/gitinfo.json"; \
	done

## Build a local image
build-dist: dist
	docker build --platform linux/$(ARCH) -t $(IMAGE) .

## Run the local image with Compose
up:
	docker compose up -d --wait --wait-timeout 30

## Remove the local Compose service
down:
	docker compose down
