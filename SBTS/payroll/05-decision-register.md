# SBTS Payroll: Business Decision Register

These decisions belong to the business, not the development team. Each one has an owner, a default we will build against until it is decided, and the phase that is **blocked** if it is still open. Every default is a configuration value or a pluggable component, so changing it later doesn't require a redesign.

Status key: 🔴 Open · 🟡 Default assumed, awaiting confirmation · 🟢 Decided

| ID | Decision | Owner | Build-against default | Blocks | Status |
|---|---|---|---|---|---|
| DEC-01 | Pension rates and pensionable emoluments definition (which components count) | Accounting / HR | 8% employee, 10% employer of Basic + Housing + Transport (Pension Reform Act 2014 minimums). Components flagged `is_pensionable` | P4 | 🟡 |
| DEC-02 | PAYE method: band table, reliefs, annualisation (cumulative vs monthly × 12) | Accounting | Monthly × 12 annualisation using an Accounting-supplied band table effective for the period. Exact bands must be loaded by Accounting, the dev team does not pick them | P4 | 🔴 |
| DEC-03 | Company PAYE-support treatment: fixed, %, or full; grossed-up or not; which employees | Accounting / HR | Per-employee fixed or % of PAYE, no gross-up, shown as employer cost | P4 | 🔴 |
| DEC-04 | Proration method for joiners, leavers and mid-month changes | HR / Accounting | Calendar days in period | P4 | 🟡 |
| DEC-05 | Hourly rate rule: approved hourly rate vs reference monthly salary ÷ 140; who qualifies as "part-time hourly" | HR / Accounting | Use the explicit approved rate if set, otherwise reference salary ÷ 140 (divisor configurable) | P4 | 🟡 |
| DEC-06 | Maternity treatment: unit (hours vs days), 50% base (basic only vs gross), duration, ICBM pause rule, payslip label | HR / Accounting | Maternity hours × normal hourly-equivalent × 50% of the same components as normal pay. PAYE applies. ICBM paused for every period containing maternity. Label "Statutory leave pay" | P4 | 🔴 |
| DEC-07 | Overtime: paid rate or time off in lieu | Management / HR / Accounting | Record extra hours only, with no pay (per briefing) | Not blocking (deferred feature) | 🟡 |
| DEC-08 | ICBM loans: interest method (flat / reducing), FX treatment (fixed at contract date vs period rate), collection currency, early settlement rule | Mrs. Lewis / Accounting | Collect the scheduled amount in NGN at the schedule's stated amount. FX recorded for evidence only | P5 | 🔴 |
| DEC-09 | Bank file format, bank(s), signatories, upload channel | HR / Accounting / Management | Existing "Salary Advice" DOCX/XLSX letter + generic CSV | P7 | 🔴 |
| DEC-10 | Final payroll approver(s) and their delegate | Management | A named approver group with at least two members | P6 | 🔴 |
| DEC-11 | Can the bank submitter (Abess) also be the preparer or approver? | Management | No. Submitter ≠ preparer. Submitter may equal approver | P6 | 🟡 |
| DEC-12 | Corrections after bank submission: off-cycle run vs carry to next month | Accounting / Management | Next-month adjustment line (positive or negative), with an off-cycle run available | P7 | 🟡 |
| DEC-13 | Failed bank payments: re-pay process; publish payslip anyway?; loan collection stands? | Accounting | Re-pay list. Publish payslip. Collection stands (the deduction happened) | P7 | 🟡 |
| DEC-14 | Who sees maternity/medical details | HR | HR Reviewer group only | P8 | 🟡 |
| DEC-15 | Accounting export: GL account codes, cost-centre mapping, journal format and target system | Accounting | CSV journal with configurable account map per component, by department as cost centre | P7 | 🔴 |
| DEC-16 | Pay date and payroll calendar (input cut-off, approval deadline) | Management / Accounting | Inputs lock on the 20th, pay on the last working day | P6 | 🟡 |
| DEC-17 | Minimum net pay / maximum deduction rule | Accounting / HR | Block when net < 0. No other floor | P4 | 🟡 |
| DEC-18 | Monthly input workbook: final layout for any data not held in HRIS | Operations / Dev team | Dev team proposed v1 (`payable_hours_correction`: employee_id, date, hours, reason) in P3. Operations to confirm | P3 | 🟡 |
| DEC-19 | Historical go-live: first payroll month; parallel-run months; opening YTD figures for PAYE | Management / Accounting | One parallel run against the existing process before go-live. YTD import if cumulative PAYE is chosen | P9 | 🔴 |

## Implementation status (2026-11-16)

The calculation engine (Phase 4) implements every 🟡/🔴 default above as configuration or a documented rule, so the owners can check real figures in the **Calculation preview**. Accounting's worked examples for DEC-01, 02, 03, 04, 05, 06 and 17 should be added to `sbts_payroll/tests/test_engine.py` once approved tables are loaded.

## How to close a decision

1. The owner confirms in writing (email or a signed briefing note). Link it in the *Status* column.
2. The dev team turns it into config (`PayrollPolicy` / `StatutoryRateTable`) or a ticket, and adds a test case with the owner's worked example.
3. Mark it 🟢 with the date.
