# ADR-0001: Build `sbts_payroll` as a new app alongside Horilla `payroll`

- Status: Accepted (proposed for team ratification)
- Date: 2026-11-16

## Context
The fork already ships Horilla's generic `payroll` app. It has several problems for SBTS:
- Money is stored as `FloatField` (`Payslip.net_pay`, `LoanAccount.loan_amount`, `Contract.wage`), so totals drift and cannot be reconciled to the kobo.
- `Payslip` is one mutable row per employee per period, with statuses `draft/review_ongoing/confirmed/paid`. There is no run, version, approval actor or segregation of duties.
- Loan installments are `Deduction` rows that the `post_save` signal on `LoanAccount` deletes and recreates. There is no ledger, opening balance, FX, hold or reversal.
- Calculation is a generic, condition-driven allowance/deduction engine that also allows Python tax code stored in the DB.
- Recent SBTS commits (bank advice DOCX/XLSX, TIN/NIN schedule) already build on top of it.

## Decision
Create a new Django app **`sbts_payroll`** that owns profiles, inputs, runs, versions, results, loans, outputs and the workflow. It **reads** HRIS data (employee, contract, attendance, leave, roster, bank) through adapter functions and does not change the behaviour of the Horilla `payroll` app. Existing bank-advice formatting code (`payroll/methods/bank_export_services.py`) is moved into a shared helper and used by the new exporters.

The Horilla payslip menu stays available until SBTS cut-over. After that, we hide its run/payslip-generation entry points behind a setting (`SBTS_PAYROLL_ENABLED`) so users cannot run payroll from two places.

## Consequences
- + Clean Decimal, versioned and auditable model without risky migrations of upstream tables.
- + Upstream Horilla merges stay feasible because we don't touch core `payroll` models.
- − Some concepts are duplicated (contract wage vs `CompensationTerm`). Mitigation: a one-time seeding command plus a divergence report (P2).
- − Two payroll menus during transition. Mitigation: feature flag and permissions.

## Alternatives considered
- **Extend Horilla `payroll` in place.** Rejected: converting Float to Decimal on upstream tables, signal-driven installments and the absence of versioning would mean rewriting most of the app anyway, with higher regression risk.
- **Separate service/microservice.** Rejected: one small team, one database, and heavy reuse of Django auth, permissions, audit and templates.
