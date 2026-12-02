# ADR-0018: Idempotency at every entry point

- Status: Accepted · Date: 2026-11-16

## Decision
Three layers, so a double click, a browser retry, an API retry or a redelivered job never does the work twice:
1. **HTTP:** state-changing payroll POSTs accept an idempotency key (`Idempotency-Key` header; payroll pages add a fresh `idempotency_key` to every form and block double submits). The first outcome is stored per user + key (`IdempotencyKey`) and replayed for the same request; reuse with a different body → 422; a duplicate while the first is running → 409. 5xx responses are not stored. Records expire after 24 h. The API requires the header.
2. **Queue:** jobs carry an idempotency key derived from the target and its revision (e.g. `calculate:<version>:<revision>`); enqueueing the same key returns the existing job.
3. **Handlers:** every job and outbox handler is idempotent (deterministic outputs, existing bank batch returned, published payslips skipped, notification/e-mail timestamps).
