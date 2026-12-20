# Changelog

## [0.7.2] - 2026-12-20

### Upgrading from v0.7.1

* No database migration is required. The Docker image includes all shared
  assets and runs without a Narra server.
* For source builds, run `git submodule update --init --recursive` after
  pulling changes to fetch the new `narra` submodule. The Makefile copies
  the shared stylesheet, theme switcher and GitHub icon into `static/`
  automatically. Run `make assets` if you start apisite directly.

### Changed

* The header links to DCAPE, the EnFiSt file list and the API catalog.
  The footer shows the GitHub repository icon and the apisite version.
* The API catalog displays one card per method on narrow screens. On
  wider screens, only the description column wraps.
* The editor disables **Save** for blank tags and unchanged files.
  New files and files saved under another tag require nonblank contents.
  Clearing an existing file or replacing its contents with whitespace
  requires confirmation.
* **Reset** replaces **Cancel** and restores the last saved tag and contents.
  **Delete** stays hidden until the first successful save.

## [0.7.1] - 2026-12-20

This release only changes Docker image publishing. No database migration
is required when upgrading from v0.7.0.

### Fixed

* Publish `ghcr.io/apisite/app-enfist:latest` alongside the versioned image
  again. If you use `latest` and still run v0.6.12, follow the
  [upgrade instructions](https://github.com/apisite/app-enfist/blob/v0.7.0/README.md#upgrading-from-v0612)
  before switching to the new image.
* Include the repository description in the multi-platform image index
  so GitHub Container Registry can display it on the package page.

## [0.7.0] - 2026-12-20

### Upgrading from v0.6.12

* Back up the database and stop the old service. Follow the
  [upgrade instructions](README.md#upgrading-from-v0612) to sync the SQL
  submodules and run `make db-init` as the existing database owner. The
  migration preserves `pers.enfist_tag` and its data.
* Run `docker compose run --rm app make db-init` to upgrade with Docker.
  For dcape, use the `config` service for this command.
* For dcape, use the image's default command and remove `--db.schema`,
  `--http_addr` and `GIN_MODE`. Keep authentication enabled for all routes
  and strip the `/conf` prefix at the proxy.

### Added

* The editor and API catalog follow the system color scheme. A light or
  dark override is shared with dcape-app-narra on the same origin.
* SQL tests cover upgrades, repeated installation and concurrent writes.
  Run `make test-integration` locally for HTTP, RPC and browser tests under
  the `/conf/` prefix.

### Changed

* The Docker image is based on `ghcr.io/apisite/apisite:v0.7.1`. Local
  builds use the same version of apisite. Database setup now
  uses pgmig and the updated `rpc` and `enfist` packages in place of Poma.
* The API catalog links directly to `/rpc/func_args` and `/rpc/func_result`
  for method metadata. POST requests default to a 1 MiB body limit,
  configurable with `HTTP_MAX_BODY_BYTES`.
* Docker Compose binds to loopback by default and checks readiness through
  `/rpc/tag_count`. Published images target Linux amd64 and arm64. Support
  for ARMv7 images has ended.

### Fixed

* The editor keeps unsaved changes after a failed request. It treats a
  `false` result from `tag_set` as a successful replacement and restores the
  last saved contents on cancellation.
* Reads follow alias chains. Writes must target the source tag. Concurrent
  updates no longer delete and recreate the stored row.
* File navigation and RPC links work both at the site root and under
  `/conf/`.

## [0.6.12] - 2021-11-16

* Check out nested SQL submodules recursively when building Docker images.

## [0.6.11] - 2021-11-16

* Add Linux arm64 to the published Docker images.

## [0.6.10] - 2021-11-16

* Publish multi-platform Docker images for Linux amd64 and ARMv7 to GHCR.

## [0.6.4] - 2021-11-13

* Use the apisite v0.6.4 image from GHCR and pass the RPC schema through
  `--api.schema` in Docker Compose.

## [0.6.2] - 2019-11-07

* Use the `rpc` schema by default and update the Poma installer.
* Fix navigation links and improve form change handling.

## [0.6.1] - 2019-03-30

* Update to apisite v0.6.1 and adapt templates to tpl2x v0.2.1.

## [0.6] - 2019-03-27

* Migrate to apisite 0.6 with pgcall and tpl2x and add a 404 page.

## [0.5] - 2018-09-23

* Use `X-Forwarded-Host` in page titles when serving behind a proxy.

## [0.4] - 2018-09-23

* Update the file list, API catalog and footer layout.

## [0.3] - 2018-09-17

* Add support for dcape deployments.

## [0.2] - 2018-09-11

* Fix deployment settings and update SQL tests and installation instructions.

## [0.1] - 2018-09-09

* Initial proof of concept for storing environment files with a web
  interface and an API.

[0.7.2]: https://github.com/apisite/app-enfist/tree/v0.7.2
[0.7.1]: https://github.com/apisite/app-enfist/tree/v0.7.1
[0.7.0]: https://github.com/apisite/app-enfist/tree/v0.7.0
[0.6.12]: https://github.com/apisite/app-enfist/tree/v0.6.12
[0.6.11]: https://github.com/apisite/app-enfist/tree/v0.6.11
[0.6.10]: https://github.com/apisite/app-enfist/tree/v0.6.10
[0.6.4]: https://github.com/apisite/app-enfist/tree/v0.6.4
[0.6.2]: https://github.com/apisite/app-enfist/tree/v0.6.2
[0.6.1]: https://github.com/apisite/app-enfist/tree/v0.6.1
[0.6]: https://github.com/apisite/app-enfist/tree/v0.6
[0.5]: https://github.com/apisite/app-enfist/tree/v0.5
[0.4]: https://github.com/apisite/app-enfist/tree/v0.4
[0.3]: https://github.com/apisite/app-enfist/tree/v0.3
[0.2]: https://github.com/apisite/app-enfist/tree/v0.2
[0.1]: https://github.com/apisite/app-enfist/tree/v0.1
