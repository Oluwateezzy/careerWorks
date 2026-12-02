# ADR-0009: Outputs are generated from a frozen version, stored with a checksum, and gated by reconciliation

- Status: Accepted · Date: 2026-11-16

## Decision
- Each generator `generate(version) -> OutputArtifact` refuses versions before `APPROVED` (payslip drafts may be previewed with a "DRAFT" watermark and are not stored).
- Artifacts are stored in protected media with SHA-256, type, generator version and the generating user. Regenerating produces a new artifact, and the hash should match for determinism.
- `services.reconcile` runs these invariants before approval and again before artifact generation:
  - R1 Σ result.net = Σ bank-file amounts + Σ non-bank net
  - R2 bank file count = bank payees, and every payee has a verified bank fingerprint matching the current details
  - R3 Σ PAYE lines = PAYE schedule total
  - R4 Σ pension EE + ER = pension schedule total
  - R5 Σ loan lines = loan schedule = ledger collections for the period
  - R6 journal debits = credits, and net-pay liability = R1
  - R7 Σ lines per employee = stored gross/deductions/net
- Bank batch reference format: `SBTS-{company_code}-{YYYYMM}-{run}-v{version}-{seq}`. It is unique in the DB.

## Consequences
- + "Register agrees with bank file" is a test and a gate, not a manual check.
