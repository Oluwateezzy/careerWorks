# ADR-0019: Optimistic concurrency on payroll versions

- Status: Accepted · Date: 2026-11-16

## Decision
- `PayrollVersion.revision` increases whenever its status, input hash or calculation changes (in `save()`, so no code path can forget).
- Run-page forms post the revision the user saw; the API takes `If-Match: "rev-N"` and returns `ETag`. A stale revision is refused (`Conflict`, HTTP 409 / a clear message) instead of acting on figures the user never saw.
- Row locks (`select_for_update`) still serialise concurrent writers; the job lock key keeps one state-changing job per run.
