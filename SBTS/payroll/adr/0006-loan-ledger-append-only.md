# ADR-0006: ICBM loans use an append-only ledger. Balances are derived. Duplicates are blocked by constraint.

- Status: Accepted · Date: 2026-11-16

## Context
"A schedule alone does not confirm the amount an employee still owes." Loans have FX terms, interest, holds, maternity pauses, direct payments, credits, reversals and revised schedules. Developers build the ledger, and Accounting certifies balances.

## Decision
- `LoanLedgerEntry` is insert-only (no update/delete in code; an admin delete permission is not granted to anyone). Corrections are `reversal` entries pointing at the original.
- Outstanding balance = Σ signed entries (opening_balance, interest +; collections, direct payments, credits −; reversals negate). It is computed with SQL aggregation and cached on `Loan.balance_cached` with the ledger sequence number for fast display.
- A loan becomes collectable only after an `opening_balance` entry is **verified** by a Loan Record Owner (the person who verifies cannot be the importer).
- Schedules are versioned. Importing a revised schedule creates a new `LoanSchedule(status=imported)`, which needs approval and supersedes the previous one.
- Duplicate prevention:
  - `Loan.loan_reference` is unique.
  - Partial unique index `(loan_id, period_id) WHERE entry_type='payroll_collection' AND reversed_by IS NULL`.
  - The engine checks the ledger and any other non-superseded version in the same period before proposing a collection.
  - Import is idempotent on `(loan_reference, file_sha256)`.
- Payroll collections are posted to the ledger at `APPROVED` and reversed automatically if that version is later superseded before bank submission. If bank payment fails for an employee, the collection stays posted, because the deduction happened. Treatment is per DEC-13.

## Consequences
- + A full history for Accounting. Balance at any date is reproducible. Duplicate deductions are impossible at the DB level.
- − More rows. Trivial at this scale.
