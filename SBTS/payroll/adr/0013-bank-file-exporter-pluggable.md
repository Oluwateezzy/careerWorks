# ADR-0013: Pluggable bank-file exporters. The format is decided by the bank and Accounting.

- Status: Accepted · Date: 2026-11-16

## Context
The bank format and signatories are open items (briefing section 4). The repo already produces the "Salary Advice" DOCX/XLSX letter in the format the bank currently accepts.

## Decision
- `outputs/bank/base.py` defines a `BankExporter` interface: `render(batch) -> bytes`, `content_type`, `extension`, `validate(batch)`.
- The first implementation is `SalaryAdviceDocxExporter` / `SalaryAdviceXlsxExporter`, which reuse the existing formatting code. A `GenericCsvExporter` (account, bank code, name, amount, narration, reference) is provided for testing.
- When DEC-09 is decided, we add a bank-specific exporter. The selection is per company in `PayrollPolicy`.
- Every exporter includes the batch reference, period, count and total, and is subject to R1/R2.
- No direct bank API in this release. Abess uploads the file to the bank manually and records the outcome in the system.
