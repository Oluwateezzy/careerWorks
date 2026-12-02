# ADR-0008: HRIS data first. Spreadsheet uploads only through validated staging.

- Status: Accepted · Date: 2026-11-16

## Context
"Use existing HRIS data wherever possible; avoid asking staff to re-enter information." The sample monthly workbook is a starting point and can change. Loan schedules arrive as spreadsheets from Mrs. Lewis.

## Decision
- Inputs are generated from HRIS by default. Uploads exist only for data that isn't in HRIS (initially: loan schedules, historical loan collections, opening balances, and any manual payable-hours corrections).
- Every upload creates an `ImportBatch` (file stored, SHA-256, uploader, mapping version) and `ImportRow`s with per-row validation errors. Nothing touches live tables until a reviewer (a different user) **promotes** the batch.
- The column mappings are versioned Python classes (`imports/mappings/*.py`) with a downloadable template. Changing the workbook layout means adding a new mapping version and keeping the old one, so historical batches stay re-validatable.
- Validation covers employee ID exists and is active in the period, the period is open, amounts are positive Decimals, currency codes are valid, there are no duplicates within the batch or against existing data, and the loan reference is unique.

## Consequences
- + Bad data is caught before it affects pay. Uploads are auditable.
- − Mapping maintenance. The development team owns it (briefing section 4).
