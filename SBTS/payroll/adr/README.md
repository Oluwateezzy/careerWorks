# Architecture Decision Records: SBTS Payroll

Technical decisions the development team owns. Business decisions that need an owner outside the team are tracked in the [decision register](../05-decision-register.md).

| # | Decision | Status |
|---|---|---|
| [0001](0001-new-app-alongside-horilla-payroll.md) | New `sbts_payroll` app alongside Horilla `payroll` | Accepted |
| [0002](0002-decimal-money.md) | Decimal money, half-up rounding per line | Accepted |
| [0003](0003-run-versioning-and-immutability.md) | Versioned runs; immutable calculated/approved versions | Accepted |
| [0004](0004-segregation-of-duties-in-service-layer.md) | Segregation of duties enforced in service layer | Accepted |
| [0005](0005-rules-in-code-rates-in-config.md) | Rules in code, rates in effective-dated config | Accepted |
| [0006](0006-loan-ledger-append-only.md) | Append-only ICBM loan ledger | Accepted |
| [0007](0007-attendance-exceptions-never-auto-deduct.md) | Attendance exceptions never auto-deduct | Accepted |
| [0008](0008-hris-first-staged-imports.md) | HRIS-first; staged, validated imports | Accepted |
| [0009](0009-outputs-from-frozen-version.md) | Outputs from frozen version, reconciliation-gated | Accepted |
| [0010](0010-sensitive-data-access.md) | Bank and medical data restrictions | Accepted |
| [0011](0011-local-dev-without-docker.md) | Local dev without Docker, PostgreSQL only | Accepted |
| [0012](0012-synchronous-calculation.md) | Synchronous calculation (for now) | Superseded by 0016 |
| [0013](0013-bank-file-exporter-pluggable.md) | Pluggable bank-file exporters | Accepted |
| [0014](0014-roles-as-groups-with-custom-permissions.md) | Roles as Django groups + custom permissions | Accepted |
| [0015](0015-uuid-primary-keys.md) | UUID primary keys for payroll records | Accepted |
| [0016](0016-postgres-job-queue.md) | PostgreSQL job queue with retries and dead letters | Accepted |
| [0017](0017-transactional-outbox.md) | Transactional outbox for side effects | Accepted |
| [0018](0018-idempotency.md) | Idempotency at every entry point | Accepted |
| [0019](0019-optimistic-concurrency.md) | Optimistic concurrency on payroll versions | Accepted |
| [0020](0020-structured-logging.md) | Structured logging with correlation ids | Accepted |
| [0021](0021-keyset-pagination.md) | Keyset (cursor) pagination | Accepted |
| [0022](0022-rest-api.md) | REST API v1 | Accepted |

To add an ADR, copy the format (Context, Decision, Consequences, Alternatives), use the next number, and link it here. Never edit an accepted ADR's decision. Supersede it with a new one.
