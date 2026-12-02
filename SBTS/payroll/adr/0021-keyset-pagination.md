# ADR-0021: Keyset (cursor) pagination

- Status: Accepted · Date: 2026-11-16

## Decision
- Long lists (run results, jobs, API lists) page with `sbts_payroll.pagination.paginate(qs, ordering, cursor)`. The ordering must be unique and end with the primary key (e.g. `("name", "id")`, `("-created_at", "-id")`).
- The cursor holds the last row's ordering values, signed (tampering → first page) and bound to its ordering. Previous/next both work.
- Filters run in SQL before paging; nothing loads whole result sets into Python.

## Consequences
- + Every page costs the same; rows inserted or removed between page loads never cause duplicates or gaps.
- − No "jump to page 17"; search and filters replace it.
