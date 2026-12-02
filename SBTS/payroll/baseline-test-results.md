# Baseline Test Results (P0.3)

Recorded 2026-11-16 on `main` (base commit `31e9607` plus the Phase 0 changes), so later failures can be told apart from inherited ones.

**Environment:** macOS 13 (Intel), Python 3.12.16, PostgreSQL 16 (Homebrew), `make local-test` (smoke labels: `sbts_payroll` + 30 Horilla apps).

## Result

| Run | Runner | DB | Tests | Result |
|---|---|---|---|---|
| 1 | Django `DiscoverRunner` behaviour (before fix) | PostgreSQL | 215 | **4 errors**, and teardown crash: `database "test_nexushr" is being accessed by other users` |
| 2 | Same 19 auth/api tests | SQLite | 19 | OK. The bug is hidden on SQLite |
| 3 | `horilla.test_runner.HorillaTestRunner` | PostgreSQL | 215 | **OK, 0 failures, 0 errors.** Clean teardown. ~5 min wall time, mostly test-DB migrations; tests themselves take ~9 s |

## Inherited issues found and fixed in P0

| Issue | Symptom | Fix |
|---|---|---|
| APScheduler `BackgroundScheduler`s start at import time (`employee`, `pms`, `payroll`, `asset`, `attendance`, `recruitment` `scheduler.py`). 9 threads are live during tests | Jobs can run mid-test (flaky). Worker-thread connections block `DROP DATABASE` on Postgres | The runner stops all running schedulers before tests and terminates leftover sessions before teardown |
| `ThreadLocalMiddleware` stores the request in a `ContextVar` and never clears it. `HorillaModel.save()` sets `created_by` from it | After a test-client request, the next test's saves reference a rolled-back user. 4 FK errors on Postgres (`horilla_auth…test_login_without_employee_redirects_to_login`, `horilla_api…test_unauthenticated_gets_401`, `…test_unauthenticated_returns_401`, `…test_missing_manager_perm_returns_403`). Silent dangling FK on SQLite | The runner resets the request/company context in `startTest` and `stopTest` |
| PBKDF2 password hashing in tests (`Employee.save()` auto-creates a user) | ~470 ms per employee created | The runner switches to `MD5PasswordHasher` for tests only. Payroll factory: 595 → ~100 ms |

## Known, not fixed (out of P0 scope)

| Item | Detail |
|---|---|
| `horilla/urls.py` fails `black --check` | Already non-compliant before P0 (self-registration routes). The upstream `quality.yml` only triggers on `dev/v2.0`/`2.0`, so it doesn't run on `main`. Fix in a separate formatting commit if desired |
| Upstream workflows (`unit-tests.yml`, `quality.yml`, `docker-ci.yml`) don't trigger on `main` | Left unchanged. `sbts-payroll.yml` covers `main` |
| wkhtmltopdf not installed locally | PDF downloads fail locally. Not needed until P7. See `docs/LOCAL_SETUP.md` |
| PyMuPDF has no wheel for macOS 13 x86_64 | First `pip install` compiles it from source (~30 min). Later installs use pip's cache |
| `RuntimeWarning: Accessing the database during app initialization` | Emitted by an upstream `AppConfig.ready()`. Harmless |

## How to reproduce

```bash
make local-test                          # full smoke set
make local-test UNIT_LABELS=sbts_payroll # payroll only
```
