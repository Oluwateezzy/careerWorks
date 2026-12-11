# Baseline — agents who will take web calls

**Plan task:** P0-T6
**Status:** Not collected.

**How:** run `tools/agents-baseline.sql` read-only against production. Each agent also opens the relay test page from their usual desk, choosing "Office network (agents)" or "Home broadband".

**Privacy:** this file is in git. Identify agents by SIP extension or initials only. No names, emails or IP addresses. The SQL output stays on the machine it was run on.

## Pass bar

- Every agent browser is Chromium-based or Firefox, released in the last 12 months, or the gap has an action.
- Every agent network allows UDP 3478, TCP 3478 or TCP 5349 out. If any network allows **only 443** out, D-05 stage 2 becomes required before Phase 7, and that is recorded below.

## Agents

| Agent (extension or initials) | Works from | Browser and version (from query 2) | Headset | Relay test: UDP / TCP / TLS / two-way | Action needed |
|---|---|---|---|---|---|
| | | | | | |

## Query 3: who holds the 40 phone-desk softphone slots

| Role | Slots held |
|---|---|
| | |

If roles other than call-centre staff hold slots, that confirms analysis §3 item 3 (any signed-in user can take a slot). Pass the result to whoever owns that ticket.

## Result

| Question | Answer |
|---|---|
| Agents who will take web calls | |
| Any agent network that allows only 443 out? | |
| Stage 2 needed before Phase 7? | |
| Browser gaps and actions | |
