# Baseline — reporting-line data (P5B-T3)

**Plan task:** P5B-T3. For the owner, who decides how assignments are cleaned up (Phase 5B exit).
**Status:** Run against the local database on 8 December 2026. Not yet run against production (local-first).

How to run: `cd apps/api && npm run calls:line-report`. It sets the session read-only, runs SELECT statements only, and prints counts as JSON, never names. Code: `apps/api/src/calls/line/line-report.ts`. A test checks its counts against a hand-counted fixture.

## Local database, 8 December 2026

| What | Count | Meaning |
|---|---|---|
| LGA/Ward Coordinators | 0 | Nobody holds the role, so no ward or LGA post is filled |
| State leads (State Chairman, National/State Director) | 9 | 0 placed. 8 hold a label instead of a unit id (a state name or zone code), 1 has no unit |
| Roster rows (`field_agents`) | 4,215 | 4,213 have no login (`user_id` empty), so they cannot call |
| Roster logins | 2 | Both placed at a polling unit or ward |
| Wards, LGAs, states with a placed agent | 1, 1, 1 | None of the three has its post held |
| Placed agents with nobody above them | 2 | Every post above them is empty, all the way to the state |

## What it means

- On this data, nobody can make a direct call between users. Everyone signed in can still call the command centre.
- For the line to work, someone must:
  - assign each LGA/Ward Coordinator to the unit id of their ward or LGA;
  - assign each State Chairman and National/State Director to the unit id of their state (not a label);
  - link roster agents to their logins.
- The browser tests for direct calls (P5B-T5, P5B-T6) therefore use their own fixture users, not this data.
- Production will differ. Run the report there once the production gate allows it; it is read-only.
