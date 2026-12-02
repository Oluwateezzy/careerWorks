# ADR-0022: REST API v1 for payroll runs and jobs

- Status: Accepted · Date: 2026-11-16

## Decision
- DRF endpoints under `/sbts-payroll/api/v1/` (runs, results, actions, jobs). JWT or session authentication.
- The API calls the same services as the UI: permissions, segregation of duties, state machine, queue.
- One company per request: `X-Company-ID` (must be one of the user's companies) or the user's own company, set before any permission or query.
- POST requires `Idempotency-Key`; long work returns **202** with a job to poll; state changes accept `If-Match`. Errors: 400 business rule, 403 permission, 404 not found or other company, 409 conflict/busy/invalid transition, 422 key reuse.
- Lists use keyset pagination with `next`/`previous` links.
