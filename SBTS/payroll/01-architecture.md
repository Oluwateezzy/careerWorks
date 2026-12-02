# SBTS Payroll Module: Architecture

Status: Proposed · Owner: Development Team · Last updated: 2026-11-16

Related: [ADRs](adr/) · [HRIS data assessment](02-hris-data-assessment.md) · [Implementation plan](03-implementation-plan.md) · [Test & demo strategy](04-test-strategy.md)

---

## 1. Goals and scope

The module takes approved HRIS records and approved monthly inputs and turns them into:

- calculated earnings, deductions, PAYE, pension and ICBM loan collections
- a payroll run that goes through review and independent approval
- a bank payment file submitted by Abess, plus the recorded payment outcome
- a payroll register, an employer-cost report, PAYE/pension/loan schedules and an accounting export
- payslips published to employees

**Initial release:** monthly-paid and hourly-paid employees.
**Out of scope for now:** daily-rate pay, automated overtime pay (extra hours are recorded only), direct bank API integration, multi-currency payroll (loans can be in foreign currency; pay is NGN).

### Non-negotiable properties

1. **One source of truth per run.** Every output comes from a single, frozen, approved payroll version.
2. **Reconciles by construction.** Register net = bank file total. Payslip deductions = PAYE, pension and loan schedules. The journal balances.
3. **Segregation of duties is enforced in the backend.** The person who prepares a version cannot approve it.
4. **Change means re-review.** Any change after calculation creates a new version and voids earlier approvals.
5. **Full audit trail.** Who prepared, reviewed, approved, changed, submitted and published each version, and when.
6. **Least privilege.** Employees see only their own published payslips. Bank data and medical (maternity) data are restricted.

---

## 2. Where it lives in the codebase

NexusHR is a Horilla HRMS fork (Django 5.2, server-rendered templates + HTMX, PostgreSQL). It already has a generic `payroll` app (contracts, allowances, deductions, `Payslip`, `LoanAccount`, bank-advice and TIN/NIN exports). That app stores money as `FloatField`, has no run or version concept, regenerates loan installments through signals, and has no approval workflow. See [ADR-0001](adr/0001-new-app-alongside-horilla-payroll.md).

We add a **new Django app, `sbts_payroll`**, that *reads* from existing HRIS apps and *owns* all payroll-run state:

```
┌──────────────────────────── Existing HRIS (read; small additive changes only) ───────────────────────────┐
│ employee.Employee · EmployeeWorkInformation · EmployeeBankDetails (tin_number, nin_number)                │
│ payroll.Contract (wage_type, wage, dates)    base.Company · EmployeeShift · Roster                        │
│ attendance.Attendance · AttendanceDailyHours  biometric.BiometricEmployees      leave.LeaveRequest/Type   │
│ horilla_audit (simple-history)               notifications                       base.methods (PDF)       │
└──────────────────────────────────────────────────┬───────────────────────────────────────────────────────┘
                                                   │ adapters (hris_sources.py), read-only
┌──────────────────────────────────────────────────▼───────────────────────────────────────────────────────┐
│ sbts_payroll                                                                                               │
│                                                                                                            │
│  profiles/     PayrollProfile, CompensationTerm, SalaryComponent, StatutoryProfile, BankVerification       │
│  inputs/       PayPeriod, AttendanceSummary, AttendanceException, InputAdjustment, EmploymentEvent,       │
│                ImportBatch/ImportRow (staging)                                                             │
│  config/       StatutoryRateTable (PAYE bands, pension rates), PayrollPolicy (divisor 140, maternity 50%)  │
│  engine/       pure-Python calculation pipeline → CalculationResult (Decimal), trace                       │
│  runs/         PayrollRun, PayrollVersion, EmployeeResult, ResultLine, WorkflowAction, ReconciliationCheck │
│  loans/        Loan, LoanSchedule(+Lines), LoanLedgerEntry, LoanHold, LoanImportBatch                     │
│  outputs/      OutputArtifact; generators: payslip PDF, register, employer cost, bank file, schedules, GL │
│  payments/     BankBatch, PaymentOutcome                                                                   │
│  publishing/   PayslipPublication; employee self-service views                                             │
│  services/     workflow.py (state machine + SoD), calculate.py, reconcile.py, publish.py                   │
│  permissions.py, api/ (DRF, optional), views/ + templates/ (HTMX)                                         │
└────────────────────────────────────────────────────────────────────────────────────────────────────────────┘
```

**Layering rule:** views → services → (engine, models). Views never change state directly. Every state transition goes through `services.workflow`, which checks permissions, segregation of duties and preconditions inside one DB transaction and writes a `WorkflowAction`. The engine is side-effect free: it takes an immutable input snapshot and returns results, which makes it unit-testable without a database.

---

## 3. Domain model

### 3.1 Payroll profile (feature A)

| Entity | Key fields | Notes |
|---|---|---|
| `PayrollProfile` | `employee` (1:1 → `employee.Employee`), `employer` (→ `base.Company`), `employment_type`, `status` (draft / pending_approval / approved / inactive), `approved_by/at` | One approved profile per employee. Employee ID, name and employer come from HRIS and are not duplicated |
| `CompensationTerm` | `profile`, `pay_basis` (monthly / hourly), `monthly_salary`, `hourly_rate`, `reference_monthly_salary`, `hours_divisor` (default 140), `effective_from`, `effective_to`, `status`, `approved_by` | Effective-dated. A DB exclusion constraint stops approved terms overlapping |
| `SalaryComponent` | `term`, `code` (BASIC, HOUSING, TRANSPORT, …), `amount`, `is_pensionable`, `is_taxable` | Monthly breakdown. Components must sum to `monthly_salary` |
| `StatutoryProfile` | `profile`, `tin` (from `Employee.tin_number`), `pfa_name`, `rsa_pin`, `pension_exempt`, `paye_support_type` (none / fixed / percent / full), `paye_support_value`, `effective_from/to`, `approved_by` | Individual company PAYE-support arrangement lives here |
| `BankVerification` | `profile`, `bank_details` (→ `EmployeeBankDetails`), `account_fingerprint` (hash of bank code + account no.), `verified_by/at`, `status` | Bank details count as verified only when the fingerprint still matches the live record. An edit to bank details invalidates verification |
| *(maker-checker)* | `status` (draft / pending / approved / rejected), `submitted_by/at`, `approved_by/at`, `rejected_reason` on every approvable record (`ApprovalMixin`) | **Changed in P2:** the generic `ProfileChangeRequest` + JSON diff was dropped. Each record carries its own approval state, so data stays typed and validated. Approved records are immutable, and a change is a new effective-dated record. Approving a new term closes the previous open-ended one |

### 3.2 Monthly inputs (feature B)

| Entity | Key fields | Notes |
|---|---|---|
| `PayPeriod` | `company`, `year`, `month`, `start_date`, `end_date`, `status` (open / inputs_locked / closed) | Unique per (company, year, month) |
| `AttendanceSummary` | `period`, `employee`, `rostered_hours`, `biometric_hours`, `leave_hours` (by type), `maternity_hours`, `payable_hours`, `extra_hours_recorded`, `ops_status`, `ops_reviewed_by`, `hr_status`, `hr_reviewed_by`, `notes`, `evidence` (files) | Built from Roster, Attendance/biometric and LeaveRequest. `payable_hours` is a reviewed figure, not a raw sum |
| `AttendanceException` | `summary`, `date`, `type` (missing_punch / no_roster / roster_mismatch / leave_conflict / duplicate_punch), `detail`, `resolution` (pending / accept_roster / accept_biometric / adjusted / unpaid_approved), `resolved_by`, `evidence` | **Never** turned into unpaid absence automatically ([ADR-0007](adr/0007-attendance-exceptions-never-auto-deduct.md)) |
| `EmploymentEvent` | `employee`, `type` (joiner / leaver / salary_change / status_change), `effective_date`, `source` (HRIS record), `confirmed_by` | Drives proration. Detected from HRIS, then confirmed by HR |
| `InputAdjustment` | `period`, `employee`, `kind` (extra_pay / authorised_deduction), `code`, `amount`, `taxable`, `pensionable`, `reason`, `evidence`, `requested_by`, `approved_by` | One-off items for the month |
| `ImportBatch` / `ImportRow` | `kind`, `file`, `mapping_version`, `status`, `row_errors` | Staging for spreadsheet uploads. Rows are validated, then a reviewer promotes them ([ADR-0008](adr/0008-hris-first-staged-imports.md)) |

### 3.3 Runs, versions and results

```
PayrollRun (period, company, pay_group: monthly|hourly)
  └── PayrollVersion (version_no, status, input_snapshot_hash, prepared_by, approved_by, is_current)
        ├── EmployeeResult (employee, gross, taxable, paye, paye_support, pension_ee, pension_er,
        │     │             loan_deduction, other_deductions, net, payment_method, bank_fingerprint)
        │     └── ResultLine (code, category: earning|deduction|employer|info, amount, quantity, rate, basis, explanation)
        ├── WorkflowAction (action, actor, from_status, to_status, comment, at)
        ├── ReconciliationCheck (check_code, expected, actual, passed)
        ├── OutputArtifact (type, file, sha256, generated_by, generated_at)
        ├── BankBatch (batch_reference UNIQUE, total, count, file, submitted_by/at)
        │     └── PaymentOutcome (employee_result, status: paid|failed|returned, bank_reference, recorded_by)
        └── PayslipPublication (employee_result, published_at, published_by, file)
```

An `EmployeeResult` stores **the values used** (rate, hours, components, statutory settings, bank fingerprint) as an `input_snapshot` JSON. Later HRIS edits never change a calculated or approved version.

### 3.4 ICBM loans (feature D)

| Entity | Key fields | Notes |
|---|---|---|
| `Loan` | `employee`, `loan_reference` UNIQUE, `currency`, `principal`, `contract_date`, `fx_rate_at_contract`, `fx_evidence` (file), `interest_rate`, `status` (pending_verification / active / held / settled / written_off), `verified_by/at` | A loan cannot be collected until its opening balance is verified |
| `LoanSchedule` / `LoanScheduleLine` | `loan`, `version`, `status` (imported / approved / superseded), `approved_by`; lines: `due_period`, `amount_due`, `currency` | Revised schedules supersede old ones and never edit them. Only one approved schedule per loan |
| `LoanLedgerEntry` | `loan`, `entry_type` (opening_balance / interest / payroll_collection / direct_payment / credit / reversal / adjustment), `amount`, `currency`, `fx_rate`, `amount_ngn`, `period`, `employee_result` (nullable), `reverses` (self FK), `source_reference`, `recorded_by`, `verified_by` | **Append-only.** The balance is the sum of entries. A partial unique index on (`loan`, `period`) for un-reversed payroll collections prevents duplicate deductions ([ADR-0006](adr/0006-loan-ledger-append-only.md)) |
| `LoanHold` | `loan`, `reason` (authorised_hold / maternity), `from_period`, `to_period`, `approved_by` | The engine skips collection in held periods. Maternity pauses can be created from the maternity record |

Payroll collections are written to the ledger only when a version is **approved**. During calculation, collections are *proposed* `ResultLine`s. If a version is superseded after approval but before bank submission, its ledger entries are reversed automatically.

---

## 4. Calculation engine (feature C)

### 4.1 Pipeline

The engine is a set of ordered, pure functions over a `CalcContext` (employee snapshot, period, policy, rate tables, approved inputs, loan position). Each step appends `ResultLine`s with an explanation string, which gives a full trace for every payslip figure.

| # | Step | Rule (approved behaviour) |
|---|---|---|
| 1 | Eligibility & proration | Uses confirmed `EmploymentEvent` effective dates. Paid days = overlap of [period] ∩ [effective term range]. Overlapping terms are rejected by a DB constraint and a pre-calc check. Proration method is a policy setting (DEC-04) |
| 2 | Base earnings: monthly | Approved monthly components × proration factor. **Monthly salaries are never converted to hourly** |
| 3 | Base earnings: hourly | `rate = approved hourly_rate` or `reference_monthly_salary ÷ hours_divisor` (default 140). `earnings = rate × payable_hours (excluding maternity hours)` |
| 4 | Maternity | Maternity hours or days are kept separate. Earnings = normal rate × maternity units × 50% (policy). PAYE still applies. ICBM collection is paused for the period |
| 5 | Approved extra pay | From `InputAdjustment(kind=extra_pay)`, with taxable/pensionable flags |
| 6 | Extra hours | Recorded as `info` lines with quantity only and **no amount** until DEC-07 is approved |
| 7 | Gross pay | Σ earnings |
| 8 | Pension | Employee = rate × pensionable emoluments. Employer = rate × pensionable emoluments. Rates come from the `StatutoryRateTable` effective on the period end date. Employer pension is a separate `employer` line, never part of net |
| 9 | Taxable income & PAYE | Taxable = gross − pre-tax reliefs (pension and others per rate table). Annualise → apply bands → de-annualise (method per DEC-02) |
| 10 | Company PAYE support | Per `StatutoryProfile`: company-funded share of PAYE. The employee deduction is reduced, and the funded amount becomes an `employer` line in the employer-cost report. Grossing-up is out of scope unless DEC-03 asks for it |
| 11 | ICBM loan collection | Amount = approved schedule line due this period, capped at the outstanding balance. Skipped if a hold or maternity pause applies, the loan is unverified, or it is already collected this period |
| 12 | Authorised deductions | `InputAdjustment(kind=authorised_deduction)` |
| 13 | Net pay | Gross − employee deductions. **If net < 0 or net < policy minimum, the result gets a blocking exception.** The engine never silently trims deductions |

### 4.2 Money and rounding

`Decimal` everywhere, `DecimalField(max_digits=18, decimal_places=2)` in the DB, `ROUND_HALF_UP` to kobo at each line, totals are sums of rounded lines. Rates use 6 decimal places. See [ADR-0002](adr/0002-decimal-money.md).

### 4.3 Configuration, not code

PAYE bands, reliefs, pension rates, the hourly divisor, the maternity percentage and the minimum-net rule live in effective-dated config tables that Accounting edits through maker-checker. The existing `safe_tax_code` "Python code in DB" feature is **not** used ([ADR-0005](adr/0005-rules-in-code-rates-in-config.md)).

---

## 5. Workflow and state machine

```
            ┌──────────── return (approver/reviewer, with reason) ────────────┐
            ▼                                                                  │
 DRAFT ──► INPUTS_REVIEW ──► INPUTS_APPROVED ──► CALCULATED ──► PENDING_APPROVAL ──► APPROVED
  (1)        (1)(2)            (2)                 (3)              (3)                (4)
                                                                                        │
                       PUBLISHED ◄── PAYMENT_RECORDED ◄── BANK_SUBMITTED ◄──────────────┘
                          (7)              (6)                 (5)
 Any input or profile change affecting a version in CALCULATED…APPROVED → version SUPERSEDED,
 new version created in INPUTS_APPROVED (or INPUTS_REVIEW if the change is to inputs) and re-calculated.
 After BANK_SUBMITTED, corrections are made only via an off-cycle/adjustment run (DEC-12).
```

| Briefing step | Transition | Who (role) | Preconditions (enforced in `services.workflow`) |
|---|---|---|---|
| 1 Attendance monitoring | create run → DRAFT → INPUTS_REVIEW | Attendance Monitor | Period open, summaries generated |
| 2 Ops & HR review | INPUTS_REVIEW → INPUTS_APPROVED | Operations Reviewer **and** HR Reviewer (both sign-offs) | No `pending` exceptions. All employment events confirmed. All adjustments approved |
| 3 Accounting preparation | INPUTS_APPROVED → CALCULATED → PENDING_APPROVAL | Accounting Preparer | Calc succeeded, no blocking exceptions, all reconciliation checks pass, every bank payee verified |
| 4 Final approval | PENDING_APPROVAL → APPROVED, or return | Payroll Approver | `actor ≠ prepared_by` and `actor ∉ {anyone who calculated or changed this version}`. Snapshot hash unchanged |
| 5 Bank submission | APPROVED → BANK_SUBMITTED | Bank Submitter (Abess) | Bank file generated from this version. Actor ≠ preparer (DEC-11). Records the batch reference |
| 6 Payment outcome | BANK_SUBMITTED → PAYMENT_RECORDED | Bank Submitter / Accounting | Every payee has an outcome. Failures go to a re-payment list, not automatic resubmission |
| 7 Publication | PAYMENT_RECORDED → PUBLISHED | Accounting / HR | Payslips generated from the approved version. Publishing for failed payees is configurable (DEC-13) |

Segregation of duties is checked against the whole version history: a user who did `calculate`, `edit_input` or `recalculate` on version *n* cannot `approve` version *n* ([ADR-0004](adr/0004-segregation-of-duties-in-service-layer.md)).

**Concurrency:** state transitions take `select_for_update()` on the `PayrollVersion` row. Calculation runs inside one transaction. Only one non-terminal version per run (partial unique index).

---

## 6. Security and access control

### 6.1 Roles (Django groups with custom permissions)

| Role | Key permissions | Example holder |
|---|---|---|
| Employee | `view_own_published_payslip` | All staff |
| Attendance Monitor | `view_attendance_summary`, `flag_exception` | Supervisors |
| Operations Reviewer | `review_attendance` | Operations |
| HR Reviewer | `review_hr_inputs`, `confirm_employment_event`, `view_medical_flag` | HR |
| Accounting Preparer | `prepare_payroll`, `manage_adjustments`, `view_payroll_register`, `export_accounting` | Accounting |
| Payroll Approver | `approve_payroll`, `view_payroll_register` | Management (DEC-10) |
| Bank Submitter | `export_bank_file`, `record_payment_outcome` | Abess |
| Loan Record Owner | `import_loan`, `verify_loan_balance`, `post_loan_entry` | Accounting / Mrs. Lewis's delegate |
| Payroll Config Admin | `change_statutory_rates` (maker), `approve_statutory_rates` (checker) | Accounting lead |

Permissions are checked in views **and** again in services (`services.permissions.require`). **Roles are granted per company:** with `COMPANY_SCOPED_PERMISSIONS` on (the default), Horilla's `CompanyScopedBackend` only honours group permissions through a `CompanyGroupAssignment` (user + group + company). Adding a user to a group is not enough. Profile, term, statutory and bank-verification querysets use `HorillaCompanyManager`, so records outside the selected company return 404. Querysets are scoped through Horilla's `HorillaCompanyManager` so a user only sees companies they belong to.

### 6.2 Sensitive data

- **Bank details:** account numbers are masked (`****1234`) everywhere except bank-file generation. Bank-file downloads need `export_bank_file` and are logged (`OutputArtifact` download log). Files are served via protected media only, never under a static/nginx alias.
- **Medical (maternity):** the engine and register show only "Maternity hours/pay". The leave type, evidence and notes are visible only with `view_medical_flag`. The payslip line label is configurable (DEC-14).
- **Employees** reach payslips only through a view that filters `employee_result__employee__employee_user_id = request.user` **and** `PayslipPublication` exists. Object IDs in URLs are not enough to get access.
- **Audit:** `WorkflowAction` (business events) plus `django-simple-history` on every `sbts_payroll` model (field changes) plus an `OutputArtifact` download log.

---

## 7. Outputs (section 3 of the briefing)

All generators take a `PayrollVersion` in an approved-or-later status and raise an error otherwise. Each output is stored as an `OutputArtifact` with a SHA-256 checksum, so re-downloading returns the same bytes.

| Output | Format | Source | Reconciliation invariant |
|---|---|---|---|
| Payslip | PDF (existing pdfkit/wkhtmltopdf pipeline + new template) | `EmployeeResult` + lines | Lines sum to gross/net |
| Payroll register | XLSX (+ PDF) | All results | Σ net = bank file total + non-bank payees |
| Employer-cost report | XLSX | `employer` lines | Σ employer pension + PAYE support = journal employer cost |
| Bank payment file | Pluggable exporter: existing Salary Advice DOCX/XLSX first, bank CSV once DEC-09 is decided | Results with `payment_method=bank` | Σ amounts = register bank total. Count matches. Unique batch reference |
| PAYE schedule | XLSX | PAYE lines + TIN | Σ = register PAYE (employee) + PAYE support |
| Pension schedule | XLSX grouped by PFA | Pension lines + RSA PIN | Σ = register EE + ER |
| Loan schedule | XLSX | Loan lines + ledger | Σ = register loan deductions = ledger collections for the period |
| Accounting export / journal | CSV/XLSX (GL mapping per DEC-15) | All lines | Debits = credits. Net-pay liability = bank total |

`services.reconcile.run_checks(version)` runs every invariant and stores `ReconciliationCheck` rows. Approval and output generation are blocked unless all checks pass.

---

## 8. Integration with existing HRIS

| Need | Source | Adapter behaviour |
|---|---|---|
| Employee identity, company, type, status | `Employee`, `EmployeeWorkInformation` | Read live for draft. Snapshotted on calc |
| Salary / rate | `payroll.Contract` (wage_type, wage) and `EmployeeWorkInformation.basic_salary/salary_hour` | **Seed** `CompensationTerm` drafts once (migration command). After approval, `CompensationTerm` is authoritative. Divergence is reported, not synced |
| Bank | `EmployeeBankDetails` | Verified via fingerprint |
| TIN / NIN | `Employee.tin_number`, `nin_number` | Read |
| Roster | `base.Roster` (published entries), `EmployeeShift` | Rostered hours per day |
| Biometric attendance | `attendance.Attendance` (populated by `biometric` devices) | Worked hours, punches. Missing check-out = exception |
| Leave | `leave.LeaveRequest` (approved) + `LeaveType` | Leave hours by type. Maternity is identified by configured leave type(s) |
| Joiners / leavers | `Employee.is_active`, contract start/end, `offboarding` | Proposed `EmploymentEvent`s for HR confirmation |
| Notifications | `notifications` app | "Payroll awaiting your approval", "Payslip published" |

---

## 9. Non-functional

| Concern | Target / approach |
|---|---|
| Scale | Designed for ≤ 2,000 employees per run. Synchronous calc in < 60 s. If that is exceeded, move calc to a background job (APScheduler or a worker) behind the same service API ([ADR-0012](adr/0012-synchronous-calculation.md)) |
| Determinism | Same snapshot gives a byte-identical result set. Tested with golden files |
| Backups | Existing `pg_backup` / `horilla_backup`. Approved versions and artifacts are never deleted |
| Observability | Structured logging on transitions. Calc timing logged per run |
| i18n | Labels wrapped with `gettext_lazy`, like the rest of Horilla |
| Testing | Engine unit tests (pure), service tests (DB), workflow/SoD tests, reconciliation property tests, end-to-end demo fixtures (see [04-test-strategy.md](04-test-strategy.md)) |
