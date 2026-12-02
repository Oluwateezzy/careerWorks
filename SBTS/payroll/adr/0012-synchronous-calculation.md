# ADR-0012: Calculation runs synchronously in one transaction (for now)

- Status: **Superseded by [ADR-0016](0016-postgres-job-queue.md)** · Date: 2026-11-16

## Decision
- `services.calculate(version, actor)` runs in the request, inside `transaction.atomic()`, with the version row locked. It loads everything up front (prefetch, no N+1), runs the pure engine and bulk-inserts results.
- Budget: ≤ 60 s for 2,000 employees, with a performance test in P4.11. If exceeded, move it to a background job (the project already ships `django-apscheduler`) behind the same service function, with a `CALCULATING` status. The API does not change.
- No Celery. It is not in the stack and isn't justified at this scale.

## Consequences
- + Simple, transactional, easy to test.
- − Long requests at large scale. Monitored and covered by the escape hatch above.
