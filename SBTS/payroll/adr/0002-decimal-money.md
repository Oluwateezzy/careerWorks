# ADR-0002: Money is `Decimal`, rounded half-up to kobo per line

- Status: Accepted · Date: 2026-11-16

## Context
Payroll outputs must agree exactly: the register net equals the bank file, and payslip deductions equal the statutory schedules. Binary floats cannot guarantee this.

## Decision
- All monetary DB fields: `DecimalField(max_digits=18, decimal_places=2)`. Rates and percentages: `DecimalField(max_digits=12, decimal_places=6)`. Hours: `DecimalField(max_digits=8, decimal_places=2)`.
- Python code uses `decimal.Decimal` only. A `money()` helper quantizes with `ROUND_HALF_UP` to `0.01`. Creating money from a `float` raises an error (a lint test enforces it).
- Each `ResultLine.amount` is rounded on creation. Totals are **sums of rounded lines** and are never recomputed from unrounded intermediates.
- PAYE is computed on an annualised basis at full precision, then the period amount is rounded once.
- Foreign-currency loan amounts are stored in the original currency with an `fx_rate` and a rounded `amount_ngn`.

## Consequences
- + Deterministic, reconcilable totals.
- − Adapters must convert float HRIS values (e.g. `Contract.wage`) through `Decimal(str(value))` at the boundary.
