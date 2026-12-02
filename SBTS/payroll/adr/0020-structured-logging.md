# ADR-0020: Structured logging with correlation ids

- Status: Accepted · Date: 2026-11-16

## Decision
- `CorrelationIdMiddleware` gives every request an id (accepting a well-formed `X-Request-ID`), returns it in the response, and stores it on every job and outbox event it creates; workers restore it, so one id traces a click through all background work.
- `log_event(event, **fields)` writes one line per business event: `job.enqueued/started/succeeded/retry/dead/reclaimed/replayed`, `outbox.dispatched/retry/dead`, `payroll.calculated`, `payslips.chunk_published`, `idempotency.replayed`, `worker.started/stopped`, `housekeeping`.
- Fields are ids, counts, durations and error types only. Never names, account numbers, per-employee amounts or medical details (tested).
- JSON on stdout in production (`PAYROLL_LOG_FORMAT=json`), readable text locally. Level via `PAYROLL_LOG_LEVEL`. Per-employee detail stays in the database (results, audit trail), not in logs.
- Queue health: `/sbts-payroll/jobs/health/` (JSON; 503 when the oldest job waits > 10 min, a job is stuck or outbox events are dead) and metrics on the Background jobs page.
