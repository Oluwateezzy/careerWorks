# In-app calling plan

Planning documents for web calls inside the signed-in Sentinel360 app: 1:1, audio only, browser to browser, end-to-end encrypted, with every server in the Abuja data centre. Users call the command centre's call desk, and they can also call each other. The design comes from `docsplan/In-app calling architecture.docx` (7 December 2026), changed since by decisions D-20 and D-21. These files approve the design and the order of work. They change no code by themselves.

**Scope changed on 8 December 2026 (D-21).** The first design had anonymous members of the public calling from a `/call` page. That is retired: web calls are now for **signed-in internal users only**. Caller tokens, proof of work, per-IP limits and the public caller page (Phase 6) are gone. Older sections that mention "the caller page" or "anonymous callers" are superseded where D-21 says so.

| Read order | Document | Version | What it settles |
|---|---|---|---|
| 0 | [00-codebase-analysis.md](./00-codebase-analysis.md) | — | What the repository already has, what can be reused, and the defects found |
| 1 | [01-decisions.md](./01-decisions.md) | 1.3.1 | The 21 decisions the design follows (D-01 to D-21), the open questions, and what is out of scope |
| 2 | [02-architecture.md](./02-architecture.md) | — | Components, call flows, state machines, interfaces, security, media, sizing, data model, monitoring |
| 3 | [03-implementation-plan.md](./03-implementation-plan.md) | 1.4.0 | Thirteen phases plus 5A and 5B, each with tasks, a check for each task, and an exit check; the local-first rules and the production readiness gate |

## The short version

- **Who calls whom (D-20, D-21).** Two kinds of call, over the internet, not the phone network:
  - **Into the command centre:** any signed-in user presses Call and a free Call Centre staff member answers, through a queue. Only `Call Centre & Helpline Staff` answer, and they see one switch: Available / Unavailable (D-08, revised 9 December).
  - **Between users:** everyone can call everyone, except Party Member / Supporter and Support Group Leader accounts, who can still call the command centre. A floating Calls button on every page gives search, the reporting line pinned first, favourites, recent calls and presence.
  - Calls out from the command centre to a user's app are not wanted now. The phone desk keeps dialling over the SIP trunk.
- **A second media path.** The command centre already handles **phone** calls: a JsSIP softphone, Asterisk, a carrier SIP trunk. Web calls do not go through Asterisk (D-02).
- **Every web call is recorded** by the answering side (the desk agent, or the callee in a direct call) and transcribed by a service inside the data centre, so no audio leaves Abuja (D-10, D-19, D-21).
- **Media.** Browser → coturn → browser, encrypted with DTLS-SRTP. coturn relays packets it cannot read. All calls are forced through the relay (D-04), so neither side learns the other's IP address.
- **Calls run as their own service (D-20).** Signalling (Socket.IO namespace `/calls`), queue, router, timers and presence run in a separate deployable program (`calls-main.ts`) from the same codebase, sharing Postgres and Redis with the API. It is sized for up to **10,000 calls at once**, because about 300,000 field agents and other users may call.
- **One agent line** in Redis covers phone and web calls, so an agent is never offered both at once. This also replaces the old in-memory `callStates` map.
- **Main risk is still the network.** The last TURN attempt (commit `24767e1d`) failed because browsers were given a LAN address. Phase 0 proves a public relay works from MTN, Airtel, Glo and 9mobile, and Phase 1 tests relay-to-relay hairpin through the DC firewall. At 10,000 calls, relayed audio is about 1.25 Gbit/s each way, so several coturn hosts are needed.
- **Done** means the source document's test, made measurable: 20 concurrent 5-minute calls, ring delay ≤ 1 s, connect time ≤ 3 s, no drops, estimated MOS ≥ 4.0 throughout, three runs in a row (D-15).

## Where the work stands (9 December 2026)

Development is **local-first**: nothing goes to production, staging or the DC until the team decides. A phase that passes its checks on a developer machine is at "local exit"; its deferred checks wait for the production readiness gate in the plan. Code is on branch `feat/webrtc-calls-p2-state`.

| Phase | State |
|---|---|
| P0 Approve, prove the network | Tools and drafts ready; P0-T7 passed. Decisions review, DC request and network proof need people or the DC ([checklists/phase-0.md](./checklists/phase-0.md)) |
| P1 coturn in production | Not started (local coturn runs from `tools/local-stack.sh`) |
| P2 Data model + agent line | Local exit |
| P3 Signalling | Local exit |
| P4 Queue, router, timers | Local exit |
| P5 Browser call engine | Local exit, Chrome only |
| P5A Calls as their own service | Local exit; local load run of 2,000 calls on 4 instances ([baseline/calls-load.md](./baseline/calls-load.md)) |
| P5B Signed-in callers, reporting line | Built and tested locally; not exited (owner and DPO decisions open; partly superseded by D-21) |
| P6 Public caller page | **Retired** by D-21 |
| P7 Agent desk, Calls panel, direct-call recording | Built and tested locally; exit needs staging and an internal trial |
| P8 Quality + monitoring | Started: MOS, metrics, live quality panel done; calibration and cost report need staging |
| P9 Transcription in the DC | Built locally; accuracy scoring and the host need people and hardware |
| P10 Records, retention, NDPA | Built locally; waits for DPO sign-off on the notice and DPIA |
| P11 Weak networks, pilot | Tools only |
| P12 20-call acceptance | Started: test accounts and harness built; local dry runs in `acceptance/` (not valid D-15 measurements on one laptop) |

## Pre-existing issues found

These came up during the analysis. Items 1–3 are outside this programme and should get their own ticket (analysis §3, items 1–3):

1. The carrier SIP password and the shared agent SIP password are committed in `apps/telephony-gateway/config/pjsip.conf`.
2. `GET /api/call-center/softphone-config` returns that shared password.
3. `CallCenterController` has no role guard. Any signed-in user, a polling agent included, can fetch it and permanently take one of the 40 SIP slots.
4. Phone-desk transcription sends call recordings to OpenAI in the United States (analysis §3 item 12). This one **is** handled by the programme: P9-T6 moves it to the in-DC service once the owner agrees, and the DPO brief flags it until then.
5. The migrations cannot build a database from empty: migration 055 needs `users.allowed_modules`, which no migration creates (analysis §3 item 13).
6. `npm run lint` in `apps/api` fails on `main` (no ESLint installed or configured, and CI does not run it). Tasks are checked with `tsc --noEmit` and `npm run build` until lint is set up.

## Before production

Beyond the deferred checks in the plan, these are open (plan, production readiness gate):

- The decisions accepted (P0-T1) and the DC request sent about four weeks before deploying (P0-T4).
- A staff notice that calls are recorded, and DPO sign-off on recording person-to-person calls and on who may play them back (D-21).
- Recordings encrypted at rest (P7-T10), the longer recording checks (P7-T9), and the PSTN regression checklist on staging.
- The 10,000-call load run on real machines (P5A).

## Folders

| Folder | Holds | Phases |
|---|---|---|
| [baseline/](./baseline/) | Infrastructure record, network proof, agents, browser matrix, calls-service load results, reporting-line data | P0, P1, P5, P5A, P5B, P8, P11 |
| [compliance/](./compliance/) | DPO brief ([dpo-brief.md](./compliance/dpo-brief.md)), DPIA draft 0.2, privacy-notice draft | P0, P10 |
| [requests/](./requests/) | Outgoing requests, starting with the data-centre request: relay port forwards now, a second IP later ([dc-second-public-ip.md](./requests/dc-second-public-ip.md)) | P0 |
| [checklists/](./checklists/) | Phase 0 tracker, PSTN regression checklist | P0, P2, P7 |
| [tools/](./tools/) | Phase 0 and local-first tools: relay test page, temporary coturn, TURN credentials, infrastructure collector, agents SQL, local stack for a Mac without Docker ([tools/README.md](./tools/README.md)) | P0, local |
| [acceptance/](./acceptance/) | 20-call test reports; local dry runs so far | P12 |
