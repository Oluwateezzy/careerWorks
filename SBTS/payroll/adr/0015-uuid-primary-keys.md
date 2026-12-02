# ADR-0015: UUID primary keys for SBTS payroll records

- Status: Accepted · Date: 2026-11-16

## Context
Payroll ids appeared in URLs, file paths, exports and (now) an API. Sequential integers leak volumes (how many payslips, runs, loans) and invite enumeration; IDOR protection then rests entirely on permission checks.

## Decision
- Every `sbts_payroll` model uses `id = UUIDField(primary_key=True, default=uuid4)`. Horilla core tables keep integer ids (employee, user, company).
- The migrations were rewritten (`0002_schema_uuid`) before any production data existed; dev/QA data is reloaded with the seed.
- URLs use `<uuid:…>`. Ids arriving in forms or query strings are parsed with `parse_uuid` (anything else → 404, never a 500).
- JSON fields use `DjangoJSONEncoder`; hashes use `json.dumps(default=str)`.
- "Is this object new?" uses `obj._state.adding`, never `obj.pk` (a UUID exists before the first save).

## Consequences
- + Ids are unguessable and reveal nothing; safe to expose in the API.
- − 16-byte keys and random index inserts; negligible at this scale (≈ 50k results a year).
- − Ordering by id no longer means creation order; lists order by a timestamp or name with the id as tie-breaker (ADR-0021).
