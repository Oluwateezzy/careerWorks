# ADR-0003: Payroll runs are versioned. Calculated and approved versions are immutable.

- Status: Accepted · Date: 2026-11-16

## Context
The briefing requires that "changes after calculation or approval must trigger the required review and recalculation" and that "all outputs must come from the same approved payroll version".

## Decision
- `PayrollRun` (period × company × pay group) has many `PayrollVersion`s. At most one version is non-terminal (partial unique index).
- On calculation, the version stores an **input snapshot** (canonical JSON of every value the engine used) and its SHA-256 `input_snapshot_hash`. Each `EmployeeResult` stores its slice of the snapshot.
- Once a version reaches `CALCULATED`, its results are read-only. A DB trigger-free approach is used: model `save()`/`delete()` guards plus service-layer checks, tested.
- Any change to an input that affects a version in `CALCULATED`, `PENDING_APPROVAL` or `APPROVED` (adjustment, exception resolution, profile term, bank verification, loan schedule, rate table) does the following:
  1. marks the version `SUPERSEDED` (voids its approval and reverses its proposed or posted loan ledger entries)
  2. creates version n+1 by copying the input approvals that are still valid
  3. notifies the preparer, who must recalculate, which then requires a fresh approval
- Before approving and before generating outputs, the service recomputes the snapshot hash from live inputs. A mismatch blocks the action ("inputs changed since calculation").
- After `BANK_SUBMITTED`, versions are frozen permanently. Corrections go through an adjustment or off-cycle run (DEC-12).

## Consequences
- + Every output is traceable to one immutable version. Approvals cannot be "carried over" past a change.
- − Snapshot storage cost (JSON per employee per version). Acceptable at this scale.
- − Recalculation friction for late changes. Intended.
