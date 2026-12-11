# Enterprise Security, Regulatory Governance & Intelligence (`/SBTS`)

[![Portfolio Category](https://img.shields.io/badge/Domain-Cybersecurity%20%26%20Governance-blue.svg)](#overview)
[![Frameworks](https://img.shields.io/badge/Frameworks-CBN%20CSAT%20%7C%20ISO%2027001%20%7C%20FFIEC-green.svg)](#subsystem-directory-structure)
[![Tech Stack](https://img.shields.io/badge/Stack-NestJS%20%7C%20Prisma%20%7C%20Django%205.2%20%7C%20PostgreSQL%20%7C%20Next.js%20%7C%20WebRTC-navy.svg)](#architecture--security-matrices)

This domain houses enterprise compliance automation platforms, statutory cybersecurity rules engines, and security intelligence systems engineered for banking regulators, enterprise organizations, and democratic governance bodies.

---

## Overview

The `/SBTS` domain encompasses five flagship initiatives:
1. **CBN CSAT**: Central Bank of Nigeria Cybersecurity Self-Assessment Tool rules engine (FFIEC CAT foundation).
2. **ISO 27001**: Enterprise ISMS compliance platform with dynamic Annex A 30/70 scoring and automated SoA governance.
3. **ElectionsSentinel360 (ES360)**: Real-time election security, statutory over-voting fraud detection, and OSINT stream ingestion.
4. **SBTS Payroll (`sbts_payroll`)**: NexusHR / Django 5.2 payroll engine with monthly/hourly pay, append-only ICBM loan ledger, two-person SoD workflow, and async outbox processing.
5. **In-App Calling**: Encrypted browser-to-browser audio calls inside Sentinel360: WebRTC over a self-hosted coturn relay (DTLS-SRTP, relay-only ICE), a separate calls service sized for 10,000 concurrent calls, a Redis agent line shared with the Asterisk phone desk, in-browser recording, and in-DC transcription.

---

## Subsystem Directory Structure

```
SBTS/
├── README.md                                 # Master domain overview & index (this file)
│
├── cbn-csat/                                 # Central Bank of Nigeria CSAT Rules Engine
│   ├── README.md                             # Engine architecture, threshold bands & math
│   ├── cbn-csat-implementation-plan.md       # Rules engine specification & scoring formulas
│   └── cbn-csat-backend-migration-tasks.md   # NestJS + Prisma backend migration roadmap
│
├── iso27001/                                 # ISO/IEC 27001:2022 ISMS Compliance Portal
│   ├── README.md                             # ISMS lifecycle, 30/70 formula & SoA governance
│   ├── iso27001-portal-redesign-tasks.md     # Portal redesign, Annex A scoring & SoA architecture
│   ├── iso27001-mock-removal-implementation.md # Hardening: replacing mock state with live APIs
│   └── iso27001-phase5-qa-acceptance.md      # Control A.5.1 acceptance test script & evidence
│
├── elections-sentinel/                       # ElectionsSentinel360 (ES360) Security Platform
│   ├── README.md                             # Platform architecture, statutory invariants & OSINT
│   ├── 01-requirements-and-core-entities.md  # Statutory foundation (Electoral Act 2026), ERD & RBAC
│   ├── 02-architecture-and-data-flow.md      # Streaming ingestion, geospatial index & state machine
│   ├── 03-implementation-plan.md             # Phased milestone delivery & situation room UI
│   ├── 04-security-architecture-review.md    # STRIDE threat modeling & anti-tamper controls
│   ├── 05-security-signoff-and-pentest-readiness.md # Vulnerability remediation & pentest sign-off
│   └── elections-sentinel360-live-data-sources-and-osint-strategy.pdf # OSINT collection strategy
│
├── payroll/                                  # SBTS Payroll Module (NexusHR / Django 5.2)
│   ├── README.md                             # Module overview, 4-role model & walkthrough guide
│   ├── 01-architecture.md                    # System design, Decimal engine, SoD workflow & HRIS integration
│   ├── 02-hris-data-assessment.md            # HRIS schema gap assessment & data ownership matrix
│   ├── 03-implementation-plan.md             # Phases P0–P9 roadmap, validation criteria & phase gates
│   ├── 04-test-strategy.md                   # Unit, golden-file, service, property, security & perf suites
│   ├── 05-decision-register.md               # Business decision register (DEC-01 to DEC-19)
│   ├── 08-security-review.md                 # OWASP ASVS 4.0 Level 2 security review & fixes
│   ├── 09-demonstration-script.md            # Live demonstration script for monthly & hourly runs
│   ├── 10-go-live-and-hypercare.md           # Parallel run procedure, go-live checklist & hypercare plan
│   ├── 11-server-deployment-docker.md        # Docker production/QA deployment & test data loading
│   ├── 13-critical-path-and-async-processing.md # Postgres job queue, outbox, idempotency & REST API v1
│   ├── 14-pages-roles-and-access.md          # 4-role access model, page inventory & two-person rules
│   ├── 15-validation-walkthrough.html        # Interactive step-by-step validation walkthrough
│   ├── 17-production-test-data.md            # Production deployment, marked test data & cleanup
│   ├── baseline-test-results.md              # P0.3 baseline test suite results & runner fixes
│   └── adr/                                  # Architecture Decision Records (ADR-0001 to ADR-0022)
│
├── in-app-calling/                           # Sentinel360 In-App Calling (WebRTC, coturn, NestJS calls service)
│   ├── README.md                             # Scope, short version, phase status & folders
│   ├── 00-codebase-analysis.md               # Existing telephony stack, reuse & defects found
│   ├── 01-decisions.md                       # Decisions D-01 to D-21, open questions & revisions
│   ├── 02-architecture.md                    # Components, call flows, state machines, security, media & sizing
│   ├── 03-implementation-plan.md             # Phases P0–P12 (+5A, 5B), local-first rules & readiness gate
│   ├── baseline/                             # Infra, network proof, browsers, calls-service load results
│   ├── compliance/                           # DPO brief, DPIA draft & privacy-notice draft (NDPA)
│   ├── checklists/                           # Phase 0 tracker & PSTN regression checklist
│   ├── requests/                             # Data-centre request for relay ports & second public IP
│   ├── tools/                                # Relay test page, temp coturn, TURN credentials, local stack
│   └── acceptance/                           # 20-call acceptance reports & local dry runs
│
└── audit-reports/                            # Penetration Testing & Endpoint Security Audits
    ├── README.md                             # Governance & audit summary
    └── backend-endpoints-audit-report.pdf    # REST API endpoints security audit report
```

---

## Master Document Matrix

| Initiative | Document | Category | Scope / Focus |
| :--- | :--- | :--- | :--- |
| **CBN CSAT** | [cbn-csat/README.md](./cbn-csat/README.md) | **Overview** | Inherent risk bands, 100% maturity gates, multi-tenant isolation |
| **CBN CSAT** | [cbn-csat/cbn-csat-implementation-plan.md](./cbn-csat/cbn-csat-implementation-plan.md) | **Rules Engine** | 102 Inherent Risk attributes, 504 Declarative statements, formulas |
| **CBN CSAT** | [cbn-csat/cbn-csat-backend-migration-tasks.md](./cbn-csat/cbn-csat-backend-migration-tasks.md) | **Backend Plan** | NestJS & Prisma migration roadmap, schema seeding, multi-tenancy |
| **ISO 27001** | [iso27001/README.md](./iso27001/README.md) | **Overview** | Annex A controls, 30/70 scoring model, Statement of Applicability |
| **ISO 27001** | [iso27001/iso27001-portal-redesign-tasks.md](./iso27001/iso27001-portal-redesign-tasks.md) | **Architecture** | Annex A scoring engine, SoA ownership workflows, Clause 4–10 linking |
| **ISO 27001** | [iso27001/iso27001-mock-removal-implementation.md](./iso27001/iso27001-mock-removal-implementation.md) | **Hardening** | Replacing mock generators and stubs with authenticated API calls |
| **ISO 27001** | [iso27001/iso27001-phase5-qa-acceptance.md](./iso27001/iso27001-phase5-qa-acceptance.md) | **QA Validation** | Control A.5.1 test script and mathematical scoring validation |
| **ES360** | [elections-sentinel/README.md](./elections-sentinel/README.md) | **Overview** | Situation room design, statutory over-voting fraud detection |
| **ES360** | [elections-sentinel/01-requirements-and-core-entities.md](./elections-sentinel/01-requirements-and-core-entities.md) | **Requirements** | Electoral Act 2026 §51(2) legal mapping, core entity model, RBAC |
| **ES360** | [elections-sentinel/02-architecture-and-data-flow.md](./elections-sentinel/02-architecture-and-data-flow.md) | **Architecture** | High-throughput observer ingestion, geospatial mapping, stream pipeline |
| **ES360** | [elections-sentinel/03-implementation-plan.md](./elections-sentinel/03-implementation-plan.md) | **Roadmap** | Multi-phase development roadmap and acceptance milestones |
| **ES360** | [elections-sentinel/04-security-architecture-review.md](./elections-sentinel/04-security-architecture-review.md) | **Threat Model** | STRIDE threat analysis, anti-tamper evidence verification |
| **ES360** | [elections-sentinel/05-security-signoff-and-pentest-readiness.md](./elections-sentinel/05-security-signoff-and-pentest-readiness.md) | **Pentest Sign-off**| Pentest readiness checklist and vulnerability remediation matrix |
| **ES360** | [elections-sentinel/elections-sentinel360-live-data-sources-and-osint-strategy.pdf](./elections-sentinel/elections-sentinel360-live-data-sources-and-osint-strategy.pdf) | **OSINT** | Real-time social media & news intelligence collection pipeline |
| **Payroll** | [payroll/README.md](./payroll/README.md) | **Overview** | NexusHR payroll engine, 4-role access model & walkthrough |
| **Payroll** | [payroll/01-architecture.md](./payroll/01-architecture.md) | **Architecture** | `sbts_payroll` Django app, Decimal engine, SoD workflow & outputs |
| **Payroll** | [payroll/02-hris-data-assessment.md](./payroll/02-hris-data-assessment.md) | **Data Assessment** | HRIS schema gap assessment & data ownership matrix |
| **Payroll** | [payroll/03-implementation-plan.md](./payroll/03-implementation-plan.md) | **Roadmap** | Phases P0–P9 tasks, validation criteria & phase gates |
| **Payroll** | [payroll/04-test-strategy.md](./payroll/04-test-strategy.md) | **QA / Testing** | Unit, golden-file, DB, property, security & perf test layers |
| **Payroll** | [payroll/05-decision-register.md](./payroll/05-decision-register.md) | **Governance** | Business decision register (`DEC-01` to `DEC-19`) |
| **Payroll** | [payroll/08-security-review.md](./payroll/08-security-review.md) | **Security Review** | OWASP ASVS 4.0 Level 2 review, findings (`S1`–`S10`) & tests |
| **Payroll** | [payroll/09-demonstration-script.md](./payroll/09-demonstration-script.md) | **Demo Script** | Six briefing tests & monthly/hourly live demo script |
| **Payroll** | [payroll/10-go-live-and-hypercare.md](./payroll/10-go-live-and-hypercare.md) | **Release Ops** | Parallel run procedure, go-live checklist & hypercare |
| **Payroll** | [payroll/11-server-deployment-docker.md](./payroll/11-server-deployment-docker.md) | **DevOps** | Docker Compose (`gunicorn`, PostgreSQL 16, Redis, nginx) setup |
| **Payroll** | [payroll/13-critical-path-and-async-processing.md](./payroll/13-critical-path-and-async-processing.md) | **Async & API** | Postgres job queue, outbox, idempotency, keyset paging & REST API v1 |
| **Payroll** | [payroll/14-pages-roles-and-access.md](./payroll/14-pages-roles-and-access.md) | **Access Control** | Four-role model, measured page matrix & two-person rules |
| **Payroll** | [payroll/15-validation-walkthrough.html](./payroll/15-validation-walkthrough.html) | **Walkthrough** | Interactive step-by-step HTML validation walkthrough |
| **Payroll** | [payroll/17-production-test-data.md](./payroll/17-production-test-data.md) | **Production Ops** | Production migration warnings, marked test data & cleanup |
| **Payroll** | [payroll/baseline-test-results.md](./payroll/baseline-test-results.md) | **Baseline QA** | P0.3 baseline test suite results & `HorillaTestRunner` fixes |
| **Payroll** | [payroll/adr/README.md](./payroll/adr/README.md) | **ADRs** | 22 Architecture Decision Records (`ADR-0001` to `ADR-0022`) |
| **In-App Calling** | [in-app-calling/README.md](./in-app-calling/README.md) | **Overview** | Internal-only web calls, scope after D-21, phase status & folders |
| **In-App Calling** | [in-app-calling/00-codebase-analysis.md](./in-app-calling/00-codebase-analysis.md) | **Analysis** | Existing JsSIP / Asterisk phone desk, reusable parts & defects |
| **In-App Calling** | [in-app-calling/01-decisions.md](./in-app-calling/01-decisions.md) | **Governance** | Decisions `D-01` to `D-21`: relay-only ICE, calls service, recording, NDPA |
| **In-App Calling** | [in-app-calling/02-architecture.md](./in-app-calling/02-architecture.md) | **Architecture** | Signalling, agent line state machine, media path, sizing & monitoring |
| **In-App Calling** | [in-app-calling/03-implementation-plan.md](./in-app-calling/03-implementation-plan.md) | **Roadmap** | Phases P0–P12 plus 5A/5B, task checks, local-first gate |
| **In-App Calling** | [in-app-calling/baseline/calls-load.md](./in-app-calling/baseline/calls-load.md) | **Load Testing** | 2,000 calls on 4 instances: router latency, memory & Redis per call |
| **In-App Calling** | [in-app-calling/tools/README.md](./in-app-calling/tools/README.md) | **Tooling** | Relay network test page, coturn & TURN credential tools, test-day runbook |
| **Audits** | [audit-reports/README.md](./audit-reports/README.md) | **Audits** | Security vulnerability governance & audit remediation |
| **Audits** | [audit-reports/backend-endpoints-audit-report.pdf](./audit-reports/backend-endpoints-audit-report.pdf) | **Report** | API endpoints security audit and penetration test report |

---

## Architectural Principles Across `/SBTS`

1. **Statutory Integrity**: Core business rules directly reflect published regulatory statutes (e.g., CBN circulars, ISO/IEC 27001:2022 standards, and Nigeria Electoral Act 2026).
2. **Deterministic Calculations**: No black-box scoring. Inherent risk formulas, maturity gates, and Annex A percentages are 100% deterministic and auditable.
3. **Defense-in-Depth & Data Isolation**: Multi-tenant database design prevents data cross-contamination between banking institutions and observer groups.
