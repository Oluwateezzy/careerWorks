# SBTS Payroll: Test & Demonstration Strategy

Sign-off is based on working monthly and hourly payroll runs with reconciled totals, not on the interface (briefing section 6).

## 1. Test layers

| Layer | Scope | Tooling | Where | Gate |
|---|---|---|---|---|
| Engine unit | Pure calculation steps, money helpers | `django.test.SimpleTestCase` (no DB) | `sbts_payroll/tests/engine/` | Every PR |
| Golden files | 20-employee synthetic payroll → exact JSON output | `SimpleTestCase` + `tests/golden/*.json` | `tests/golden/` | Every PR. Changes need review |
| Service / DB | Workflow, SoD, supersede, imports, ledger constraints, reconciliation | `TestCase` on PostgreSQL | `tests/services/` | Every PR |
| Property | Invariants: ledger balance, R1–R7 reconciliation, rounding sums | `hypothesis` (add to dev requirements) | `tests/property/` | Every PR (bounded examples) |
| Permission / security | Role matrix, URL sweep, IDOR, masking, SoD bypass attempts | `TestCase` + test client | `tests/security/` | Every PR |
| Output | XLSX read-back totals, bank-file content, PDF smoke | openpyxl, python-docx. PDF tests skipped without wkhtmltopdf | `tests/outputs/` | Every PR |
| Performance | 2,000-employee calc + outputs | management command + timing | `tests/perf/` (tagged `perf`) | P4, P8, before go-live |
| UAT | Role-based scripts (section 3) | Manual on staging | — | P8 gate |
| E2E demo | Six briefing tests + full monthly & hourly runs (section 4) | Manual, observed | — | P9 gate |

Run locally: `make local-test UNIT_LABELS=sbts_payroll`. Exclude perf with `--exclude-tag=perf`.

## 2. Mandatory automated test catalogue

These must exist before the matching phase gate closes.

| Area | Test | Phase |
|---|---|---|
| Money | `money()` half-up rounding, float rejection, totals = Σ rounded lines | P4 |
| Profiles | Overlapping approved terms rejected. Maker ≠ checker. Bank fingerprint invalidation | P2 |
| Attendance | 12 day-scenario table. Exceptions never reduce pay without resolution. Role split for resolution | P3 |
| Imports | Unknown employee, closed period, bad numbers, duplicates, re-upload, promote-by-other-user | P3, P5 |
| Monthly pay | Unaffected by hours. Proration for joiner, leaver and change | P4 |
| Hourly pay | Rate × payable hours. Divisor from policy. Maternity hours excluded from normal pay | P4 |
| Maternity | Separate line at policy %. PAYE applied. ICBM paused | P4, P5 |
| PAYE / pension | Accounting worked examples to the kobo. EE/ER separate. PAYE support as employer cost | P4 |
| Negative net | Blocking exception. No silent trimming | P4 |
| Loans | Constraint blocks duplicate collection. Cap at balance. Hold, pause and settle. Supersede → reversal. Re-approve → no duplicate | P5 |
| Workflow | Every (state, action) pair. One `WorkflowAction` per transition | P6 |
| SoD | Preparer can't approve (including superuser). Submitter ≠ preparer. Override logged | P6 |
| Change control | One test per input type: change after calc/approval → supersede + re-review. Hash re-check | P6 |
| Reconciliation | R1–R7 hold on random data. A corrupted fixture fails the specific check | P7 |
| Outputs | Register XLSX totals. Bank total/count = register. Schedules = register columns. Journal balanced | P7 |
| Payment | Submission ≠ paid. All payees need an outcome. Failed list | P7 |
| Self-service | Own published payslips only. ID guessing → 404 | P7, P8 |
| Security | URL sweep covers 100% of routes. IDOR across company/employee. No unmasked account numbers in templates/logs | P8 |

## 3. UAT scripts (P8)

Each role runs its script on staging with the demo dataset and signs the result. The current step-by-step script with expected figures is the interactive walkthrough ([15-validation-walkthrough.html](15-validation-walkthrough.html)). The outline is below.

| Role | Script outline |
|---|---|
| HR | Review seeded profiles → correct a salary term (maker) → have it approved (checker) → confirm joiner/leaver events → resolve leave conflicts → HR sign-off |
| Operations | Open period dashboard → resolve missing punch / roster mismatch with evidence → bulk-accept clean days → Ops sign-off |
| Accounting (preparer) | Load PAYE/pension tables (maker) → calculate → inspect trace for 3 employees → check variance vs last month → submit for approval → handle a return → recalc → resubmit |
| Approver | Review reconciliation panel and variance → return once with a reason → approve the new version → confirm they cannot approve a version they edited |
| Loan record owner | Import a schedule → verify an opening balance (as a different user) → place a hold → view a statement after payroll |
| Abess | Download bank file → mark submitted with bank reference → record outcomes incl. one failure |
| Employee (×2) | Log in → see only their own published payslip → download PDF → cannot open the other employee's payslip by URL |

## 4. Demonstration plan (P9): the six briefing tests

Accounting pre-computes the expected figures for each case and seals them before the demo. The step-by-step script with verified figures is [09-demonstration-script.md](09-demonstration-script.md).

| # | Briefing test | Setup in demo dataset | What we show | Pass criteria |
|---|---|---|---|---|
| 1 | Monthly employee | Monthly employee with Basic/Housing/Transport, pension, PAYE | Profile → result trace → payslip → register row | Gross, PAYE, pension EE/ER and net equal the expected figures. Payslip = register row |
| 2 | Hourly employee | Hourly, reference salary ÷ 140, approved payable hours incl. one resolved exception | Attendance summary → rate derivation → payslip | Earnings = rate × approved hours. Pending/unresolved hours not paid |
| 3 | Loan case | Two employees: one active ICBM loan, one on hold. Plus a recalculation after approval | Ledger before → payroll → ledger after → supersede & re-approve → ledger | Collection correct and capped. Held loan not collected. Exactly one un-reversed collection per loan/period. Balance updated |
| 4 | Attendance exception | Missing punch + roster mismatch on an hourly employee, absence on a monthly employee | Exceptions flagged → resolution with evidence | Nothing deducted until resolved. Resolution audited with actor |
| 5 | Approval and change | Preparer tries to approve → blocked. Approver approves. HR changes an adjustment after approval | Error message. Version superseded. New approval required | SoD enforced in the backend (also via a direct POST). Timeline shows all actors |
| 6 | Final outputs | Approved run | Generate payslips, register, employer-cost report, bank file, PAYE/pension/loan schedules, journal | R1–R7 all pass. Register net = bank total. Schedules = payslip deductions. All artifacts reference the same version and batch reference |

Then the two complete runs:

- **Complete monthly payroll** (P9.3) and **complete hourly payroll** (P9.4): approved inputs → calculation → Ops/HR review → Accounting preparation → independent approval → bank file → payment outcome → published payslips → reconciliation report signed.

## 5. Test data rules

- No real personal data in fixtures, golden files or the repo. Use synthetic names, `TIN-TEST-xxxx` and fake account numbers that fail checksum on purpose.
- Production-copy testing (P1.3, P9.5) happens only on an access-controlled environment, with the copy anonymised except where Accounting needs real values for the parallel run.
