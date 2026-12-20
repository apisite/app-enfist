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

export PATH := $(CURDIR)/.build/bin:$(PATH)
export PGHOST PGPORT PGDATABASE PGUSER PGPASSWORD PGSSLMODE PGAPPNAME
export PGMIG APISITE IMAGE

.PHONY: help config deps-local db-init db-test db-test-upgrade test-integration test run-local dist build-dist up down

help:
	@grep -A1 '^## ' Makefile

## Create .env without overwriting existing settings
config:
	@umask 077; set -eC; password="$${PGPASSWORD:-$$(openssl rand -hex 16)}"; \
	  printf '%s\n' "PGHOST=$$PGHOST" "PGPORT=$$PGPORT" "PGDATABASE=$$PGDATABASE" \
	    "PGUSER=$$PGUSER" "PGPASSWORD=$$password" "PGSSLMODE=$$PGSSLMODE" \
	    "PGAPPNAME=$$PGAPPNAME" > "$(CFG)"

## Build pinned apisite and pgmig binaries in .build/bin
deps-local:
	bash scripts/build.sh

## Install or upgrade the SQL packages
db-init:
	sh scripts/db-init

## Test the installed packages
db-test:
	$(PGMIG) test rpc enfist

## Check upgrades and concurrent writes on a disposable database
db-test-upgrade:
	bash tests/upgrade.sh

## Test pages, editor and RPC on a disposable database
test-integration:
	node --test tests/integration.cjs

## Run all isolated tests
test: db-test-upgrade test-integration

## Run the server with the standard EnFiSt RPC paths
run-local:
	$(APISITE) --api.dsn=postgres:// --http.listen=$(HTTP_LISTEN) --rpc.prefix=/rpc

## Prepare pgmig and SQL metadata for Docker
dist:
	bash scripts/build.sh $(ARCH)

## Build a local image
build-dist: dist
	docker build --platform linux/$(ARCH) -t $(IMAGE) .

## Run the local image with Compose
up:
	docker compose up -d --wait --wait-timeout 30

## Remove the local Compose service
down:
	docker compose down
