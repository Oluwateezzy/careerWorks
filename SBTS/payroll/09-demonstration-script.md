# SBTS Payroll: Demonstration Script (P9.2–P9.4)

> **Superseded for day-to-day use (2026-11-24).** NexusHR now runs with four roles (Super admin, Admin, HR, Employee) and one company (SBTS). The logins, role names and companies below come from the first build. Use [14-pages-roles-and-access.md](14-pages-roles-and-access.md) and the interactive walkthrough [15-validation-walkthrough.html](15-validation-walkthrough.html) instead. The payroll figures are unchanged.

The six briefing tests, then one complete **monthly** and one complete **hourly** payroll, shown live with real roles. Every figure below is checked automatically by `sbts_payroll/tests/test_demo.py` (`DemonstrationScriptTests`), so the script and the system can't drift apart.

> **The figures are only as good as the test rates.** The PAYE and pension tables in the demo dataset are TEST values (DEC-01/02 are open). Before the stakeholder demo, Accounting pre-computes the six cases from their approved tables, the dev team loads those tables and updates the expected values here and in `test_demo.py`, and Accounting seals the sheet (P9.2).

## Before the demo (10 minutes)

```bash
make local-demo STAGE=inputs RESET=1     # or: manage.py load_payroll_demo --stage inputs --reset
make run                                 # http://localhost:8000
make local-worker                        # second terminal: background jobs + notifications
```

Calculate, output files, the bank file and Publish are queued and finish within seconds. The run page shows a **Background work** box and refreshes itself. Use it in the demo: it shows the retries, the audit of every attempt and the dead-letter replay.

Open separate browser profiles (or private windows) for the roles. All passwords are `Test@1234`.

| Window | Login | Role |
|---|---|---|
| 1 | `ops.reviewer` | Operations |
| 2 | `hr.reviewer` | HR |
| 3 | `acct.preparer` | Accounting preparer |
| 4 | `payroll.approver` | Approver |
| 5 | `config.admin` / `config.admin2` | Rates (maker / checker) |
| 6 | `bank.submitter` | Abess |
| 7 | `d01@sbts.test` | Ada, employee |

Demo month: **October 2026, SBTS Group.** 8 monthly employees, 1 hourly (Chidi), plus:

- a joiner (Ibrahim, 6 Oct) and a leaver (Funmi, 24 Oct)
- a draft profile (Dayo, excluded)
- maternity (Halima)
- PAYE support (Jide)
- loans: Efe has two (the second capped), Bola's is on hold, Jide's balance is unverified until verified live

---

## Test 4: Attendance exception (Operations, HR) — 5 min

| Step | Who | Do | Show / expected |
|---|---|---|---|
| 4.1 | Ops | Monthly Inputs › October › Attendance › Chidi Nwosu | **6 open exceptions** (6, 7, 8, 10, 15, 16 Oct). Nothing is deducted: payable hours wait for resolution (ADR-0007) |
| 4.2 | Ops | 6 Oct › *Use planned hours* · "Forgot to clock out" | Resolved, with actor and time |
| 4.3 | Ops | 7 Oct › *Unpaid (approved)* without evidence, then with a PDF | First refused, then resolved. Evidence downloads as a file |
| 4.4 | Ops | Try **Sign off** for Chidi | Refused while 15/16 Oct (leave-related, HR) are open |

Then load the rest of the inputs. The loader respects what you resolved live:

```bash
manage.py load_payroll_demo --stage ready
```

(Resolves the remaining exceptions as Ops/HR, confirms events, approves adjustments, promotes the hours correction as a second Ops reviewer, signs off, locks the period, completes the profiles and verifies Jide's loan as a second loan owner.) Refresh: the period shows **Inputs locked**.

## Tests 1 and 2: Monthly and hourly employee (Accounting) — 8 min

| Step | Who | Do | Expected |
|---|---|---|---|
| 1.1 | Accounting | Payroll Runs › New run › October · **Monthly** › Calculate | 8 employees · net **2,310,271.61** · all checks ✅ · Dayo Bello excluded (profile is draft) |
| 1.2 | Accounting | Open **Ada Okafor** | Gross **500,000.00** · pension (8%) **36,000.00** · PAYE **66,020.00** · net **397,980.00**. Each line has a written explanation |
| 1.3 | | Point out | Ibrahim gross 293,548.39 (joined 6 Oct, 26 days). Funmi gross 154,838.70 (left 24 Oct). Halima 322,580.65 (maternity at 50%). Jide net 509,500.00 (PAYE support, loan 10,000) |
| 2.1 | Accounting | New run › **Hourly** › Calculate | Chidi gross **318,000.00** · net **252,399.20** (approved hours × rate; unpaid absence and corrections applied) |

## Test 5: Approval and change (Accounting, Approver) — 5 min

| Step | Who | Do | Expected |
|---|---|---|---|
| 5.1 | Accounting | Submit the monthly run, then try **Approve** (button or direct POST) | Refused: "You prepared or submitted this version" (enforced in the backend) |
| 5.2 | Approver | **Return** · "Explain Efe's two loans" | Back to *Calculated*. Accounting notified |
| 5.3 | Accounting | Resubmit. Submit the hourly run | Pending approval |
| 5.4 | Approver | Approve both | *Approved*. Timeline shows calculate → submit → return → submit → approve with names |

## Test 3: Loan case, and change after approval (Loans, Config, Approver) — 7 min

| Step | Who | Do | Expected |
|---|---|---|---|
| 3.1 | Accounting | ICBM Loans | October collections: **Efe 25,000 + 10,000** (second loan capped at its balance), **Jide 10,000**. **Bola: not collected (on hold, medical hardship)** |
| 3.2 | Config | New pension table 9% / 10%, effective 2026-10-01 › submit. Try to approve as yourself | Refused (maker-checker) |
| 3.3 | Config (2nd) | `config.admin2` approves | Both October runs **superseded** (v2 to recalculate). v1 loan collections **reversed** |
| 3.4 | Accounting | Recalculate both runs | Monthly net **2,292,013.22** · hourly **249,791.60** · Ada pension 40,500.00, PAYE 65,210.00, net 394,290.00 |
| 3.5 | Accounting → Approver | Submit, approve both v2 | Loan ledger: **exactly one** un-reversed collection per loan for October |

## Test 6: Final outputs (Accounting, Abess, Employee) — 10 min

| Step | Who | Do | Expected |
|---|---|---|---|
| 6.1 | Accounting | Monthly v2 › Outputs: register, employer cost, PAYE, pension, loans, journal | Six files with SHA-256. Regenerating gives the **same** fingerprint. R3–R6 ✅. Journal debits = credits |
| 6.2 | Accounting | Try **Bank file & payment** | Waiting for the bank submitter (DEC-11) |
| 6.3 | Abess | Produce bank file | Blocked: *Funmi Lawal: bank details missing* |
| 6.4 | Abess | Tick Funmi · "Cheque - no bank account on file" › Produce | **7 payees · NGN 2,162,245.48** + Funmi 129,767.74 by other means = net 2,292,013.22 (**R1 ✅**). Reference `SBTS-…-202610-M-V2` |
| 6.5 | Abess | Download, mark submitted (*Bank portal*, `UPL-2026-10-M`) | *Submitted to bank*. Run frozen |
| 6.6 | Abess | Outcomes: Halima **Failed** "Account dormant", rest Paid | paid 6 · failed 1 · paid total **1,904,035.80** |
| 6.7 | Accounting | Publish payslips | **8** published (failed payee included, DEC-13) |
| 6.8 | Ada | My Payslips › PDF | Net **394,290.00**. Account shown masked. Someone else's payslip → 404 |
| 6.9 | Accounting | Run › **Audit trail** › PDF | Every step with its actor. Segregation-of-duties checks ✅ |

## Complete runs (P9.3, P9.4)

The hourly run follows the same steps 6.1–6.7 (Chidi, bank file `…-H-V2`, paid). For sign-off, print:

1. **Reconciliation report:** run page, checks R1–R11, from Audit trail › PDF.
2. **Payroll register** and **bank file total** (equal, apart from paid by other means).
3. **Audit trail** PDF.

| Run | Net | Bank total + other means | R1–R11 | Signed (Accounting) | Signed (Management) |
|---|---|---|---|---|---|
| Monthly Oct 2026 v2 | 2,292,013.22 | 2,162,245.48 + 129,767.74 | ☐ | | |
| Hourly Oct 2026 v2 | 249,791.60 | 249,791.60 | ☐ | | |

## Fast paths

- Start from a later point: `--stage ready` (runs not created), `--stage approved` (both v1 approved) or `--stage published` (everything done, for browsing outputs). The `approved` and `published` stages skip the change in Test 3, so their figures are the v1 ones (monthly net 2,310,271.61; bank 7 payees 2,179,187.75; paid total 1,918,332.91).
- Reset at any time: `make local-demo STAGE=inputs RESET=1`.
