# SBTS Payroll: HRIS Data Assessment

Briefing deliverable #1: what the HRIS already holds, what's missing and what's unverified, with an owner for each gap.

**Method:** a schema review of the NexusHR codebase (2026-11-16). Phase 1 task P1.2 adds a **data-quality report** (`manage.py payroll_data_audit`) that fills in the *Populated %* column from production data. A field "exists" in the schema; it is "available" only when it is populated and trustworthy.

Legend: ✅ Available in schema · ⚠️ Exists but unverified, partial or wrong type · ❌ Missing (new field/model needed) · 📥 Supplied externally

## A. Employee payroll profile

| Required data | HRIS location | State | Gap / action | Owner |
|---|---|---|---|---|
| Employee ID | `Employee.badge_id`, `Employee.id` | ✅ | Confirm `badge_id` is the official ID, unique and populated for all staff | HR |
| Employer (company) | `EmployeeWorkInformation.company_id` | ✅ | Confirm every active employee has one | HR |
| Employment type | `EmployeeWorkInformation.employee_type_id` | ⚠️ | Free list. Map values to payroll employment types (permanent, contract, part-time hourly) | HR |
| Employment status | `Employee.is_active`, `Contract.contract_status` | ⚠️ | Two sources. Rule: payroll eligibility = active employee **and** an active approved `CompensationTerm` | HR / Dev |
| Contract details / dates | `payroll.Contract` (start, end, wage_type, pay_frequency) | ⚠️ | Not every employee has a contract. Coverage to be measured | HR |
| Joining date | `EmployeeWorkInformation.date_joining` | ⚠️ | Verify population. Used for joiner proration | HR |
| Leaving date | `offboarding` app / `Contract.contract_end_date` | ⚠️ | No single "last working day" field. Need confirmed `EmploymentEvent(leaver)` | HR |
| Pay basis (monthly / hourly) | `Contract.wage_type` (daily / monthly / hourly) | ⚠️ | Seed `CompensationTerm.pay_basis`. Reject `daily` (out of scope) | HR / Accounting |
| Approved salary / rate | `Contract.wage` (Float), `EmployeeWorkInformation.basic_salary`, `salary_hour` (Integer) | ⚠️ | Three possible sources with float/int types and no approval record. New `CompensationTerm` (Decimal, effective-dated, approved) | HR / Accounting |
| Reference monthly salary (hourly staff) | — | ❌ | New field on `CompensationTerm` | HR / Accounting |
| Salary components (basic, housing, transport…) | Horilla `Allowance` (rule-based, not per employee) | ❌ | New `SalaryComponent` per term, with pensionable/taxable flags | Accounting |
| Effective dates of salary changes | — (contracts only) | ❌ | `CompensationTerm.effective_from/to` | HR |
| Bank name / account number | `EmployeeBankDetails.bank_name`, `account_number` | ⚠️ | No verification record. Bank sort/NIP code is in the generic `any_other_code1` field | HR / Accounting |
| Bank verification | — | ❌ | New `BankVerification` (fingerprint + verifier) | Accounting |
| Tax ID (TIN) | `Employee.tin_number` | ⚠️ | Recently added. Population unknown | HR |
| NIN | `Employee.nin_number` | ⚠️ | As above | HR |
| State of tax residence / tax authority | — | ❌ | Needed on the PAYE schedule if remitted per state. Add to `StatutoryProfile` (confirm in DEC-02) | Accounting |
| Pension: PFA name, RSA PIN | — | ❌ | New on `StatutoryProfile` | HR |
| Pension exemption | — | ❌ | New flag | HR / Accounting |
| Company PAYE-support arrangement | — | ❌ | New on `StatutoryProfile` (DEC-03) | Accounting / HR |
| ICBM loan reference | `payroll.LoanAccount` (Float, no ref) | ❌ | New `sbts_payroll.Loan` with unique `loan_reference` | 📥 Mrs. Lewis |

## B. Monthly attendance and inputs

| Required data | HRIS location | State | Gap / action | Owner |
|---|---|---|---|---|
| Payroll month / period | — | ❌ | New `PayPeriod` | Dev |
| Approved roster | `base.Roster` (`is_published`, `is_off`, shift) | ⚠️ | Check coverage: are all hourly staff rostered every day? Published = approved? | Operations |
| Shift hours | `base.EmployeeShift` / `EmployeeShiftSchedule` | ✅ | Used to derive rostered hours | Operations |
| Biometric attendance | `attendance.Attendance` (fed by `biometric` devices), `AttendanceDailyHours` | ⚠️ | Check device→employee mapping (`BiometricEmployees`) is complete, and how missing check-outs appear | Operations |
| Payable hours (reviewed) | `AttendanceSummaryHours` (`is_manually_edited`) | ⚠️ | No review/approver record. New `AttendanceSummary.payable_hours` with reviewer | Operations |
| Approved leave | `leave.LeaveRequest` (status approved), `LeaveType` | ✅ | Map leave types: paid / unpaid / maternity | HR |
| Maternity leave identification | `LeaveType` | ⚠️ | Need a flag on the leave type, or a configured list in `PayrollPolicy` | HR |
| Joiners / leavers / salary changes | Partial (see A) | ⚠️ | `EmploymentEvent` detection + HR confirmation | HR |
| Approved extra pay | Horilla `Allowance` / `Reimbursement` | ⚠️ | Not period-scoped or approved per payroll. New `InputAdjustment` | HR / Accounting |
| Authorised deductions | Horilla `Deduction` (one-time) | ⚠️ | New `InputAdjustment` | Accounting |
| Extra hours | `attendance.AttendanceOverTime` | ✅ | Recorded only (DEC-07) | Operations |
| Review status, checker, notes, evidence | — | ❌ | On `AttendanceSummary` / `AttendanceException` | Dev |

## C/D. Statutory and loans

| Required data | Location | State | Gap / action | Owner |
|---|---|---|---|---|
| PAYE bands and reliefs | Horilla `TaxBracket` / `FilingStatus` (Float, python code) | ❌ (not reused) | New `StatutoryRateTable` | 📥 Accounting (DEC-02) |
| Pension rates | — | ❌ | `StatutoryRateTable` | 📥 Accounting (DEC-01) |
| Individual loan schedules | — | ❌ | `LoanSchedule` import | 📥 Mrs. Lewis |
| Loan terms: currency, FX evidence, interest | — | ❌ | `Loan` fields + file upload | 📥 Mrs. Lewis |
| Verified opening balances | — | ❌ | `LoanLedgerEntry(opening_balance)`, verified | 📥 Accounting / loan-record owner |
| Historical collections, direct payments, credits | Horilla `Payslip.installment_ids` (if any were run) | ❌ | Historical ledger import | 📥 Accounting |

## Data-readiness exit criteria (Phase 1 gate)

- [ ] The audit command runs against a copy of production and produces a populated-% figure for every row above.
- [ ] Every ❌ and ⚠️ row has an owner, a supply method (HRIS screen, import template or config) and a target date.
- [ ] Active employees with missing bank, TIN, pay basis or salary are listed by name and sent to HR.
- [ ] HR and Accounting sign the assessment.
