# NexusHR for SBTS: Pages, Roles and Access

How NexusHR works after the November 2026 simplification: four roles, one company (SBTS), and only the pages SBTS uses. Everything here was read from the code and the access tables were **measured** against the demonstration month on 2026-11-24.

For a guided, click-by-click check of all of it, use the **interactive walkthrough** (§9).

---

## 1. At a glance

| | |
|---|---|
| **Company** | One: **SBTS**. The company picker is gone and a second company can't be added by any route (form, admin, API). |
| **Roles** | Four: **Super admin, Admin, HR, Employee**. Everyone holds exactly one. |
| **Payroll** | One: the SBTS payroll (menu **Payroll**). Horilla's generic payroll is switched off; only its employee **Contracts** remain, under Employee. |
| **Modules** | Employee, Attendance, Leave & Requests, Payroll, Performance, Offboarding, Assets, Reports, Settings. |
| **Deleted** | Recruitment, Onboarding, Project, Helpdesk; the WhatsApp, LDAP, Google Meet, LinkedIn and Outlook integrations; face-detection and geofencing check-in; Horilla's demo data. Code and database tables removed (Phase 6). |
| **Switched off** | Every module's separate dashboard; Organisation Chart; Policies & Discipline; UI customisation (dashboard layout, colour themes, menu visibility); and the pages in §7. |

---

## 2. Roles

Defined in [base/sbts_roles.py](../../base/sbts_roles.py). The groups are rebuilt after every `migrate`.

| Role | Does | Cannot |
|---|---|---|
| **Super admin** | Everything, including making people Admin, Advanced Permissions, Background Jobs. Second approver for an Admin's own changes. | Approve a payroll they prepared (enforced for superusers too) |
| **Admin** | Everything HR does, **plus every approval and payment step**: sign off the month and run payroll, bank file, payment outcomes, tax and pension rates, approving HR's profile changes and adjustments, verifying bank details and ICBM loan entries, promoting HR's spreadsheet uploads. Manages HR and Employee roles. | Make someone Admin; change their own role or the Super admin's; approve their own work |
| **HR** | Employees, contracts, work schedules, attendance, leave and all requests, performance, offboarding, assets. Payroll preparation: profiles, the Monthly Review (fix problem days, approve each employee's time), extra pay and deductions, ICBM loan entries, correction lines, reports, journal, publish payslips. | Any approval or payment step (the permissions are removed from HR on every sync) |
| **Employee** | Own dashboard, profile, attendance, leave and requests, performance, asset requests, own payslips | See the staff list or anyone else's profile or payslip |

### How people and roles are created

| What | How |
|---|---|
| A login | Created when HR adds an **employee** (Employee › Employees › Create). Username = email, first password = phone number, changed at first login. |
| The first role | Automatic: every new employee starts as **Employee**. |
| Changing a role | **Settings › Users & Roles** (Admin and Super admin). One dropdown per person. Each change is written to the admin log with who made it. |
| Rules | Admin can set **Employee** or **HR**. Only the Super admin can set **Admin**. Nobody changes their own role. The Super admin account isn't managed from this page. |
| Fine-grained permissions | **Settings › Advanced Permissions** (Super admin only). For edge cases; roles are the normal tool. |
| Test logins | `make local-seed-sbts` (four logins) or `make local-demo STAGE=inputs RESET=1` (four logins + the October demo month). Password `Test@1234`. Refused with `DEBUG=False`. |

### Two-person rules (enforced on the server, superusers included)

| What | Maker | Checker |
|---|---|---|
| Payroll profile, terms, statutory details | HR | Admin |
| Extra pay / deduction (input adjustment) | HR | Admin |
| Spreadsheet upload (payable hours) | HR | Admin (promotes) |
| ICBM loan entry or import | HR | Admin |
| Tax / pension tables, payroll policy | Admin | **another** Admin or the Super admin |
| Employees' time for the month | HR approves (each or in bulk) | Admin signs off the month; must not have approved anyone's time |
| Payroll run | — (no separate preparer) | Admin runs payroll after sign-off; it is calculated and approved in one step |
| Correction run after payment | HR enters the correction lines | Admin who entered no line calculates and approves it |
| Bank file, submission, payment outcomes | Admin, approved versions only; not anyone who approved the time (or entered the corrections) | — |
| Bank details | changed by HR in the employee record | verified by Admin; a later change makes the verification **stale** |

There is no Submit / Approve / Return step any more: payroll is run and approved from the Monthly Review (Phase 7).

---

## 3. Who can open which page (measured)

✅ 200 · ⛔ 403 · ↪ redirected (no permission). Demo month, 2026-11-24.

| Page | Super admin | Admin | HR | Employee |
|---|---|---|---|---|
| My Payslips | ✅ | ✅ | ✅ | ✅ |
| Payroll Runs, run detail, calculation preview | ✅ | ✅ | ✅ | ⛔ |
| Monthly Inputs, period detail, new adjustment | ✅ | ✅ | ✅ | ⛔ |
| ICBM Loans, loan detail, loan imports | ✅ | ✅ | ✅ | ⛔ |
| Payroll Profiles, profile detail, new profile | ✅ | ✅ | ✅ | ⛔ |
| Approvals (HR can open it; only Admin can approve) | ✅ | ✅ | ✅ | ⛔ |
| Statutory Config (read) | ✅ | ✅ | ✅ | ⛔ |
| New rate table | ✅ | ✅ | ⛔ | ⛔ |
| Data Readiness | ✅ | ✅ | ✅ | ⛔ |
| Background Jobs | ✅ | ⛔ | ⛔ | ⛔ |
| Settings › Users & Roles | ✅ | ✅ | ⛔ | ⛔ |
| Settings › Company | ✅ | ✅ | ✅ | ↪ |
| Employee › Contracts | ✅ | ✅ | ✅ | ↪ |
| Employee › Employees (staff list) | ✅ all | ✅ all | ✅ all | only themselves |

Opening a page is not the same as acting on it: every button is checked again in the service layer (§2 two-person rules).

### Menus per role (measured)

| Menu | Super admin / Admin | HR | Employee |
|---|---|---|---|
| Employee | My Dashboard, Employees, Contracts, Work Schedules, Configuration | same | My Dashboard |
| Attendance | My Attendance, My Work Notes, Team Attendance | same | My Attendance, My Work Notes |
| Leave & Requests | My Leave, Leave Approvals, Leave Allocation, Attendance Corrections, Shift / Work Type & Documents, Leave Balances, Public Holidays, Configuration | same | My Leave, Leave Allocation, Attendance Corrections, Shift / Work Type & Documents, Public Holidays |
| Payroll | My Payslips, Payroll Runs, Monthly Review, ICBM Loans, Payroll Profiles, Approvals, Statutory Config, Data Readiness (+ Background Jobs for Super admin) | same, without Background Jobs | My Payslips |
| Performance | Objectives, Key Results, 360 Feedback, 30-60-90 Evaluations, Meetings, Bonus Points, Configuration | same | Objectives, 360 Feedback, 30-60-90 Evaluations, Meetings, Bonus Points |
| Offboarding | Exit Process | same | — |
| Assets | Assets, Asset Batches, Requests & Allocation, Asset History | same | Requests & Allocation |
| Reports | Employee, Attendance, Leave, Asset, Performance | same | — |

---

## 4. Pages

### Employee
- **My Dashboard** (everyone): leave balance, attendance this month, open goals, last net pay and recent payslips (from the SBTS payroll, linking to My Payslips).
- **Employees** (HR, Admin, managers): staff list and profiles. Profile tabs: About, Work Type & Shift, Note, Documents, History, 30-60-90 Evaluation, Leave, Performance, Key Results, Asset, Attendance, Resignation, **Payroll** (read-only payroll status, linked to the payroll profile).
- **Contracts** (HR, Admin): contract wage and dates; the SBTS payroll reads them.
- **Work Schedules** (HR, Admin): shifts and rosters; rostered hours feed payroll.
- **Configuration** (HR, Admin).

### Attendance
- **My Attendance**: one row per day. Opening a day shows each clock-in / clock-out under **Activities**, which replaces the old check-in log page.
- **Team Attendance** (HR, Admin, managers).

### Leave & Requests
Every request and its approval in one menu: **My Leave**, **Leave Approvals** (HR, Admin, approvers), **Leave Allocation**, **Attendance Corrections**, **Shift, Work Type & Documents**, plus **Leave Balances**, **Public Holidays** and **Configuration** (HR, Admin).

### Payroll
The SBTS payroll. The payroll pages are described in detail in the payroll design docs; in role terms:

| Page | What happens there | Who acts |
|---|---|---|
| **My Payslips** | Own published payslips (PDF, bank account masked) | everyone |
| **Monthly Review** (one page per month) | Everyone's time, calculated automatically every hour from roster, clock-ins, leave and holidays; per-employee totals and a day-by-day breakdown with each employee's work note; problem days fixed inline (nothing is paid or docked by guesswork; unpaid needs evidence); joiners/leavers and extra pay waiting for action; HR approves each employee or in bulk (employees with problems are skipped); a **Before payroll runs** check lists anyone who would block the run (must be fixed), anyone without verified bank details and anyone not in the payroll; Admin clicks **Sign off & run payroll** once: the month is frozen, pay is calculated and approved, and every report is produced automatically; then, per pay group, Admin creates the bank file (naming cash/cheque payees inline), marks it sent to the bank and clicks **Payments confirmed** (ticking any the bank rejected, with its reason); payslips are published automatically once payments are recorded | HR approves time; Admin approves extra pay, signs off (only if they approved no one's time) and runs payroll |
| **Imports & history** (from the review page) | Spreadsheet upload of payable-hours corrections, every adjustment, and the month's change log | HR; Admin promotes uploads |
| **My Work Notes** (Attendance menu) | Each employee writes what they worked on each day (optional hours); frozen once the month is signed off | everyone |
| **Payroll Profiles** | Payroll record linked to the HR employee: pay basis, effective-dated terms, statutory data, bank verification | HR creates and submits; Admin approves and verifies bank details |
| **Approvals** | Everything waiting for a checker | Admin (Super admin for Admin's own) |
| **ICBM Loans** | Loans, schedules, append-only ledger, holds | HR enters; Admin verifies |
| **Payroll Runs** | Runs created by Admin's "Run payroll": versions, reconciliation checks, explained pay lines, outputs (register, employer cost, PAYE, pension, loans, journal), bank file and payment outcomes, payslip publication, audit trail; correction runs | HR produces reports, enters corrections, publishes; Admin produces the bank file, records outcomes, approves corrections |
| **Statutory Config** | PAYE bands, pension rates, policy, effective-dated | Admin makes; another Admin or the Super admin approves |
| **Data Readiness** | Which HR fields payroll needs are missing or unverified, with an owner per gap | HR, Admin |
| **Background Jobs** | Technical queue monitor (calculations, files, notifications) | Super admin |

### Settings
**General:** System Preferences, **Users & Roles**, Advanced Permissions (Super admin), Audit & History. **Organization:** Company (SBTS details only), Departments, Job Positions, Weekly Off Days. **Email:** Servers, Templates, Automations. **Attendance:** Time Policies, Attendance Rules. **Integrations:** Google Drive Backup.

---

## 5. HR records the payroll reads

| HR page | What payroll takes |
|---|---|
| Employee profile | Name, email, phone, department, position, employee type, join date, TIN, NIN |
| Employee profile › Bank details | Bank and account. A change makes the payroll bank verification **stale** until Admin re-verifies |
| Employee › Contracts | Contract wage and dates |
| Employee › Work Schedules | Rostered hours |
| Attendance (clock-ins) | Biometric hours |
| Leave & Requests (approved leave) | Paid and unpaid leave |
| Public Holidays, Weekly Off Days | Days that are not exceptions |

---

## 6. One company

`SBTS_SINGLE_COMPANY = True` ([base/single_company.py](../../base/single_company.py)): the Company record refuses to create a second company, the Create and Delete buttons are gone, and the company picker only appears if more than one company exists. The test suite turns the guard off because it builds several companies to prove company data stays separate.

---

## 7. What was switched off, and how to switch it back

Nothing was deleted. Pages are switched off in one place, `horilla/settings/base.py`:

| Setting | Contents |
|---|---|
| `SIMPLIFY_DISABLED_PATH_PREFIXES` | `payroll/` (Horilla's generic payroll, except contracts) |
| `SIMPLIFY_DISABLED_URL_NAMES` | module dashboards; Organisation Chart; Policies & Discipline; dashboard layout editing; colour themes; menu visibility; check-in log; Daily Work Status; Late Arrival & Early Departure; Monthly Summary; Restricted Leave Periods; Job Roles; tour authoring; company create/delete |
| `SIMPLIFY_DISABLED_PROFILE_TABS` | old payroll tabs, Groups & Permissions, Mail Log, Penalty Account |
| `FEATURE_ACCESS_OPEN_BY_DEFAULT = False` | employees don't browse the staff list or other profiles |

A switched-off page disappears from menus, Settings and profile tabs, and its address answers **404** for everyone ([horilla/simplify.py](../../horilla/simplify.py)). Removing its entry switches it back on. The deleted modules can't be switched back on: their code and tables are gone (migration `base/0015_remove_unused_modules`).

The 18 detailed roles of the first build (HR Manager, Leave Manager, Payroll: HR Reviewer …) were deleted by migration `base/0014_remove_old_roles` and are never recreated. Their permission lists remain in code (`sbts_payroll/roles.py`) as the building blocks of the four roles.

---

## 8. Test data

```bash
make local-demo STAGE=inputs RESET=1   # SBTS + 4 logins + October 2026 demo month
make run                               # http://localhost:8000
make local-worker                      # second terminal: background jobs
```

`STAGE`: `inputs` (start of the walkthrough), `ready` (inputs locked), `approved` (both runs v1 approved), `published` (everything done). Only test data is reset. Password `Test@1234`.

| Login | Role |
|---|---|
| `test.superadmin` | Super admin |
| `test.admin` | Admin |
| `test.hr` | HR |
| `test.employee` | Employee (TEST Emeka Obi) |
| `test.d01@sbts.test` … `test.d11@sbts.test` | Employee (the test employees below; names start with TEST, badges TEST-D01 …) |

| Employee | Scenario | What it tests |
|---|---|---|
| D01 Ada Okafor | Monthly, fully approved, bank verified, bonus | Normal monthly pay; payslip |
| D02 Bola Adeyemi | Profile, term, statutory pending | Approvals, maker-checker; loan on hold |
| D03 Chidi Nwosu | Hourly, 6 attendance exceptions | Hourly pay, exception workflow |
| D04 Dayo Bello | Draft terms that don't add up | Refused on submit; never paid |
| D05 Efe Ighalo | Bank changed after verification; two loans | Stale bank verification; loan cap |
| D06 Funmi Lawal | No bank account; leaves 24 Oct | Paid by other means; pro-rata |
| D07 Gbenga Musa | HR contract, no payroll profile | Create a profile from HR data |
| D08 Halima Sani | Maternity; pending raise | 50% maternity pay; failed payment |
| D09 Ibrahim Garba | Statutory rejected; joins 6 Oct | Correct and resubmit; pro-rata |
| D10 Jide Oladipo | Pension-exempt, PAYE support | Statutory variations; unverified loan |
| D11 Kemi Ajayi | No TIN, daily wage, shared account | Data Readiness blockers |

Expected figures (TEST tax and pension tables), identical to the original demo and pinned by `sbts_payroll/tests/test_demo_single_company.py`: monthly v1 net **2,310,271.61**, hourly v1 **252,399.20**; after the 9 % pension change, monthly v2 **2,292,013.22**, hourly v2 **249,791.60**.

---

## 9. Interactive walkthrough

Step-by-step validation of every briefing deliverable with the four logins: who to log in as, which page, what to do, what you should see, and why it matters. Each step is marked Pass / Fail / Skip with a note, shared per test cycle.

- Source: [15-validation-walkthrough.html](15-validation-walkthrough.html) (opened as a file, results stay in that browser).
- Shared copy: https://claude.ai/artifact/1p2D2rWEqiNBHNHH6dHbCz
