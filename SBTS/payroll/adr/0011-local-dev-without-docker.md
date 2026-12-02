# ADR-0011: Local development without Docker, on PostgreSQL

- Status: Accepted · Date: 2026-11-16

## Context
Developers need a fast loop without Docker. The settings fall back to SQLite when no DB env is set.

## Decision
- Local development uses Homebrew **PostgreSQL 16** (same major as Docker/prod), a Python 3.12 venv in `.venv`, and `runserver`. `scripts/setup_local.sh` and `make local-setup` / `make run` / `make local-test` automate it. See `docs/LOCAL_SETUP.md`.
- SQLite is **not supported** for `sbts_payroll`: we depend on partial unique indexes, exclusion constraints (`btree_gist` for non-overlapping effective dates) and `select_for_update`.
- Redis is optional locally. wkhtmltopdf is optional (needed only for PDF output tests, which are skipped automatically if it's missing).

## Consequences
- + Dev, CI and prod behave the same on constraints and locking.
- − Each developer installs Postgres. Covered by the script.
