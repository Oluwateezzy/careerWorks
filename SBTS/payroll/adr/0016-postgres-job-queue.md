# ADR-0016: Payroll work runs on a PostgreSQL job queue (supersedes ADR-0012)

- Status: Accepted · Date: 2026-11-16 · Supersedes: ADR-0012

## Context
The critical path ([13-critical-path-and-async-processing.md](../13-critical-path-and-async-processing.md)) showed long, all-or-nothing requests: publishing 2,000 payslips took 99 s in one request and one transaction (gunicorn stops requests at 120 s), the bank file 9 s, and a failure anywhere meant starting again. Side effects (e-mail) were sent inside transactions.

## Decision
- A `PayrollJob` table is the queue. `manage.py payroll_worker` processes claim one job at a time with `SELECT … FOR UPDATE SKIP LOCKED`, so any number of workers can run in parallel without double-processing.
- Jobs are created **in the same transaction** as the change that needs them (no lost or phantom jobs).
- Queued: calculate, each output file, the bank file, payslip publishing (a coordinator fanning out chunks of 200, each idempotent; the last chunk marks the version published). Quick state transitions (submit, approve, return) stay synchronous.
- Retries: transient errors retry with exponential back-off and jitter (5 s → 30 min cap) up to `max_attempts` per kind. Business refusals (ValidationError, PermissionDenied) are dead-lettered at once. Exhausted jobs are dead-lettered. The job's owner is notified; Accounting (`manage_payroll_jobs`) can replay or cancel.
- Workers reclaim jobs whose worker vanished (lock older than the kind's timeout). SIGTERM finishes the current job.
- Each attempt is recorded (`JobAttempt`: worker, timing, outcome, error, traceback).
- Handlers run as the user who queued the job, with the run's company selected, so the same permissions apply.
- No Celery/Redis broker: the database is already the source of truth, the outbox needs a table anyway, and volumes are small.

## Consequences
- + No request is long; failures retry by themselves; everything is visible on the Background jobs page.
- + Exactly one state-changing job per run at a time (lock key).
- − A worker process must run (Docker `worker` service, `make local-worker`).
- − Polling latency (≤ 5 s when idle). LISTEN/NOTIFY can be added if needed.
