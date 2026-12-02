# SBTS Payroll: Implementation Plan

Status: Proposed · Owner: Development Team · Last updated: 2026-11-16

This plan covers every deliverable in the *SBTS Payroll Module Development Team Briefing*. It builds on the [architecture](01-architecture.md) and [ADRs](adr/). Business inputs are tracked in the [decision register](05-decision-register.md) (DEC-xx), and tests in the [test strategy](04-test-strategy.md).

## How to read this plan

- **Phases** run in order. Each one ends with a **phase gate**: exit criteria that must all be true before the phase is closed. Some phases can overlap (see the dependency graph).
- **Tasks** have an ID (`P<phase>.<n>`), a description, and **validation criteria**: the objective check that the task is done. Every task must also meet the Definition of Done below.
- "Demo" in a criterion means it is shown to the named stakeholder, in the app, on the shared test environment.

### Definition of Done (applies to every task)

1. The code is merged to `main` through a reviewed PR. CI is green (unit tests, `manage.py check`, `makemigrations --check`).
2. New behaviour has automated tests. Money logic has worked-example tests with figures signed off by the decision owner where one exists.
3. Migrations are reversible, or marked irreversible with a reason.
4. Permissions are checked in both the view and the service. There are no unguarded endpoints (verified by `test_url_permissions`).
5. User-facing strings are translatable. The docs in `docs/payroll/` are updated if behaviour changed.

### Phase overview

| Phase | Name | Briefing section | Depends on | Indicative effort* |
|---|---|---|---|---|
| P0 | Foundations & local environment | — | — | 3 d |
| P1 | HRIS data assessment & app scaffold | 1, 5 (deliverable 1) | P0 | 5 d |
| P2 | Payroll profiles, statutory config & roles | 1A, 2 controls | P1 | 10 d |
| P3 | Monthly inputs & attendance reconciliation | 1B, 1C attendance rule | P2 | 12 d |
| P4 | Calculation engine (monthly, hourly, maternity, PAYE, pension) | 1C | P2 (P3 for integration) | 12 d |
| P5 | ICBM loan processing | 1D | P2, P4 | 10 d |
| P6 | Payroll runs, versioning & approval workflow | 2 workflow & controls | P3, P4, P5 | 10 d |
| P7 | Outputs, bank submission, payment outcome & publication | 2 steps 5–7, 3 | P6 | 12 d |
| P8 | Security hardening, audit, performance & UAT | 2 controls, 6 | P7 | 8 d |
| P9 | End-to-end demonstration, parallel run & go-live | 6 | P8 + all DEC closed | 5 d + parallel month |

\*Two developers. These are estimates for sequencing, not commitments. Re-estimate at the end of P1.

```
P0 ─► P1 ─► P2 ─┬─► P3 ─────────┐
                ├─► P4 ─► P5 ───┼─► P6 ─► P7 ─► P8 ─► P9
                └───────────────┘
(P3 and P4 can run in parallel once P2 is done; P4 integrates P3 output at P4.9)
```

---

## P0: Foundations & local environment

**Goal:** every developer can run, test and debug the system locally without Docker, against PostgreSQL. CI covers the new app.

| ID | Task | Validation criteria |
|---|---|---|
| P0.1 | Local non-Docker setup: `scripts/setup_local.sh`, `.env.local.example`, `make local-setup / run / local-test / local-shell / local-dbshell / local-reset-db`, `docs/LOCAL_SETUP.md` | On a clean macOS machine with Homebrew, `make local-setup && make run` serves http://localhost:8000 and reaches the Initialize Database screen. Re-running the script makes no changes and exits 0 |
| P0.2 | Fix missing dependency: `python-docx` (imported by `payroll/methods/bank_export_services.py`) added to `requirements.txt` | `python -c "import payroll.methods.bank_export_services"` succeeds in a fresh venv |
| P0.3 | Baseline test run: run `make local-test` (smoke labels) and record pre-existing failures in `docs/payroll/baseline-test-results.md` | The file lists pass/fail counts and each pre-existing failure, so new failures can be told apart from inherited ones |
| P0.4 | Enable `django.contrib.postgres` and a migration that creates the `btree_gist` extension (needed for non-overlapping effective dates) | `python manage.py migrate` on local and CI Postgres succeeds. `SELECT * FROM pg_extension WHERE extname='btree_gist'` returns a row |
| P0.5 | CI: add `sbts_payroll` to `SMOKE_LABELS` / `COV_SOURCE`. Make sure the unit-test workflow uses a Postgres service (not SQLite) for this app. Add `makemigrations --check` | A deliberately failing test in `sbts_payroll` makes CI red. A model change without a migration makes CI red |
| P0.6 | Shared test fixtures: `horilla/testkit/payroll.py` with `make_payroll_employee(pay_basis, salary/rate, bank, tin)` (existing HRIS models) and `make_period(year, month)` (a value object until the `PayPeriod` model lands in P3, then extended). Project test runner `horilla/test_runner.py`: stops import-time APScheduler jobs during tests, terminates leftover sessions before the Postgres test DB is dropped, uses a fast password hasher | Factory tests are green. Factory ≤ 150 ms per employee (Horilla `save()` signals and auditlog set the floor; 595 ms before the fast hasher). `manage.py test` on Postgres tears down cleanly |

**Phase gate P0**
- [ ] Two developers have independently set up locally from the guide alone. *(1 of 2 done 2026-11-16; the second developer is still needed)*
- [x] CI runs on Postgres and covers `sbts_payroll` (`.github/workflows/sbts-payroll.yml`). *(Confirm it goes green on the first push)*
- [x] The baseline test results are recorded: [baseline-test-results.md](baseline-test-results.md) (215/215 green on Postgres).

---

## P1: HRIS data assessment & app scaffold

**Goal:** know exactly what data exists, what is missing and who supplies it (briefing deliverable 1). Create the empty `sbts_payroll` app with its layering.

| ID | Task | Validation criteria |
|---|---|---|
| P1.1 | Scaffold the `sbts_payroll` app: `models/`, `engine/`, `services/`, `imports/`, `outputs/`, `views/`, `templates/sbts_payroll/`, `tests/`, `permissions.py`, `hris_sources.py`. Register in `INSTALLED_APPS`. Add a sidebar entry behind the `SBTS_PAYROLL_ENABLED` setting | `manage.py check` passes. The menu is hidden when the flag is false and visible to permitted users when true |
| P1.2 | `manage.py payroll_data_audit [--company] [--format csv]`: for each field in [02-hris-data-assessment.md](02-hris-data-assessment.md), report populated %, invalid values (e.g. non-numeric account numbers, duplicate badge IDs, salary ≤ 0, missing roster days) and the list of affected employees | Running on demo data gives correct counts (checked against hand-counted SQL for 5 fields). Output CSV has one row per employee and issue. Runtime < 30 s for 2,000 employees |
| P1.3 | Run the audit on an anonymised production copy and complete the *Populated %* and owner columns of the assessment | The assessment has no blank owner and every ❌/⚠️ row has a supply method and date |
| P1.4 | Map existing HRIS lookups: `EmployeeType` values → payroll employment type, `LeaveType` → paid / unpaid / maternity, `Contract.wage_type` → pay basis | The mapping is stored as config (`PayrollPolicy` draft / fixtures). HR confirms the mapping table in writing |
| P1.5 | `hris_sources.py` read adapters: `get_employee_snapshot`, `get_roster_hours`, `get_attendance_days`, `get_approved_leave`, `get_bank_details`, `get_contract_terms`. All return plain dataclasses with Decimal values | Unit tests use testkit data for each adapter, including edge cases: no roster, a missing check-out, leave over a month boundary, and a float wage converted exactly via `Decimal(str())` |
| P1.6 | Hold a data-readiness review meeting with HR, Operations, Accounting and Mrs. Lewis. Agree the supply plan for each gap and the import templates needed | Minutes and the agreed plan are linked in the assessment. The decision register is updated with owners and target dates |

**Phase gate P1**
- [ ] The HRIS data assessment is signed by HR and Accounting (briefing deliverable 1). *(Needs P1.3: audit on an anonymised production copy)*
- [ ] Every gap has an owner, a supply method and a date. *(Needs P1.6 meeting)*
- [x] The adapters are tested. The app scaffold is built behind the feature flag. *(2026-11-16: 39 sbts_payroll tests; 252/252 smoke suite green)*

**Status 2026-11-16:**
- P1.1 ✅ scaffold, sidebar and Data Readiness page behind `SBTS_PAYROLL_ENABLED`.
- P1.2 ✅ `payroll_data_audit` (21 checks, text/CSV, `--fail-on-blockers`). Constant query count. 274 demo employees in ~1 s (~4.8 s including startup).
- P1.4 ✅ the mechanism is in place: `HrisValueMapping` + `payroll_propose_mappings` + admin "Confirm selected". HR confirmation is still pending.
- P1.5 ✅ `hris_sources.py` adapters.
- P1.3 and P1.6 are open (need production data and stakeholders).

---

## P2: Payroll profiles, statutory config & roles

**Goal:** each employee has one approved payroll profile linked to the HRIS employee ID, statutory rates are configurable with approval, and the payroll roles exist (briefing 1A, controls).

| ID | Task | Validation criteria |
|---|---|---|
| P2.1 | Models: `PayrollProfile`, `CompensationTerm`, `SalaryComponent`, `StatutoryProfile`, `BankVerification`, `ProfileChangeRequest` (see architecture 3.1). All money is Decimal. Add simple-history | Migrations apply. A DB constraint rejects two approved overlapping `CompensationTerm`s for one profile (an IntegrityError test). A unique constraint gives one active profile per employee |
| P2.2 | Validation rules: components sum to the monthly salary. An hourly term needs a rate or a reference salary. `pay_basis='daily'` is rejected. `effective_to ≥ effective_from`. The profile's employer must equal the employee's HRIS company | One test per rule. Each failed rule shows a clear message in the form |
| P2.3 | Roles and permissions: custom permissions in `Meta.permissions`, a data migration seeding the 8 groups (ADR-0014), `services/permissions.py` `require()` helper, and the role matrix test | `test_permissions_matrix` asserts every group→permission pair. Removing a permission from a group fails the test |
| P2.4 | Maker-checker for profile changes: create/edit makes a `ProfileChangeRequest`, and a different user with `approve_payroll_profile` approves it. Approval writes the term with `approved_by` | Test: the same user cannot approve their own request (403 plus a service error). An approved change appears in history with both actors |
| P2.5 | Bank verification: verify action stores the fingerprint (SHA-256 of normalised bank code + account no.) and the verifier. A signal on `EmployeeBankDetails` save marks the verification `stale` if the fingerprint changes | Test: edit an account number → verification becomes stale → the employee shows on the "unverified bank" list. Account numbers are masked in all profile views (template test) |
| P2.6 | Seeding command `manage.py seed_payroll_profiles --company X [--dry-run]`: creates **draft** profiles/terms from `Contract` + `EmployeeWorkInformation` + `Employee.tin_number`, with no approval. Produces a divergence report where contract wage ≠ work-info salary | A dry run changes nothing (row counts identical). A real run is idempotent (a second run creates 0). The divergence CSV lists every mismatch |
| P2.7 | Statutory config: `StatutoryRateTable` (PAYE bands, reliefs, pension EE/ER rates, JSON-schema validated), `PayrollPolicy` (hours divisor 140, maternity %, proration method, min-net rule, maternity leave types, bank exporter) with maker-checker and effective dating | The engine lookup `get_rates(company, date)` returns the table effective on that date. Tests cover boundary dates and two tables with no gap or overlap. Malformed bands (non-ascending, negative) are rejected |
| P2.8 | Profile UI (HTMX, Horilla look): list with status filters (draft / pending / approved / missing data), profile detail tabs (Terms, Components, Statutory, Bank, History), approval queue | Demo to HR: create → submit → approve a monthly profile and an hourly profile. The "missing data" filter matches the audit command's counts |
| P2.9 | Employee profile tab: add a read-only "Payroll" tab in the existing employee view for users with `view_payrollprofile` | A user without the permission doesn't see the tab, and a direct URL returns 403 |

**Phase gate P2**
- [ ] Every active employee in the test environment has an approved profile (seeded, reviewed and approved by HR/Accounting test users).
- [ ] No approved profile has missing pay basis, salary/rate, verified bank, TIN or pension details, except documented exemptions.
- [ ] DEC-01, DEC-05 and DEC-17 defaults are configured. PAYE/pension tables are loaded by an Accounting user through the UI (not by developers).
- [x] Role matrix test and maker-checker tests are green.

**Status 2026-11-16:** P2.1–P2.9 are built. 78 sbts_payroll tests, 291/291 smoke suite green. Seeding on the demo dataset produced 121 draft profiles, and a re-run created 0. The first three gate items are still open: they need real approvals by HR/Accounting users and the DEC-01/05/17 tables loaded by Accounting.

Design changes made during P2:
- **Maker-checker:** status-on-record approval (`ApprovalMixin`) instead of a generic `ProfileChangeRequest` (architecture 3.1).
- **Per-company roles:** roles must be granted per company (`CompanyGroupAssignment`), and profile data is company-scoped.
- **Employee tab:** titled **"SBTS Payroll"**, because Horilla's payroll app already owns "Payroll".
- **Validation:** `StrictValidationMixin` restores Django field validation, which `HorillaModel.clean_fields` silently skips (no `super()` call).

---

## P3: Monthly inputs & attendance reconciliation

**Goal:** for a payroll month, the system builds attendance and inputs from HRIS, flags exceptions without deducting pay, and records Operations and HR review (briefing 1B and the attendance rule).

| ID | Task | Validation criteria |
|---|---|---|
| P3.1 | Models: `PayPeriod`, `AttendanceSummary`, `AttendanceException`, `EmploymentEvent`, `InputAdjustment`, `ImportBatch`, `ImportRow`, `EvidenceFile` | Migrations apply. `PayPeriod` is unique per (company, year, month). Summary is unique per (period, employee) |
| P3.2 | Period management: open a period (computes start/end), lock inputs, reopen (reopening needs a reason, is audited, and only works if no version is approved) | Tests: a second period for the same month is rejected. Reopening after approval is rejected |
| P3.3 | Attendance builder `services/attendance.build_summaries(period)`: per employee per day, compare published `Roster` (rostered hours or day off), `Attendance` (worked seconds, check-in/out) and approved `LeaveRequest` (by mapped type). Fill rostered, biometric, leave, maternity, matched and extra hours. Create exceptions: `missing_punch`, `no_roster`, `roster_mismatch` (outside tolerance, configurable), `leave_conflict` (attendance on a leave day), `absent_rostered` | Table-driven tests with **at least 12 day scenarios** (clean, missing out-punch, no roster but attended, rostered but absent, leave + attendance, half-day leave, overnight shift, public holiday, maternity day, duplicate punches, day off worked, leave across month end). Rebuilding is idempotent and keeps existing resolutions |
| P3.4 | **No auto-deduction rule** (ADR-0007): exceptions add 0 to `payable_hours` and are shown as `pending_hours`. Monthly employees' pay basis is not affected by exceptions unless resolved `unpaid_approved` | Test: a monthly employee with 3 `absent_rostered` exceptions has unchanged pay inputs. An hourly employee has payable = matched and pending shown separately |
| P3.5 | Exception resolution: actions `accept_roster`, `accept_biometric`, `adjust_hours` (with value), `unpaid_approved`, each needing a note (and evidence for unpaid). Bulk-resolve with a filter. Role split: Ops for biometric types, HR for leave types | Tests: an HR user cannot resolve `missing_punch`. A resolution without a note is rejected. Every resolution writes the actor and time. Bulk resolve of 200 exceptions finishes in < 3 s |
| P3.6 | Ops & HR review sign-off: per summary, or bulk per department, `ops_status` and `hr_status` → approved. Blocked while pending exceptions exist | Test: sign-off with 1 pending exception fails and names the exception. Both sign-offs are needed for "inputs approved" |
| P3.7 | Employment events: detect joiners (date_joining in period), leavers (contract end / offboarding in period) and salary changes (new approved term in period) and propose `EmploymentEvent`s. HR confirms or corrects the effective date | Test: a joiner on the 15th produces a proposed event. An unconfirmed event blocks the period's input approval |
| P3.8 | Input adjustments: extra pay and authorised deductions with code, amount, taxable/pensionable flags, reason and evidence. Maker-checker approval | Test: an adjustment isn't visible to the engine until approved. The approver ≠ the requester |
| P3.9 | Staged import framework (ADR-0008): upload → parse via a versioned mapping → per-row validation → preview with errors → promote by a different user. Downloadable template per mapping. First mapping: monthly payable-hours corrections. A v1 workbook template is proposed for DEC-18 | Tests: an unknown employee ID, a closed period, a negative or non-numeric value, a duplicate row and a re-upload of the same file are each rejected with a row-level message. Nothing reaches live tables before promotion. The template round-trips (download → fill → upload validates) |
| P3.10 | Inputs review UI: period dashboard (counts by status, exceptions by type and department), employee drill-down with a daily grid, evidence upload, sign-off buttons by role | Demo to Operations and HR on a seeded month with each exception type. Reviewers complete sign-off with no developer help |
| P3.11 | Notifications: "Exceptions awaiting review", "Inputs approved" through the existing `notifications` app | Test: notifications go only to users in the relevant group for that company |

**Phase gate P3**
- [ ] For a seeded month (≥ 30 employees, monthly and hourly), summaries build from HRIS data with no spreadsheet.
- [ ] Every exception type is produced by a test fixture. None of them changes pay without an approved resolution.
- [ ] Operations and HR complete the review in the UI. The input-approval state is reached only when all preconditions hold.
- [x] The DEC-18 template is proposed to Operations *(v1 "payable_hours_correction": employee_id, date, hours, reason; downloadable from the Imports tab)*.

**Status 2026-11-16:** P3.1–P3.11 are built. 346/346 tests green (sbts_payroll: 17 classifier + 30 inputs + seed tests). The first three gate items are covered in the dev environment by the seeded October 2026 period (see guide sections M–T). They still need sign-off by real Operations/HR users on real HRIS data.

Design notes from P3:
- **One exception per employee-day** (DB constraint). Each problem day has one owner (Operations or HR) and an unambiguous resolution.
- **Resolutions:** use planned hours / use biometric hours / adjusted hours / unpaid absence (needs evidence). A note is always required.
- **Monthly staff with no roster** in the period only get leave exceptions. Their pay doesn't depend on hours.
- **Any input change resets both sign-offs** for that employee (resolution, import promotion, or a rebuild that finds changed HRIS data).
- **Evidence** is a file on the exception or adjustment. A separate `EvidenceFile` model wasn't needed.
- **Lock** is done by HR (`review_hr_inputs`) once nothing is outstanding. Reopening needs a reason and will be refused once a payroll version is approved (hook ready for P6).

---

## P4: Calculation engine

**Goal:** pure, tested calculation of monthly and hourly pay, maternity, joiners/leavers, PAYE, pension and PAYE support, with a full trace (briefing 1C).

| ID | Task | Validation criteria |
|---|---|---|
| P4.1 | Money primitives: `money()`, `rate()`, `hours()` Decimal helpers, `ROUND_HALF_UP`, float rejection. Add a lint test that greps `sbts_payroll/engine` for `float(` | Tests: 0.005 → 0.01, 2.675 → 2.68, `money(0.1)` raises. The lint test fails if `float(` appears |
| P4.2 | Engine skeleton: `CalcContext` (frozen dataclasses: employee snapshot, period, terms, components, statutory, policy, rates, approved inputs, loan position), `Step` protocol, `run_pipeline(ctx) -> CalcResult(lines, totals, exceptions, trace)`. No DB access inside the engine (enforced by a test using `assertNumQueries(0)`) | Running with an empty context returns zero totals. A query inside any step fails the test |
| P4.3 | Step: eligibility & proration. Overlap of period and terms. Multiple terms in one period (salary change mid-month) give one earnings line per term segment. Method from `PayrollPolicy` (DEC-04) | Worked examples: joiner on the 15th of a 30-day month = 16/30. Leaver on the 10th = 10/30. Change on the 20th = 19/30 at old + 11/30 at new. Overlapping terms raise a blocking exception |
| P4.4 | Step: monthly earnings. Each approved component × proration. **No conversion to hourly** | Test: a monthly employee with 140 or 100 payable hours gets the same pay. A component split matches the term |
| P4.5 | Step: hourly earnings. `rate = hourly_rate or reference_monthly_salary / hours_divisor`. `earnings = rate × payable_hours` (maternity hours excluded) | Worked example, e.g. reference ₦280,000 ÷ 140 = ₦2,000/h × 96.5 h = ₦193,000.00 (Accounting confirms the real examples). Test that the divisor is read from policy (change to 160 → new result) |
| P4.6 | Step: maternity (DEC-06). Maternity units are a separate line at the policy %. Flags `icbm_pause=True` in the context for the loan step. PAYE applies | Worked examples for a monthly employee half the month on maternity and an hourly employee with 40 maternity hours. The line label comes from policy. The pause flag is set |
| P4.7 | Step: approved extra pay and extra-hours info lines (quantity only, amount 0, DEC-07) | Test: extra hours appear on the result with amount 0. Changing DEC-07 later only requires a new step |
| P4.8 | Steps: pension (EE and ER separate, pensionable components only, exemption flag) → taxable income & PAYE (rate table effective at period end, annualisation per DEC-02) → company PAYE support (DEC-03) as an employer line reducing the employee PAYE deduction → authorised deductions → net pay with the negative-net guard (DEC-17) | Each step has worked examples supplied by Accounting (at least 5 employees across bands, including pension-exempt, PAYE-support fixed, PAYE-support %, zero-tax, and highest band). The engine output matches Accounting's spreadsheet to the kobo. Net < 0 gives a blocking exception, and deductions are not silently trimmed |
| P4.9 | Context builder `services/calculate.build_context(version, employee)`: loads approved profile, term, components, statutory, approved `AttendanceSummary`, confirmed events, approved adjustments, rates and policy. Produces the canonical snapshot JSON and hash | Test: identical DB state → identical hash. Changing any one input (rate table, adjustment, payable hours, bank) changes the hash. Unapproved inputs are excluded |
| P4.10 | Golden-file tests: 20 synthetic employees (monthly, hourly, joiner, leaver, mid-month change, maternity, PAYE support, pension exempt, adjustment, negative-net) → expected `CalcResult` JSON checked into `tests/golden/` | `manage.py test` compares exact output. Any engine change that alters figures fails until the golden files are reviewed and updated in the same PR |
| P4.11 | Performance: build and calculate 2,000 synthetic employees | < 60 s on CI hardware, query count O(1) per run (not per employee). Recorded in the PR |

**Phase gate P4**
- [ ] Accounting signs off worked examples for monthly, hourly, maternity, joiner/leaver, PAYE, pension and PAYE support, and the engine matches them exactly.
- [ ] Golden files are committed. The engine has no DB access. Performance budget met.
- [ ] DEC-01, 02, 03, 04, 05, 06 and 17 are 🟢, or their defaults are explicitly accepted by the owner for the test phase.

**Status 2026-11-16:** P4.1–P4.11 are built. `sbts_payroll/engine/` is pure Python (tests enforce no Django imports, no `float()`, zero queries). 20 golden cases are in `tests/golden/engine_cases.json`. Hand-worked examples are in `tests/test_engine.py`, with the arithmetic in comments for Accounting. **Performance:** 2,000 employees calculated in ~1.3 s with 17 queries (budget 60 s). A read-only **Calculation preview** page per period (Accounting preparer / approver). `WalkthroughReplayTests` replays the step-by-step test and checks the preview figures. **Open:** Accounting worked examples on *approved* tables (the first two gate items).

Engine decisions and limits (documented defaults, change with the DEC owner):
- **Proration (DEC-04):** calendar days by default. Working days uses the period's rostered dates and falls back to calendar days with a warning if there's no roster.
- **Monthly absences:** unpaid days and maternity days reduce the *latest* pay-terms segment in the period (summaries hold day counts, not dates). Maternity pays policy % (default 50%) of the same components, as a separate line labelled "Statutory leave pay", and sets the ICBM pause flag.
- **Hourly:** the rate is the term's approved rate, or reference salary ÷ the **term's** divisor. The policy divisor is only the default for new terms (DEC-05). If the rate changes mid-month, hours are split between rates by days, with a warning.
- **Pensionable / taxable** come from each salary component's flags. Hourly and leave pay are treated as pensionable and taxable (DEC-01).
- **PAYE (DEC-02):** progressive bands on monthly × 12. Pension is deductible if the table says so. Other reliefs (e.g. rent) aren't modelled yet. "Cumulative" annualisation is blocked until year-to-date history exists (P6).
- **PAYE support (DEC-03):** reduces the employee's PAYE and appears as an employer line. Fixed amounts are capped at PAYE. No gross-up.
- **Net pay:** below 0, or below the policy minimum, blocks the employee. Nothing is trimmed (DEC-17).
- **Bank fingerprint** isn't part of the calculation snapshot. It joins the payment snapshot in P6/P7.

---

## P5: ICBM loan processing

**Goal:** import and manage individual loan schedules, keep a verified ledger, and collect through payroll without duplicates (briefing 1D).

| ID | Task | Validation criteria |
|---|---|---|
| P5.1 | Models: `Loan`, `LoanSchedule`, `LoanScheduleLine`, `LoanLedgerEntry`, `LoanHold` (architecture 3.4), with the unique `loan_reference` and the partial unique index on (loan, period) for un-reversed payroll collections. Ledger entries are insert-only (save/delete guards) | IntegrityError test for a duplicate collection in the same period. Updating or deleting a ledger entry raises an error. A reversal links to the original |
| P5.2 | Loan schedule import mapping (template agreed with Mrs. Lewis): employee ID, loan reference, currency, principal, contract date, FX rate, interest rate, schedule lines (period, amount). FX evidence file upload. Idempotent on (loan_reference, file hash) | Tests: an unknown employee, a duplicate reference, an existing reference with a different employee, a currency not in ISO 4217, a non-ascending schedule periods and a re-import of the same file are rejected or ignored with messages. A sample file from Mrs. Lewis imports cleanly |
| P5.3 | Opening balance & history import: opening balance as of the cut-over date, historical collections, direct payments, credits. Requires verification by a Loan Record Owner who isn't the importer | Test: the loan is not collectable (engine skips it, with an info line) until the opening balance is verified. The importer cannot verify |
| P5.4 | Balance service: `balance(loan, as_of)` by SQL aggregation. `Loan.balance_cached` + sequence. Statement view per loan (running balance) | Property test: random sequences of entries → balance = Σ signed amounts. The statement's closing balance equals `balance()` |
| P5.5 | Holds & pauses: authorised hold (from/to period, approver) and automatic maternity pause from the engine flag (P4.6). Settlement (balance → 0, status settled). Approved revised schedule supersedes the previous one | Tests: no collection in held periods. A maternity month gives no collection, and the schedule shifts per DEC-08. A settled loan is never collected. Only one approved schedule per loan |
| P5.6 | Engine step: loan collection. Due amount from the approved schedule for the period, capped at the outstanding balance. Skipped (with an explanation line) if unverified, held, paused or settled, or if a collection already exists for this period in the ledger or in another live version | Tests: a balance of ₦5,000 with ₦20,000 due collects ₦5,000. A second run for the same period proposes 0 and explains why. Two loans for one employee give two lines |
| P5.7 | Posting: at version APPROVED, post `payroll_collection` entries in the same transaction as the approval. On supersede before bank submission, post reversals automatically | Test: approve → ledger has N entries. Supersede → N reversals, balance restored. Re-approve v2 → N new entries. There are never two un-reversed collections for the same loan and period |
| P5.8 | Loan UI: loan list with balance and status, loan detail (terms, schedule versions, ledger, holds), import screens, verify queue, direct-payment / credit entry (maker-checker) | Demo to Accounting and Mrs. Lewis: import a real (anonymised) schedule, verify the opening balance, run a payroll, see the collection and the new balance |

**Phase gate P5**
- [ ] Mrs. Lewis's actual schedules import without manual editing (or the agreed mapping changes are logged).
- [ ] Accounting verifies the opening balances in the system. Developers have not entered or verified any balance.
- [ ] Duplicate-deduction tests (DB constraint + engine + supersede/re-approve) are green.
- [ ] DEC-08 is 🟢.

**Status 2026-11-16:** P5.1–P5.8 are built and tested (`tests/test_loans.py`, plus loan assertions in `WalkthroughReplayTests`). The database refuses a second live collection per loan and month, and a second opening balance. The ledger is insert-only, and reversals are linked entries. **Open:** Mrs. Lewis's real schedule format (the v1 template is the dev team's proposal) and Accounting's verification of real opening balances (first two gate items). DEC-08 is still 🔴.

Design notes from P5:
- **Ledger currency.** Balances and schedules are in NGN, the collection currency. The contract currency, principal, contract-date FX and FX evidence are kept for the record (DEC-08 default).
- **Verification.** Manual entries are maker-checker. Promoting an import by a second loan record owner counts as verification. Reversals need `verify_loan_balance` and are verified when posted.
- **No automatic catch-up.** A paused, held or skipped month's instalment is **not** caught up later: Accounting revises the schedule (a new version supersedes the old). DEC-08 to confirm.
- **Payroll postings.** `services/loans.post_collections()` / `reverse_collections()` are ready for P6 to call on approval or supersession. Collections post as verified, since the approved payroll is the evidence.

---

## P6: Payroll runs, versioning & approval workflow

**Goal:** the 7-step workflow with independent approval, versioning on change, and a complete audit (briefing section 2).

| ID | Task | Validation criteria |
|---|---|---|
| P6.1 | Models: `PayrollRun`, `PayrollVersion`, `EmployeeResult`, `ResultLine`, `WorkflowAction`, `ReconciliationCheck`. A partial unique index gives one non-terminal version per run. Results are immutable after CALCULATED | IntegrityError test for two live versions. Editing a result after calc raises an error |
| P6.2 | State machine `services/workflow.transition()` with the transition table (architecture 5): permissions, source states, preconditions, `select_for_update`, and a `WorkflowAction` on every transition | Table-driven test over **every (state, action) pair**: the allowed ones succeed, every other pair raises `InvalidTransition`. Each success writes exactly one `WorkflowAction` |
| P6.3 | Segregation of duties (ADR-0004): the approver must not appear in calculate/recalculate/edit_input/submit actions on the version. Submitter ≠ preparer (DEC-11). Superusers are not exempt. Emergency override command writes a `sod_override` action | Tests: preparer approves → rejected. Superuser preparer approves → rejected. A different approver → succeeds. The override is logged with a reason |
| P6.4 | Calculate / recalculate service: build contexts for eligible employees (approved profile + approved inputs), run the engine, bulk-insert results, store the snapshot hash, run reconciliation checks R7 (and the R1–R6 pre-checks available before outputs) | Test: running calculation twice on unchanged inputs gives an identical hash and totals. An employee without an approved profile is listed as "excluded: reason", not silently dropped |
| P6.5 | Change detection & supersede (ADR-0003): signals or service hooks on every input type (adjustment, exception resolution, summary edit, term, statutory, bank verification, loan schedule/hold, rate table, policy) find affected live versions, mark them SUPERSEDED, void their approvals, reverse loan postings, create v+1 and notify | Test per input type: a change after approval → version superseded and v+1 in the correct state. The approval does not carry over. Before approve/output, a hash re-check catches any change missed by hooks |
| P6.6 | Return flow: the approver or a reviewer returns with a mandatory reason. The version goes back to the preparer (CALCULATED) or to inputs review (INPUTS_REVIEW) depending on the reason category | Test: return without a reason is rejected. The reason is shown to the preparer and stored in `WorkflowAction` |
| P6.7 | Run UI: run list per period and pay group, version timeline (who did what, when), employee results table with drill-down to lines and the explanation trace, variance vs the previous month (per employee and totals, highlighting > X% changes), approve/return panel showing reconciliation results | Demo to Accounting and the approver: prepare → submit → return → recalc → approve, all from the UI. The timeline shows every actor. Variance shows new joiners and leavers |
| P6.8 | Notifications and payroll calendar (DEC-16): "Awaiting your approval", "Returned", "Approved", plus deadline reminders via the existing scheduler | Test: notification recipients are restricted to the right group and company. A reminder fires on the configured day (freezegun test) |

**Phase gate P6**
- [ ] A full run goes through steps 1–4 in the UI with four different test users (monitor, Ops, HR, Accounting preparer, approver).
- [ ] The SoD and invalid-transition test matrices are green.
- [ ] A change after approval demonstrably supersedes and forces re-review.
- [ ] DEC-10, DEC-11 and DEC-16 are 🟢.

**Status 2026-11-16:** P6.1–P6.8 are built and tested (`tests/test_runs.py`: every state × action pair, SoD including superusers, change control before and after approval, hash re-check, returns, loan posting and reversal, notifications, reminders, UI). `WalkthroughReplayTests` covers walkthrough Part 8. **Open:** a real four-user run in the shared environment (first gate item) and DEC-10/11/16.

Design notes from P6:
- **Version states:** inputs_review → ready → calculated → pending_approval → approved (→ bank_submitted / payment_recorded / published in P7), plus superseded. One live version per run (DB constraint).
- **Changes before approval:** results are cleared and the version goes back to *ready*, so it must be recalculated and resubmitted. **After approval:** superseded, with v+1 created and the loan collections it posted reversed. **After bank submission:** frozen; the change is only logged (P7.12 adjustment runs).
- **Change hooks** fire on approval of terms, statutory details, profiles, rate tables, policy and loan holds, and on loan verification, reversal and new schedule versions. The input hash is also re-checked before submit and approve, which catches anything changed behind the hooks.
- **An approved version's own loan postings are excluded** when its inputs are rebuilt, so approving doesn't invalidate it.
- **Returns:** "to preparer" goes back to *calculated*. "To inputs review" reopens the period (the approver doesn't need the HR permission for this; it's logged in the period history).
- **Reminders:** daily at 08:00, after the policy's inputs cut-off day and approval due day (new policy fields, DEC-16 defaults 20 / 25).

---

## P7: Outputs, bank submission, payment outcome & publication

**Goal:** produce every required report and file from the approved version, have Abess submit the bank file, record actual payment outcomes, and publish payslips (briefing steps 5–7, section 3).

| ID | Task | Validation criteria |
|---|---|---|
| P7.1 | Output framework: `OutputArtifact` (type, file, sha256, generator version, user), protected-media serving, download log, guard that refuses versions before APPROVED | Test: generating output for a CALCULATED version raises an error. Download by a user without permission → 403 and no log entry. Download → log entry |
| P7.2 | Reconciliation service R1–R7 (ADR-0009) run before approval and before each output. Results stored and shown | Property test: random result sets → all invariants hold. A deliberately corrupted line (fixture) → the specific check fails and blocks |
| P7.3 | Payslip PDF: employee and period details, earnings, gross, employee deductions, net, **employer pension shown separately**, loan info (deduction, balance after). The template follows the SBTS brand. Uses the existing pdfkit pipeline | Snapshot test of the rendered HTML. PDF smoke test (skipped if wkhtmltopdf is absent). The payslip totals equal `EmployeeResult` totals. HR approves the layout |
| P7.4 | Payroll register (XLSX + PDF): one row per employee with earnings columns by component, deductions by type, net, plus totals | Test: XLSX totals row = Σ results, checked by reading the file back with openpyxl |
| P7.5 | Employer-cost report: employer pension, company PAYE support and other employer lines, by employee and department | Test: total = Σ employer lines. It agrees with the journal's employer-cost debit |
| P7.6 | Statutory schedules: PAYE (TIN, taxable, PAYE, PAYE support; grouped by tax authority if DEC-02 needs it), pension (by PFA, RSA PIN, EE, ER), loan (reference, collected, balance after) | Tests R3/R4/R5: each schedule total equals the corresponding register column and the ledger |
| P7.7 | Bank file (ADR-0013): `BankBatch` with a unique batch reference, payees with `payment_method=bank` and a current verified fingerprint, total, count, period. Exporters: existing Salary Advice DOCX/XLSX (refactored from `payroll/methods/bank_export_services.py`) + generic CSV. Bank-specific exporter once DEC-09 is decided | Tests R1/R2: file total = register bank total, count = payees. A stale bank verification blocks generation. Regenerating gives the same hash. Account numbers are unmasked only in this file |
| P7.8 | Bank submission (step 5): the Abess user downloads the file and marks it submitted (date, channel, bank reference). Version → BANK_SUBMITTED, which freezes it permanently | Test: the preparer cannot submit (DEC-11). After submission, any input change produces a "requires adjustment run" warning and does not supersede |
| P7.9 | Payment outcome (step 6): record per payee paid / failed / returned (manual entry or upload of the bank's response file), with bank reference. Version → PAYMENT_RECORDED when all payees have an outcome. Failed list for re-payment (DEC-13). **Submission is never treated as payment** | Test: the version cannot reach PAYMENT_RECORDED with a payee lacking an outcome. Register "paid" totals use outcomes, not submission |
| P7.10 | Accounting export / journal (DEC-15): configurable account map per line code and cost centre, CSV/XLSX in the target system's import format | Test R6: debits = credits. Net-pay liability = bank total + non-bank. Accounting imports a sample into their system (or confirms the format) |
| P7.11 | Payslip publication (step 7): publish all, or all except failed payees (DEC-13). Email notification via the existing mail thread. Employee self-service "My payslips" list and download, own and published only | Test: an employee sees only their own published payslips. Guessing another payslip's ID → 404. An unpublished payslip is invisible. A publication record stores who and when |
| P7.12 | Adjustment / off-cycle run (DEC-12): a run type that takes correction lines referencing a prior version | Test: an off-cycle run goes through the same workflow and SoD. Corrections reference the original version |

**Phase gate P7**
- [ ] For an approved test run, all 8 output types are generated from one version, and all R1–R7 checks pass and are shown.
- [ ] Register net total = bank file total, checked automatically and by Accounting manually once.
- [ ] Abess submits, records outcomes including at least one failure, and payslips publish. An employee login sees only their own payslip.
- [ ] DEC-09, DEC-13 and DEC-15 are 🟢 (or defaults formally accepted for the demo).

**Status 2026-11-16:** P7.1–P7.12 are built and tested (`tests/test_outputs.py`, plus Part 9 of `WalkthroughReplayTests`: register net = bank total + paid by other means, R1–R11 all ✅, 8 + 1 payslips published, adjustment run with marginal PAYE). **Open:** the real bank format and signatories (DEC-09), the failed-payment process (DEC-13, default: publish anyway), and the GL account codes and target system (DEC-15). The default codes are in `PayrollPolicy.journal_accounts`.

Design notes from P7:
- **PDFs** are rendered with `xhtml2pdf` (pure Python, already a dependency) instead of pdfkit/wkhtmltopdf (not installed locally, unmaintained). Only `outputs/payslip.render_payslip_pdf()` would change to swap it.
- **Bank exporters** are new (`outputs/files.py`). They reuse the existing Salary Advice helpers (naira words, ordinal date), but every date comes from the version's approval time and amounts are Decimal, so files are byte-for-byte reproducible. XLSX/DOCX zip members are normalised.
- **Non-bank payees.** Payees without verified bank details must be explicitly moved to "paid by other means" with a reason. R1 checks bank total + other means = net total.
- **Frozen after submission.** After bank submission a version can't be superseded. Input changes are logged as `inputs_changed_after_bank`, and corrections go through **adjustment runs**: arrears or recoveries against an approved run, with marginal PAYE (tax on original + correction − tax on original), the same approval workflow, SoD and bank file.
- **My Payslips** is open to every employee (no role needed). Access is by ownership, and IDOR attempts return 404.

---

## P8: Security hardening, audit, performance & UAT

**Goal:** prove the controls work, close security findings, and run user acceptance testing with each role.

| ID | Task | Validation criteria |
|---|---|---|
| P8.1 | URL permission sweep: an automated test enumerates every `sbts_payroll` URL and asserts anonymous → redirect/401, employee → 403 (except self-service), and the correct role → 200 | The test covers 100% of URL names in the app (it fails if a new URL isn't classified) |
| P8.2 | IDOR tests: every object-level view tested with another company's or another employee's object IDs | All return 403/404. No data leaks in HTMX partials |
| P8.3 | Sensitive data review: account numbers masked everywhere except the bank file. Medical details restricted (DEC-14). No sensitive data in logs or error pages | Grep-based test over rendered templates for unmasked account patterns. A log-capture test during a full run shows no account numbers or medical notes |
| P8.4 | Audit completeness report: for a version, list prepare, review, approve, change, submit, outcome and publish events with actors. Export to PDF/XLSX | For the E2E run, the report shows every step with a distinct actor where SoD requires it |
| P8.5 | Security review (run `/security-review` plus a manual review against OWASP ASVS L2 for authz, input validation, file upload) | All high and medium findings fixed or accepted in writing. The residual risk (ADR-0010 encryption deferral) is re-confirmed |
| P8.6 | Performance: full run (2,000 employees) calc + outputs on a staging-like DB | Calc < 60 s. All outputs < 120 s total. Page loads for results lists < 2 s (paginated) |
| P8.7 | Backup and restore drill: restore staging from backup and verify a run's artifacts and hashes | Restored artifacts' SHA-256 match the stored hashes |
| P8.8 | UAT with HR, Operations, Accounting, the approver, Abess and two employees, using the scripts in [04-test-strategy.md](04-test-strategy.md) | Each role signs its UAT script. Defects are triaged. No open sev-1/sev-2 |
| P8.9 | User guides: one page per role (Monitor, Ops, HR, Accounting, Approver, Abess, Loan owner, Employee) in `docs/payroll/user-guides/` | Each UAT participant finishes their script using only their guide |

**Phase gate P8**
- [ ] URL sweep, IDOR and SoD suites are green. The security review is closed.
- [ ] Performance budgets met. Restore drill passed.
- [ ] UAT signed by every role. No open sev-1/sev-2 defects.

**Status 2026-11-16 (built and tested; UAT pending):**

| Task | Status | Where |
|---|---|---|
| P8.1 URL sweep | ✅ All 49 URL names classified. Anonymous, no role, right role and flag off are checked for each. A new URL fails the test until classified | `tests/test_security.py` `URLSweepTests` |
| P8.2 IDOR | ✅ An every-role user from another company gets 403/404 on all object URLs, evidence, lists and the approval queue. "All my companies" refused | `IDORTests` |
| P8.3 Sensitive data | ✅ No full account number in any page, output (except the bank file), payslip or log | `SensitiveDataTests` |
| P8.4 Audit report | ✅ Run › **Audit trail**: every step with its actor, SoD checks, Excel and PDF export | `services/audit.py`, `AuditReportTests` |
| P8.5 Security review | ✅ 10 findings fixed (2 high: `/media/` served payroll files to any user; cross-company roles under "All my companies"), residual risks listed | [08-security-review.md](08-security-review.md) |
| P8.6 Performance | ✅ 2,000 employees: calculation 4.0 s (budget 60), all outputs incl. bank file 16.5 s (budget 120), run page 0.9 s (budget 2, now paginated with search), publishing 2,000 PDF payslips 99 s | `make local-perf` (`tests/test_performance.py`) |
| P8.7 Restore drill | ✅ Script and integrity command built and run (backup → scratch DB restore → re-hash). The local DB had no generated files yet. Repeat on staging and production with real outputs | `make local-drill`, `manage.py payroll_verify_artifacts` |
| P8.8 UAT | ⏳ Scripts and defect log ready. Needs the roles to run and sign | [user-guides/README.md](user-guides/README.md) |
| P8.9 User guides | ✅ One page per role (9 incl. Config Admin), each with its UAT script and sign-off | [user-guides/](user-guides/README.md) |

Design notes from P8:
- Payroll denials are now always **403** (Horilla's `permission_required` redirected with a message, which a permission sweep can't tell from success). Module off is still 404.
- Payroll files are private media (`PRIVATE_MEDIA_PREFIXES`). Evidence is served by `evidence/<kind>/<pk>/` as attachments.
- Uploads go through `sbts_payroll/uploads.py` (type allow-list, size caps). `defusedxml` was added for XLSX parsing.
- The test runner now writes uploaded and generated files to a temporary `MEDIA_ROOT`. Files written by earlier test runs may remain in `media/sbts_payroll/`.

---

## P9: End-to-end demonstration, parallel run & go-live

**Goal:** sign off on working monthly and hourly payroll runs, not on screens (briefing section 6).

| ID | Task | Validation criteria |
|---|---|---|
| P9.1 | Demo dataset: anonymised but realistic month with monthly and hourly employees, a joiner, a leaver, a maternity case, a PAYE-support case, two loan cases (one held) and attendance exceptions of each type | The dataset loads with one command (`manage.py load_payroll_demo`) on a fresh local DB |
| P9.2 | Demonstration script (the six briefing tests): monthly employee, hourly employee, loan case, attendance exception, approval and change, final outputs (details in the [test strategy](04-test-strategy.md) section 4) | Each test's expected values are pre-computed by Accounting and match the system live |
| P9.3 | Complete **monthly** payroll run from approved inputs → calculation → review → approval → bank file → outcome → payslips, with totals reconciled | Stakeholders observe it. The R1–R7 report is printed and signed |
| P9.4 | Complete **hourly** payroll run, same flow | As above |
| P9.5 | Parallel run (DEC-19): run the live month in the new system alongside the current process. Compare per employee | Per-employee net difference = 0, or every difference is explained and accepted by Accounting |
| P9.6 | Go-live readiness: production `.env`, migrations rehearsed, roles assigned to real users, statutory tables approved, loans verified, Horilla payroll run screens disabled (`SBTS_PAYROLL_ENABLED`) | Go-live checklist signed by Management, Accounting and the dev lead |
| P9.7 | Hypercare: first live month with daily check-ins and a fast-track defect process | First live payroll paid with no unreconciled difference. Lessons-learned note written |

**Phase gate P9 (project sign-off)**
- [ ] One complete monthly and one complete hourly payroll demonstrated end-to-end, with totals reconciled (briefing section 6).
- [ ] Parallel run differences resolved.
- [ ] All DEC items 🟢. Go-live checklist signed.

**Status 2026-11-16 (tooling built and tested; the business steps are pending):**

| Task | Status | Where |
|---|---|---|
| P9.1 Demo dataset | ✅ `manage.py load_payroll_demo --stage inputs\|ready\|approved\|published [--reset]` (`make local-demo`). Every step runs through the real services as the named users, so the audit trail is genuine | `sbts_payroll/demo.py`, `tests/test_demo.py` |
| P9.2 Demonstration script | ✅ The six briefing tests with expected values. `DemonstrationScriptTests` plays the script and checks every figure. ⏳ Accounting to replace the TEST rate tables with approved ones and seal the expected values | [09-demonstration-script.md](09-demonstration-script.md) |
| P9.3 / P9.4 Complete runs | ✅ Rehearsed automatically (monthly v2 net 2,292,013.22 = bank 2,162,245.48 + 129,767.74 other means; hourly 249,791.60; R1–R11 ✅). ⏳ Live demonstration and signatures | 09 script, "Complete runs" |
| P9.5 Parallel run | ✅ `manage.py payroll_parallel_compare` (per-employee diff + workbook with Explanation and Accepted-by columns). ⏳ Needs a live month and Accounting's export | [10-go-live-and-hypercare.md](10-go-live-and-hypercare.md) §1 |
| P9.6 Go-live readiness | ✅ `manage.py payroll_go_live_check` (platform, roles and SoD, config, people, loans) plus the signed checklist. ⏳ Blocked by the open 🔴 DEC items | §2 |
| P9.7 Hypercare | ✅ Plan, cadence and fast-track defect rule written. ⏳ First live month | §3 |

---

## Traceability: briefing → plan

| Briefing item | Tasks |
|---|---|
| 1A Employee payroll profile | P2.1–P2.9 |
| 1B Monthly attendance & inputs | P3.1–P3.11 |
| 1C Attendance rule (flag, don't deduct) | P3.3–P3.5, ADR-0007 |
| 1C Monthly / hourly / maternity / joiners / extra hours / PAYE & pension | P4.3–P4.8 |
| 1D ICBM loans | P5.1–P5.8 |
| 2 Workflow steps 1–4 | P3.5–P3.6, P6.2–P6.7 |
| 2 Steps 5–7 | P7.8, P7.9, P7.11 |
| 2 Controls: preparer ≠ approver | P6.3 |
| 2 Controls: change triggers re-review | P6.5 |
| 2 Controls: audit of prepare/review/approve/change/submit | P6.2, P8.4 |
| 2 Controls: own payslips only | P7.11, P8.1–P8.2 |
| 2 Controls: restrict bank & medical | P2.5, P7.7, P8.3, ADR-0010 |
| 3 Outputs (payslip, register, employer cost, bank, schedules, accounting) | P7.3–P7.7, P7.10 |
| 3 All outputs agree from one version | P7.1–P7.2, ADR-0009 |
| 4 Information & decisions | P1.3, P1.6, [decision register](05-decision-register.md) |
| 5 Deliverable: HRIS data assessment | P1.2–P1.3 |
| 5 Deliverable: permissions, validation, audit, version control | P2.3, P3.9, P6.1–P6.5, P8 |
| 6 Demonstration | P9.1–P9.4 |

## Risks

| Risk | Impact | Mitigation |
|---|---|---|
| Business decisions (PAYE, maternity, loans, bank format) are late | P4/P5/P7 can't be signed off | Build against documented defaults as config. Escalate DEC items open more than 2 weeks before the phase that needs them |
| HRIS data quality is worse than expected (rosters, biometrics, bank) | Many exceptions, delayed runs | P1 audit early. HR/Ops clean-up runs in parallel with P2–P4 |
| Loan histories can't be verified | Loans can't be collected | Loans stay non-collectable until verified (by design). Go-live can proceed without loan collection for unverified loans |
| Too few people for SoD | Approval blocked | DEC-10 requires at least 2 approvers. Documented emergency override |
| wkhtmltopdf is unmaintained | PDF rendering risk | Isolated behind `render_pdf()`. Can swap to WeasyPrint/xhtml2pdf without touching the generators |
| Upstream Horilla merges conflict | Merge pain | Separate app (ADR-0001), minimal edits to core apps |

---

## Post-P9: Asynchronous processing and API (2026-11-16)

Built and tested (`tests/test_jobs.py`, full payroll suite 292 tests on UUID ids). Design and critical-path analysis: [13-critical-path-and-async-processing.md](13-critical-path-and-async-processing.md). ADR-0015 to ADR-0022.

| Item | Status |
|---|---|
| UUID primary keys for all payroll records; migrations rewritten (`0002_schema_uuid`) | ✅ |
| PostgreSQL job queue: SKIP LOCKED workers, retries with back-off, dead letters with replay/cancel, stuck-job reclaim, per-attempt log | ✅ `manage.py payroll_worker`, Docker `worker`, `make local-worker` |
| Calculate, output files, bank file and chunked payslip publishing run as jobs | ✅ |
| Transactional outbox for notifications and payslip e-mails | ✅ |
| Idempotency: HTTP keys (forms + API), job keys, idempotent handlers | ✅ |
| Optimistic concurrency (`revision`, `If-Match`) | ✅ |
| Keyset pagination (results, jobs, API) | ✅ |
| Structured JSON logging with correlation ids; queue metrics page and health endpoint | ✅ |
| REST API v1 (runs, results, actions, jobs) | ✅ |

