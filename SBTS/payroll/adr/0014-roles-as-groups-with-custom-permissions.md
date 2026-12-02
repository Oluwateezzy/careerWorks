# ADR-0014: Payroll roles are Django groups with custom model permissions, seeded by migration

- Status: Accepted · Date: 2026-11-16

## Decision
- Custom permissions are declared in `sbts_payroll` model `Meta.permissions` (e.g. `prepare_payroll`, `approve_payroll`, `export_bank_file`, `verify_loan_balance`, `view_medical_flag`).
- A `post_migrate` hook (`sbts_payroll.roles.sync_roles`) creates groups (Attendance Monitor, Operations Reviewer, HR Reviewer, Accounting Preparer, Payroll Approver, Bank Submitter, Loan Record Owner, Payroll Config Admin) with their permissions. Membership is managed in the existing Horilla settings UI. **Grant roles per company** (`CompanyGroupAssignment`). With `COMPANY_SCOPED_PERMISSIONS=True`, plain group membership grants nothing (found in P2).
- Checks use the existing `permission_required` decorator pattern in views plus `services.permissions.require(actor, perm)` in services.
- `RoleMatrixTests` in `sbts_payroll/tests/test_config_roles_views.py` asserts the role→permission matrix. It is the regression check for access control. `perm_baseline.json` (a snapshot of demo users' permissions) is not used for this.
