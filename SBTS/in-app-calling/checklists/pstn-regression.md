# Phone-desk regression checklist

**Used by:** the Phase 2 exit, and again before every release that touches `apps/api/src/call-center/` or `apps/api/src/calls/`.
**Where:** staging, with the Asterisk gateway and a carrier test line. Under local-first development this run is deferred to the production readiness gate (plan, "Local-first development").
**Why:** Phase 2 changed shared code behind the phone desk. This checks the desk still works end to end, with real softphones.

## What Phase 2 changed under the phone desk

| Change | Commit | Where to look if a check fails |
|---|---|---|
| Agent call state moved from an in-memory map to the Redis agent line. `POST /call-center/agents/me/call-state` writes the line (`ringing`/`in-call` mark the agent phone-busy, `idle` frees them). Busy lapses after 2 minutes without the 60 s refresh | `eb04ba3d` | `call-agents.service.ts`, `calls/line/` |
| Caller lookup ignores web calls | `46d24b43` | `call-center.service.ts` `lookupCaller` |
| History backfill counts phone rows only | `46d24b43` | `call-center.service.ts` `getCallHistory` |
| Recording upload, playback and transcription refuse web-call rows (409) | `ae389afc` | `call-center.service.ts` `refuseWebCall` |
| Oversized recording uploads get the size message instead of a 500 | `6afec68f` | `recording-file.ts` |
| P7-T6: one line per agent. While a web call rings or is live in the browser, the softphone answers a phone ring with SIP 486; the softphone reports busy/free to the calls server (`agent:pstn`) | `09c1cb70` | `lib/calls/lineArbiter.ts`, `lib/sip/softphone.ts` |
| D-21: the floating Calls button for every user and direct-call recording; the agent desk moved to a floating button | `d4355eb7`, `86464a84`, `d7d7f6b1` | `app/components/calls/` |

## Before you start

- Two agent accounts (A and B) with the call-centre role, each signed in on its own PC with the softphone registered. One supervisor account.
- A mobile phone to call the desk number, and a number the desk can call out to.
- `CALLS_ENABLED=false` on staging (the default) for checks 1–17: Phase 2 must not change anything users see. Checks 18–24 need `CALLS_ENABLED=true`, `NEXT_PUBLIC_CALLS_DESK=true` and `NEXT_PUBLIC_CALLS_IN_APP=true`, a third signed-in user (C, not call centre), and a phone on 4G signed in as C for check 24.
- Record the build and commit: ______

## Checks

Tick each one. If one fails, stop, record what you saw, and check the table above.

| # | Do | Expect | Pass |
|---|---|---|---|
| 1 | Supervisor opens the call-centre roster | A and B show **Available** | ☐ |
| 2 | Call the desk number from the mobile | Both A and B ring (ring-all). Roster shows A and B **On Call** within one refresh | ☐ |
| 3 | A answers | Audio both ways. B stops ringing. Roster: A **On Call**, B back to **Available** | ☐ |
| 4 | Stay on the call for 3 minutes | A stays **On Call** throughout (the 60 s refresh keeps the line busy past the 2-minute lapse) | ☐ |
| 5 | Restart the API during the call (`docker compose restart api`) | The call carries on (media is Asterisk's). After the API is back, A still shows **On Call** without A doing anything. Before Phase 2 this showed Available | ☐ |
| 6 | Hang up from the mobile | Within one refresh A shows **Available**. A history row appears: inbound, answered, with duration and operator A | ☐ |
| 7 | A opens the caller panel for the mobile number | The previous call is listed in recent calls; known-caller details are as before | ☐ |
| 8 | The browser recording of the call uploads at hang-up | The history row shows a recording. Playback works in the history drawer | ☐ |
| 9 | Press Transcribe on that row | Transcription runs as before (pending, then ready, or the same error as before if no key is configured) | ☐ |
| 10 | A dials out to the test number | It rings, connects, and A shows **On Call**. Hang up: an outbound history row with A as operator | ☐ |
| 11 | Call the desk again; A answers, then blind-transfers to B | B rings, answers, and the caller hears B. A's transfer list showed B as transferable while B was idle, and does not show A | ☐ |
| 12 | During that call, open A's transfer list from another call screen | B is listed but not transferable while B is on the call | ☐ |
| 13 | Call the desk and let it ring out without answering | A missed-call history row. Both agents back to **Available** | ☐ |
| 14 | On a call, close A's browser tab without hanging up, and wait 2 minutes | A no longer shows **On Call** after at most 2 minutes, and is shown by presence (as before) | ☐ |
| 15 | Stop Redis for 30 s (`docker compose stop redis`, then `start`) while A is idle | The roster still loads, showing presence only. Call-state reports don't show errors to agents. After Redis is back, the next call shows **On Call** again | ☐ |
| 16 | Upload a recording over 32 MB through the history drawer (any test file) | The message says the recording is larger than 32 MB. No 500 error | ☐ |
| 17 | History screen: filter by date, status, operator; search by number | Same results as before. The row count matches the phone logs | ☐ |
| 18 | Web calls on. A and B go Ready on the web desk. Call the desk number from the mobile | Both softphones ring as in check 2; A answers; audio both ways. The web desk shows A busy on the phone; A gets no web call during it | ☐ |
| 19 | While A is on that phone call, C calls the command centre from the Calls button | The web call rings B, never A | ☐ |
| 20 | A ends the phone call while C's call is still waiting (B Not ready) | C's call rings A at once | ☐ |
| 21 | A is on a web call with C. Call the desk number from the mobile | A's softphone answers with 486 (A does not ring); B rings and answers (the Asterisk hand-off) | ☐ |
| 22 | C calls A directly from the Calls button while A is idle on the phone desk | A's browser rings; after it ends, a phone call to the desk rings A again | ☐ |
| 23 | A direct call between B and C, answered by C | The call ends with a `complete` recording. A's phone desk recordings (check 8) are unaffected | ☐ |
| 24 | C on a phone on 4G calls A directly, then the command centre | Both connect through TURN with audio both ways | ☐ |

## Result

| Run by | Date | Build | Result | Notes |
|---|---|---|---|---|
| | | | | |
