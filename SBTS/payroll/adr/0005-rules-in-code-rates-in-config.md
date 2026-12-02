# ADR-0005: Calculation rules in code; statutory rates and policy values in effective-dated config

- Status: Accepted · Date: 2026-11-16

## Context
Horilla lets admins store Python tax code in the DB (`FilingStatus.python_code`, sandboxed by `safe_tax_code`). SBTS rules (monthly vs hourly, maternity 50%, ICBM pause, PAYE support) are specific, must be reviewed and must be tested. Rates (PAYE bands, pension %) change by law and need approval, not deployments.

## Decision
- Rules are Python functions in `sbts_payroll/engine/steps/*.py`, covered by unit tests and golden files.
- Values live in effective-dated tables:
  - `StatutoryRateTable` (type: PAYE / pension / relief; `effective_from`; JSON bands validated by a schema; `status` maker-checker)
  - `PayrollPolicy` (hours divisor = 140, maternity pay % = 50, proration method, minimum net rule, rounding mode)
- The engine picks the table effective on the **period end date** and records the table ID and version in the snapshot.
- No user-editable code. `safe_tax_code` is not used by `sbts_payroll`.

## Consequences
- + Law changes are a data change with approval and audit. Rule changes go through code review and tests.
- − New rule types need a deployment. Acceptable.
