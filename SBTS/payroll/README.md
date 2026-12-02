# SBTS Payroll Module: Documentation

Design and delivery docs for the SBTS payroll module (monthly and hourly pay, ICBM loans, approval workflow, bank and accounting outputs), built inside NexusHR.

**Start here (current, 2026-11-24):** NexusHR now runs with four roles (Super admin, Admin, HR, Employee), one company (SBTS) and only the pages SBTS uses.

- [14-pages-roles-and-access.md](14-pages-roles-and-access.md): every page, the four roles, how people and roles are created, what was switched off and how to switch it back, test data.
- [15-validation-walkthrough.html](15-validation-walkthrough.html): interactive step-by-step validation of the briefing deliverables with the four logins (shared copy: https://claude.ai/artifact/1p2D2rWEqiNBHNHH6dHbCz).
- Test data: `make local-demo STAGE=inputs RESET=1`.

The documents below are the design and delivery record of the first build (nine payroll roles, two companies). Design and decisions still apply; the old click-by-click guides (06, 07, 12) and per-role user guides were removed; 09–11 are marked where their logins changed.

| Document | Purpose | Audience |
|---|---|---|
| [01-architecture.md](01-architecture.md) | System design: app layout, domain model, calculation engine, workflow/state machine, security, outputs, HRIS integration | Developers, tech lead |
| [adr/](adr/README.md) | Architecture Decision Records (14 decisions) | Developers |
| [02-hris-data-assessment.md](02-hris-data-assessment.md) | What HRIS holds, what's missing or unverified, and owners (briefing deliverable 1) | Dev team, HR, Accounting |
| [03-implementation-plan.md](03-implementation-plan.md) | Phases P0–P9 with tasks, task validation criteria and phase gates, plus traceability to the briefing | Whole team, management |
| [04-test-strategy.md](04-test-strategy.md) | Test layers, mandatory test catalogue, UAT scripts, the six-test demonstration plan | Dev team, QA, stakeholders |
| [05-decision-register.md](05-decision-register.md) | Business decisions with owners, build-against defaults and the phase each one blocks | Management, HR, Accounting, dev lead |
| [08-security-review.md](08-security-review.md) | Phase 8 security review: findings, fixes, residual risks, automated security suites | Dev lead, management |
| [09-demonstration-script.md](09-demonstration-script.md) | Live demonstration of the six briefing tests and complete monthly/hourly runs, with verified expected figures (`make local-demo`) | Presenters, stakeholders |
| [10-go-live-and-hypercare.md](10-go-live-and-hypercare.md) | Parallel run procedure, go-live check and signed checklist, hypercare plan | Management, Accounting, dev lead |
| [11-server-deployment-docker.md](11-server-deployment-docker.md) | Deploy to a server with Docker and load the test users and test month for QA | System administrator, dev lead |
| [13-critical-path-and-async-processing.md](13-critical-path-and-async-processing.md) | Critical path analysis and the async design: queue, retries, dead letters, outbox, idempotency, concurrency, keyset pagination, logging, API | Developers, dev lead |
| [../LOCAL_SETUP.md](../LOCAL_SETUP.md) | Run the project locally without Docker | Developers |

**Principle:** sign off on a working end-to-end monthly and hourly payroll run with reconciled totals, not on screens.
