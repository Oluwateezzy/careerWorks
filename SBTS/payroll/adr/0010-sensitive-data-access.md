# ADR-0010: Restricting bank and medical data

- Status: Accepted · Date: 2026-11-16

## Decision
- **Bank:** mask account numbers in all UI and reports except the bank file. Bank-file download requires `export_bank_file` and every download is logged. Files are served through Django protected-media views (the existing nginx config proxies `/media/` to Django for this reason).
- **Field-level encryption at rest** for account numbers is *deferred*. We rely on DB-at-rest encryption and backups on the host. We revisit this if the security review (P8.5) asks for it. Reason: `EmployeeBankDetails` is an existing HRIS table and encrypting it would affect other modules.
- **Medical:** maternity is represented in payroll only as an hours/pay category. Leave type details, evidence and notes need `view_medical_flag` (HR). The payslip label is configurable (DEC-14).
- **Employee self-service:** a dedicated view filters by `request.user` and published status. There are no ID-based lookups without an ownership check. Tests cover IDOR (insecure direct object reference) attempts.

## Consequences
- + Meets the briefing controls with low impact on other modules.
- − Encryption at rest is deferred and documented as residual risk.
