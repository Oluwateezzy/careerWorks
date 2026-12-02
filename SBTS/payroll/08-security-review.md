# SBTS Payroll: Phase 8 Security Review (P8.5)

**Scope:** the `sbts_payroll` app and the core files it touches (`base/views.py` `protected_media`, settings, test runner), checked against OWASP ASVS 4.0 Level 2 for access control (V4), input validation (V5), files and resources (V12), and error handling and logging (V7).
**Date:** 2026-11-16. **Reviewer:** dev team (code review plus automated suites). An independent reviewer should repeat this before go-live (P9.6).

## Findings

Severity is the impact before the fix. Every finding below is **fixed, with a regression test** in `sbts_payroll/tests/test_security.py` unless stated otherwise.

| ID | Severity | Finding | Fix | Test |
|---|---|---|---|---|
| S1 | **High** | `/media/<path>` (Horilla `protected_media`) served **any** file to **any** logged-in user. Payroll files sit under predictable paths (`sbts_payroll/outputs/<year>/<version>/…`, `sbts_payroll/payslips/<version>/…`). Any employee could download the bank file (full account numbers), the register or anyone's payslip, bypassing every payroll permission. | New setting `PRIVATE_MEDIA_PREFIXES = ("sbts_payroll/",)`. `protected_media` returns 404 for those paths (checked after path normalisation). Payroll files are served only by payroll views: artifacts and payslips as before, and evidence through a new `evidence/<kind>/<pk>/` view (company-scoped, permission-checked, always an attachment). | `IDORTests.test_payroll_media_not_served_by_media_view` (with a negative control proving the leak existed) |
| S2 | **High** | Under **"All my companies"** the permission backend unions a user's roles across their companies, and querysets cover all of them. An approver in company B who is only a preparer in company A could approve A's payroll. | Payroll screens require **one** selected company for non-superusers (`single_company` in `views/common.py`). "All my companies" shows a "Select one company" page (403). My Payslips stays available because it is ownership-based. | `IDORTests.test_all_my_companies_refused` |
| S3 | Medium | IDOR: `StatutoryRateTable`, `PayrollPolicy` and `LoanHold` had no company-scoped manager, so another company's draft tables, policies and holds could be opened, edited or approved by ID, and appeared in the approval queue. The employee profile's SBTS Payroll tab fetched any employee by ID. | Company-scoped managers on all three (group-wide rows with a blank company stay visible to all). Services use `.entire()`. The employee tab checks the employee's company against the selected company. | `test_other_company_objects_not_reachable` (every object URL), `test_approval_queue_and_config_lists_hide_other_company`, `test_employee_tab_scoped_to_company` |
| S4 | Medium | Uploads (attendance and adjustment evidence, FX evidence, imports, payment-outcome CSV) accepted any type and size. HTML/SVG uploads were a stored-XSS risk (Horilla does force download for those types), and large files a memory risk. An unreadable `.xlsx` or non-UTF-8 CSV caused a 500. | `sbts_payroll/uploads.py`: extension allow-list (no HTML, SVG, scripts or executables) and size caps (evidence and imports 10 MB, outcomes 2 MB). XLSX reads stop at the row limit. Clear messages for invalid files. `defusedxml` added so openpyxl parses uploaded workbooks with hardened XML parsing. | `InputHardeningTests.test_upload_type_and_size_limits`, `test_html_evidence_rejected_in_ui`, `test_bad_csv_encoding_and_bad_seq` |
| S5 | Medium | Spreadsheet formula injection (CWE-1236): openpyxl stores any text starting with `=` as a formula, and CSVs open in Excel. HR-entered names, departments or bank names could run formulas in Accounting's workbooks. | Every XLSX output stores such cells as text. CSV text fields starting with `= + - @` are prefixed with `'` (`outputs/files.safe_text`). Applies to the register, schedules, journal, bank file, audit and parallel-run workbooks. | `test_formula_injection_neutralised` |
| S6 | Medium | `parse_outcomes_csv`: `seq` 0 or negative silently addressed the **last** payees (Python negative indexing), so a typo could mark the wrong person paid or failed. | `seq` must be ≥ 1. | `test_bad_csv_encoding_and_bad_seq` |
| S7 | Low | Open redirect: `back()` followed `next` or `Referer` to any host. | Only same-host targets (`url_has_allowed_host_and_scheme`), otherwise the fallback. | `test_back_redirect_stays_on_site` |
| S8 | Low | Malformed numbers (`abc`, `NaN`, `Infinity`, `1e999999`) in hours, loan amounts and adjustment amounts caused 500s, or could reach the database. Adjustment-line `kind` was not validated. | `services/validation.to_decimal` (finite, bounded) used at every typed-number entry point. `kind` checked against its choices. | `test_malformed_numbers_are_validation_errors`, `test_adjustment_line_kind_and_amount_validated` |
| S9 | Low | Denials were inconsistent. Single-permission views redirected with a flash message (Horilla behaviour), while multi-permission views returned 403. | Every payroll view returns **403** on denial and **404** when the module is off. | `URLSweepTests` |
| S10 | Low | Tests wrote generated payroll files into the developer's real `media/` folder. | The test runner uses a temporary `MEDIA_ROOT` and deletes it afterwards. | All suites |

## Verified controls (no change needed)

- **Authorisation in the service layer** (ADR-0004): every state change re-checks its exact permission and SoD in the service, so the broad view-level gates (`RUN_PERMS`, `APPROVAL_PARTICIPANT_PERMS`) don't widen access. Covered by the P6/P7 suites and direct-POST tests.
- **CSRF:** every state-changing view is `require_POST` behind Django's CSRF middleware. The URL sweep posts with the test client, which enforces CSRF only when asked, so CSRF is covered by the framework, not this suite.
- **Output escaping:** templates use Django auto-escaping. No `|safe` or `mark_safe` on user data in `sbts_payroll`. Payslip PDFs are rendered from the same auto-escaped template.
- **Sensitive data:** full account numbers appear only in the bank file, which only the bank submitter can download. Every download is logged. Pages, other outputs, payslips and logs hold only masked numbers (`SensitiveDataTests`). Maternity details are masked for users without `view_medical_flag` (DEC-14 default, `test_inputs`).
- **Integrity:** outputs are deterministic and hashed. `manage.py payroll_verify_artifacts` re-checks every stored file (P8.7).

## Residual risks (accepted for now; re-confirm at go-live)

| Risk | Status |
|---|---|
| ADR-0010: account numbers are stored unencrypted in HRIS (`EmployeeBankDetails`), and bank files and payslips sit unencrypted on disk. Mitigated by S1, the access controls, download logging and server/disk permissions. Field- and file-level encryption is deferred. | **Re-confirmed.** Revisit if the hosting model changes. |
| Superusers bypass permissions (but not SoD). | Keep superuser accounts to the platform admins. The go-live check flags demo logins. |
| Developer management commands (`payroll_data_audit`, `seed_payroll_profiles`) write CSVs without formula escaping. | Operator-only tools, not user-facing outputs. |
| DEC-14: Accounting sees maternity pay lines in the register and payslip lines (needed to pay correctly). | Default stands until HR decides. |
| Horilla core (sessions, login, password policy, the rest of `/media/`) was out of scope. | Covered by the platform's own hardening. Run `manage.py check --deploy` at go-live. |

## Automated suites (P8.1–P8.3)

| Suite | What it proves |
|---|---|
| `URLSweepTests` | All 49 payroll URL names are classified (a new unclassified URL fails the test). Anonymous → login, employee without a role → 403 (My Payslips 200, someone else's payslip 404), the right role gets through, module off → 404 |
| `IDORTests` | A user holding **every** payroll role in another company gets 403/404 on all of company A's object URLs and evidence files. Lists and the approval queue don't leak A's records. "All my companies" is refused. Payroll media isn't served by `/media/` |
| `SensitiveDataTests` | No full account number in any payroll page, the employee tab, any output except the bank file, payslip PDFs or logs |
| `InputHardeningTests` | S4–S8 |
| `AuditReportTests` | P8.4 audit trail: every step with its actor, SoD checks pass and fail correctly, Excel and PDF exports |
