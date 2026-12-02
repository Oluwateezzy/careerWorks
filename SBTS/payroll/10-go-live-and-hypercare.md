# SBTS Payroll: Parallel Run, Go-Live and Hypercare (P9.5–P9.7)

> **Superseded for day-to-day use (2026-11-24).** NexusHR now runs with four roles (Super admin, Admin, HR, Employee) and one company (SBTS). The logins, role names and companies below come from the first build. Use [14-pages-roles-and-access.md](14-pages-roles-and-access.md) and the interactive walkthrough [15-validation-walkthrough.html](15-validation-walkthrough.html) instead. The payroll figures are unchanged.

## 1. Parallel run (P9.5, DEC-19)

Run one live month in SBTS Payroll **alongside** the current process. Payment still comes from the current process.

1. Enter the month's real inputs in SBTS Payroll (staging copy of production, access-controlled), then calculate and approve as normal. **Do not** submit the SBTS bank file.
2. Accounting exports the same month from the current process as CSV:

   ```
   badge_id,net,gross,paye,pension_ee,loan_deductions
   SBTS0001,397980.00,500000.00,66020.00,36000.00,0.00
   ```

   Only `badge_id` and `net` are required. Add any other columns you want compared.
3. Compare:

   ```bash
   manage.py payroll_parallel_compare --run <run id> --current current.csv --out parallel-oct.xlsx
   ```

   The command lists every employee who differs or appears on one side only, and exits non-zero unless everything matches. The workbook highlights each difference and has **Explanation** and **Accepted by** columns.
4. Accounting fills in an explanation for every highlighted row:
   - a known error in the current process
   - a policy change (e.g. pension base)
   - a rounding difference
   - a defect, logged as **sev-1** if it is ours
5. **Exit criterion:** per-employee net difference = 0, or every difference explained and accepted in writing by Accounting.

## 2. Go-live readiness (P9.6)

### Automated check

```bash
manage.py payroll_go_live_check --company "SBTS Group" --date 2027-01-31
```

| Area | Checks (FAIL blocks go-live; WARN needs written acceptance) |
|---|---|
| platform | DEBUG off · `SBTS_PAYROLL_ENABLED` on · no pending migrations · payroll media private · company-scoped permissions on |
| roles | Operations ≥ 1, HR ≥ 2, Accounting ≥ 1, **Approver ≥ 2 (DEC-10)**, Bank submitter ≥ 1, Loan owners ≥ 2, Config admins ≥ 2 · nobody both preparer and approver, or preparer and bank submitter (WARN) · **no demo/test logins** |
| config | Approved PAYE and pension tables and policy in force on the first pay date · no test tables or policies |
| people | Every active employee has an approved payroll profile (WARN) · bank details verified (WARN) |
| loans | Unverified opening balances listed (WARN: they won't be collected) |

The demo dataset fails this check on purpose (test logins and tables), which is how the check is tested.

### Signed checklist

| # | Item | Owner | Evidence | ✓ |
|---|---|---|---|---|
| 1 | All DEC items 🟢 in [05-decision-register.md](05-decision-register.md) (DEC-02, 03, 06, 08, 09, 10, 15, 19 are 🔴 today) | Management | Register signed | ☐ |
| 2 | UAT signed by every role, no open sev-1/sev-2 ([walkthrough](15-validation-walkthrough.html)) | Dev lead | Signed scripts | ☐ |
| 3 | Demonstration passed, both runs reconciled and signed ([09](09-demonstration-script.md)) | Accounting | Signed R1–R11 report | ☐ |
| 4 | Parallel run differences resolved (section 1) | Accounting | Signed workbook | ☐ |
| 5 | Production `.env`: `DEBUG=False`, strong `SECRET_KEY`, `ALLOWED_HOSTS`, `CSRF_TRUSTED_ORIGINS`, `SBTS_PAYROLL_ENABLED=True`, `COMPANY_SCOPED_PERMISSIONS=True`, SMTP for payslip emails. `manage.py check --deploy` clean | Dev lead | Output attached | ☐ |
| 6 | Migrations rehearsed on a copy of production. Backup taken just before go-live | Dev lead | Log | ☐ |
| 7 | Restore drill passed on the production backup (`make local-drill` / `scripts/payroll_restore_drill.sh`): restored artifact hashes match | Dev lead | Drill output | ☐ |
| 8 | Real users assigned to roles per company. Demo logins removed. At least two approvers | Management, HR | `payroll_go_live_check` output | ☐ |
| 9 | Accounting's approved PAYE and pension tables and policy (incl. journal account codes, DEC-15) loaded and approved | Accounting, Config admins | Config screen | ☐ |
| 10 | Every payroll profile approved. Bank details verified, or the exceptions accepted | HR, Accounting | Data Readiness report | ☐ |
| 11 | ICBM loans imported and opening balances verified by a second owner | Loan owners | Loans list | ☐ |
| 12 | Horilla's own payroll screens (Payroll › payslips/contracts run) hidden from users, so there is one source of pay | Dev lead | Screenshot of sidebar per role | ☐ |
| 13 | Bank format (DEC-09) confirmed with a test upload of a 1-naira or zero-value file to the bank, if the bank allows it | Abess | Bank acknowledgement | ☐ |
| 14 | `payroll_go_live_check` shows 0 FAIL, and every WARN accepted in writing | Dev lead | Output attached | ☐ |

**Go-live approved:** Management ____________ Accounting ____________ Dev lead ____________ Date ________

## 3. Hypercare: first live month (P9.7)

| When | What | Who |
|---|---|---|
| Daily during inputs (cut-off week) | 15-minute check-in: open exceptions, blocked employees, data readiness gaps | Ops, HR, Accounting, dev lead |
| Calculation day | Dev lead on call. Calculation preview reviewed before locking | Accounting, dev lead |
| Before approval | Compare with the parallel-run workbook's explained differences. Variance alerts (≥10%) reviewed | Accounting, approver |
| Bank day | Abess and Accounting together. R1 ✅ before upload. Outcomes recorded the same day as the bank's response | Abess, Accounting |
| After publication | `manage.py payroll_verify_artifacts --run <id>` · audit trail PDF filed · employee questions logged | Dev lead, Accounting |

**Fast-track defects:** a pay-affecting defect is sev-1. Fix it with a test, deploy on the same day, and correct pay through an **adjustment run** (never by editing an approved version). Every fix and correction is listed in the lessons-learned note.

**Exit criterion:** first live payroll paid with **no unreconciled difference**. Lessons-learned note written and filed with the decision register.
