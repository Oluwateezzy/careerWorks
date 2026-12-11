# In-app calling — implementation plan

**Document ID:** CC-CALL-PLAN-IMPL-001
**Version:** 1.3.0
**Date:** 7 December 2026
**Follows:** [01-decisions.md](./01-decisions.md) and [02-architecture.md](./02-architecture.md)
**Current state:** [00-codebase-analysis.md](./00-codebase-analysis.md)

There are thirteen numbered phases, plus Phases 5A and 5B added by D-20. Each has an outcome, entry conditions, the decisions it implements, tasks with a check for each task, and a phase exit. A phase exits only when every task check and every exit condition passes. A later phase does not start in order to hide a failed check in an earlier one.

The boundaries for every phase apply to **web calls** (the phone desk is unchanged, except for the transcription switch in P9-T6):

- Web calls never go through Asterisk (D-02).
- They are recorded only in the agent's browser, and stored and transcribed only inside the Abuja data centre (D-10, D-19).
- They never use a third-party STUN, TURN, CAPTCHA, analytics or transcription service (D-05, D-14, D-19).

---

## Rules for every task

A task is done only when all of these hold, in addition to its own check:

1. New server code has Jest tests in `apps/api/src/calls/__tests__/`. New browser code has `tsx` tests under `apps/web/lib/calls/__tests__/`, run by a new `npm run test:calls` script in the same style as the existing `test:*` scripts, or a Playwright spec in `load_tests/webrtc_calls/`.
2. `npm run lint` and `npm run build` pass in `apps/api`, and the web type check (`tsc --noEmit`) passes.
3. No secret, password or private key is committed. Secrets come from env, and production start refuses weak or missing values (the pattern in `apps/api/src/main.ts`).
4. Logs contain no SDP, ICE candidate, IP address or caller name.
5. If the task changes a contract in architecture §5 or a setting in §13, the architecture file is updated in the same pull request.

---

## Sequence

```
P0 Approve, prove the network ─► P1 coturn + credentials ─┬─► P5 Browser call engine ─────────┐
                                                           │                                    │
                    P2 Data model + agent line ─► P3 Signalling ─► P4 Queue + router ──────────┤
                                                                                                ▼
                                                    P6 Caller page ◄──── needs P3, P4, P5 ───► P7 Agent desk
                                                                                                │
                                    P8 Quality + monitoring (starts with P5, finishes after P7) │
                                    P9 Transcription in the DC (service starts after P0, ends after P7)
                                    P10 Records + NDPA (DPO work starts in P0)                   │
                                                                                                ▼
                                                              P11 Weak networks + pilot ─► P12 20-call acceptance + go-live
```

P5A follows P5 and comes before P6 and P7, so the caller page and the agent desk talk to the service from the start. P5B follows P5A.

P2 can start as soon as P0 exits, in parallel with P1. P5 needs a working coturn (P1) but not the real signalling: it is built against a stub signaller first.

Rough size, for planning only (one engineer-day = one person, one day):

| Phase | Size | Elapsed time is also driven by |
|---|---|---|
| P0 | 4 days | DC response on the port forwards. The second IP does not block |
| P1 | 4 days | Firewall change window |
| P2 | 5 days | |
| P3 | 6 days | |
| P4 | 6 days | |
| P5 | 8 days | Device and browser matrix |
| P5A | 8 days | Load-test machines for the 10,000-call figures |
| P5B | 8 days | Cleaning up unit assignments (P5B-T3), DPO review of identified callers |
| P6 | 6 days | Translations |
| P7 | 9 days | Includes the recorder and upload path |
| P8 | 5 days | Listening panel for calibration |
| P9 | 7 days | A server for transcription. Native speakers to score accuracy |
| P10 | 4 days | DPO review |
| P11 | 5 days | Pilot length |
| P12 | 4 days | Booking 20 test agents and two mobile networks |
| **Total** | **≈ 89 days** | |

## Local-first development (from 7 December 2026)

Development starts on engineers' machines. **Nothing is deployed to production or staging, and nothing is asked of the DC, until the team decides.** Until then:

- **Phase 0 no longer blocks Phases 1 to 10 locally.** The tasks that need the DC or production (P0-T2, P0-T3, P0-T4, the production run of P0-T6, and P0-T8) move to the production readiness gate below. Work that touches neither continues: the decisions review (P0-T1) and the DPO's work on the drafts (P0-T5).
- **A task is "done locally"** when its checks pass on a developer machine. Checks that need production, staging, the DC, real mobile networks or Docker are marked **deferred** in the table below. A phase's exit is recorded as "local exit" until its deferred checks pass at the gate.
- **The boundaries still apply locally:** relay-only media, no third-party STUN, TURN, CAPTCHA, analytics or transcription, and no recording leaves the machine.

### Local environment

| Piece | Local setup | Difference from production |
|---|---|---|
| Postgres 16, Redis | The developer's local services (already used by `apps/api`) | None that matters to the code |
| coturn | Homebrew `coturn` on the developer machine, run from the same `turnserver.conf.template` (P1-T1), listening on 127.0.0.1:3478 | **Docker is not available on the dev machine**, so the image is not built locally. Both browsers relay through 127.0.0.1, so the local config allows peer `127.0.0.1` only. The other private ranges stay denied. The production start-up guard (P1-T6) refuses this setting |
| MinIO | Homebrew `minio` with a local bucket `sentinel360-call-recordings` | No encryption-at-rest key management |
| Speech-to-text | `stt-service` on CPU with a small faster-whisper model | Accuracy and speed are not representative. Host sizing waits for P0-T8 |
| Two parties to a call | Two browser profiles on one machine, or a second device on the office LAN pointed at the dev machine | No real mobile networks, NAT or packet loss. Use Chrome's network throttling and `tc`-style loss only as a rough check |

### What is local and what is deferred, by phase

| Phase | Done locally | Deferred to the production readiness gate |
|---|---|---|
| P1 | T1 (template, entrypoint and its refusal test; run under Homebrew coturn), T4 (denial of 10/8, 172.16/12, 192.168/16), T6 (credentials service, the fixed vector, allocation against local coturn, the private-address start-up guard) | T1 `docker build`, T2 published ports and outside scan, T3 certificate, T5 relay-to-relay across real networks, T7 CI image and Prometheus target, T8 rotation on staging |
| P2 | All tasks. T4 runs the migration up, down and up on a local database built from all migrations | T4 on a copy of the production schema. The PSTN regression on staging (the checklist is still written in this phase) |
| P3, P4 | All tasks | Load figures are local only |
| P5A | T1 to T8, with load figures from one machine | The 10,000-call load run, T9 (compose service, proxy rules, coturn hosts) |
| P5B | All tasks | Presence and direct calls on real devices and networks |
| P5 | Engine, stub signaller, call between two local browser profiles through local coturn | The device and browser matrix on real phones |
| P6 | Retired by D-21 (8 December 2026): the public caller page is removed | Nothing |
| P7 | All tasks, with recordings in local MinIO; the floating Calls panel and direct-call recording (D-21) | Real agent desks, the DC firewall, T6 against Asterisk, a direct call from a phone on 4G, the longer recording checks (T9), encryption at rest (T10) |
| P8 | Metrics, MOS, adaptation logic | The Prometheus scrape and alerts in production |
| P9 | Service, API wiring and tests on CPU | Host choice (P0-T8), accuracy scoring by native speakers on the real host, the phone-desk switch (T6) in production |
| P10 | Retention jobs, export and erasure, tested locally | DPO sign-off on the live configuration |
| P11, P12 | Nothing | The whole phase: both need real networks, real devices and production |

### Production readiness gate

Before anything goes to production:
1. Phase 0 is completed as written: the DC request, the network proof on test day, the infrastructure snapshot, the agent baseline and the transcription host.
2. Every deferred check in the table above passes.
3. The decisions are accepted (P0-T1), and the DPIA is signed or on track for P10-T6.
4. Open since D-21 (8 December 2026), each owned by the phase named:
   - Staging checks: the Asterisk hand-off on 486 (P7-T6), a call from a phone on 4G (P7, P11-T2), the PSTN regression checklist (P2, P7 exit).
   - Longer recording checks: a 5-minute call, a 60-second upload outage, a tab killed mid-call, the gap during a network reconnect (P7-T9), for desk calls and for direct calls recorded by the callee.
   - Favourites are kept in each browser, not on the server (P7-T14): decide whether to move them to the server.
   - Recordings are encrypted at rest only when server-side encryption is on for object storage (P7-T10): turn it on, or put the volume on an encrypted disk, and record it in `baseline/infra.md`.

Order: the DC request (P0-T4) has the longest wait, so send it about four weeks before the team wants to deploy.

---

## Phase 0 — Approve, prove the network, record the baseline

**Status.** Started 7 December 2026. Tools and drafts are ready: `tools/` (network test page, temporary coturn, credentials, infrastructure collector, agents SQL), `baseline/` templates, `compliance/` DPIA and privacy-notice drafts, and the DC request. P0-T7 passed (7 December). P0-T5 drafts pass their content checks and now wait for the DPO. The agents SQL is checked on the dev database. P0-T1 to P0-T4, T6 and T8 need people, the DC or production access. Progress is in `checklists/phase-0.md`.

**Outcome.** Accepted decisions, proof that a browser on Nigerian mobile networks can reach a relay in the Abuja DC, a written record of the live infrastructure, and the first drafts of the DPIA and privacy notice. No product code changes.

**Entry.** This plan and its decisions file are reviewed by the product owner, the call-centre lead, the DPO and whoever runs the DC network.

**Implements.** D-04, D-05, D-14, D-18.

### Tasks

| ID | Task | Task validation |
|---|---|---|
| P0-T1 | Review D-01 to D-19 with the owners above. Record acceptance, or changes as a new version, in `01-decisions.md` | The revision table has an entry naming who accepted and the date. Every open question in decisions §3 still has a working assumption |
| P0-T2 | Record the live infrastructure in `docsplan/in-app-calling/baseline/infra.md`: the nginx config running on the server (compare with `commandcenter.com.ng.conf`, especially `/ws` vs `/ws/sip`), the DNAT rules, the public IPs the DC owns for this host, whether the firewall does hairpin NAT, the host's CPU, RAM and NIC, and which containers run there | The file says which public IP maps to `10.60.10.111` and settles the `41.222.211.188` vs `102.164.35.206` drift (analysis §3 item 11). It includes a diff between the repository nginx config and the live one. It says yes or no for hairpin, with how it was tested |
| P0-T3 | Network proof with a temporary coturn started by hand on the DC host (not in Compose), a throwaway secret, UDP/TCP 3478 and a 64-port relay range published through DNAT. Use a self-hosted copy of a trickle-ICE test page with `iceTransportPolicy: relay`. Test from a phone on MTN, Airtel, Glo and 9mobile, from the office network, and from one home broadband line. Remove the temporary coturn and its firewall rules afterwards | `baseline/network-proof.md` has one row per network with the relay candidate's protocol (`udp`/`tcp`) and the time to the first relay candidate. At least the four mobile networks and the office return a relay candidate. The firewall rules are gone afterwards, confirmed by a port scan from outside |
| P0-T4 | Send the DC request in `requests/dc-second-public-ip.md`. It has two priorities: **required now**, the stage 1 port forwards on the current IP (D-05), and **wanted, not blocking**, a second public IP for 443 (stage 2) | The DC has confirmed the stage 1 forwards, with a date. The answer on the second IP, including "no" or "not yet", is recorded in `baseline/infra.md`. Phase 1 does not wait for it |
| P0-T5 | DPO drafts the DPIA and the caller privacy notice from D-14, in `docsplan/in-app-calling/compliance/` | Both drafts exist. The DPIA lists every data item in D-14 with purpose, retention and access. The notice is short enough to read on a phone screen without scrolling more than twice |
| P0-T6 | Agent baseline: list the users who will take web calls, their browsers and versions, headsets, and whether any work from outside the office. Test whether each agent network allows outbound UDP 3478, TCP 3478 and TCP 5349, or only 443 | `baseline/agents.md` has the list and the port result for each agent network. Every agent browser is a Chromium browser or Firefox released in the last 12 months, or the gap is noted with an action. If any agent network allows only 443 out, stage 2 of D-05 becomes required before Phase 7, and this is recorded |
| P0-T7 | Caller browser support matrix: Android Chrome, Samsung Internet, Opera (full), Firefox Android, iOS Safari 15+, desktop Chrome, Edge, Firefox and Safari. Opera Mini and UC Browser lite have no WebRTC and get a "please open in Chrome" page | `baseline/browsers.md` lists each browser as supported, unsupported or untested, with the minimum version. Opera Mini is listed as unsupported with the message text |
| P0-T8 | Decide where `stt-service` runs (D-19): the second server (Postgres and monitoring) or a new one. Record its CPU, RAM and whether a GPU is available. It must not be the server that runs the API and coturn | `baseline/infra.md` names the host and its spare capacity during a normal day, from Prometheus or `top` over 24 h |

### Phase exit

- P0-T1 to P0-T8 pass.
- Decisions are accepted, at version 1.1.0 or a later version.
- A relay candidate was obtained from all four Nigerian mobile networks, against a public address in the DC.
- Hairpin is answered yes or no. If no, P1-T5 knows which fix to apply.
- The DC has confirmed a date for the stage 1 port forwards. The second IP may still be open.
- No file under `apps/` changed.

---

## Phase 1 — coturn in production and TURN credentials from the API

**Status.** Not started.

**Outcome.** A hardened coturn running from Compose on a public address, a valid TLS certificate, credentials issued by the API, relay-to-relay audio proven, and coturn metrics in Prometheus.

**Entry.** Phase 0 has exited. Under local-first development, the local tasks start now (see that section).

**Implements.** D-04, D-05, architecture §7.4, §14.

### Tasks

| ID | Task | Task validation |
|---|---|---|
| P1-T1 | Add `apps/turn/` with a Dockerfile based on a pinned `coturn/coturn` release, `turnserver.conf.template` from architecture §14, and an entrypoint that renders it from env and refuses to start without `TURN_STATIC_AUTH_SECRET` (≥ 32 bytes) | `docker build` succeeds. The container exits non-zero without the secret. With it, `turnutils_uclient -u <user> -w <hmac>` allocates. With a wrong password it gets 401 |
| P1-T2 | Add service `turn` to `docker-compose.yml`. Publish exactly UDP/TCP 3478, TCP 5349 (TLS) and UDP 49152–49407 on the current IP (D-05 stage 1). Apply the matching DNAT rules. The relay range in the config and the published range are the same numbers (unlike the Asterisk mismatch in analysis §3 item 8) | `docker compose config` shows the exact ranges. A port scan from outside sees 3478 and 5349 open, and the UDP range answering only for allocations. A test asserts that `min-port`/`max-port` in the template equal the Compose range |
| P1-T3 | TLS certificate for `turn.commandcenter.com.ng` through the existing certbot, with a deploy hook that reloads coturn | `openssl s_client -connect turn.commandcenter.com.ng:5349` shows a valid chain. `certbot renew --dry-run` runs the hook, and the coturn log shows the reload |
| P1-T4 | Private-range denial (D-05) | `turnutils_uclient` with peer `10.60.10.111` (or any 10/8, 172.16/12, 192.168/16 or 127/8 address) gets 403 Forbidden IP. A public peer is allowed |
| P1-T5 | Relay-to-relay test. Two browsers on two different external networks, both `iceTransportPolicy: relay`, through production coturn with a test page. If audio does not pass, apply the fix from architecture §9 in its order of preference and test again | Audio passes in both directions for 5 minutes. `baseline/infra.md` records which configuration made it work. If a config line changed, architecture §14 is updated |
| P1-T6 | `TurnCredentialsService` in `apps/api/src/calls/`. Username `<expiry>:<callId>`, password `base64(HMAC-SHA1(secret, username))`, TTL from `TURN_CREDENTIAL_TTL_SECONDS`, URLs from `TURN_URLS`. At start, resolve every TURN host and refuse to start in production if any resolves to a private address | A unit test checks a fixed vector against coturn's algorithm. An integration script gets a credential from the service and allocates on coturn. Start fails in production when `TURN_URLS` names a host that resolves to `10.x` (the bug behind commit `24767e1d`) |
| P1-T7 | CI and monitoring: add `turn` to the build matrix in `.github/workflows/build-and-push.yml`. Add scrape job `turn` to `deploy/prometheus/prometheus.yml` | A change under `apps/turn/` builds and pushes an image. The Prometheus target `turn` is `up` |
| P1-T8 | Runbook section in `deploy/PRODUCTION_RUNBOOK.md`: start, stop, logs, allocations, and rotating `TURN_STATIC_AUTH_SECRET` with no failed calls (rotate in coturn and the API together, during a quiet period of at least `TURN_CREDENTIAL_TTL_SECONDS`) | The rotation is done once on staging by someone who did not write it, from the runbook alone. Old credentials fail after rotation |

### Phase exit

- A browser on each of the four mobile networks gets a relay candidate from production coturn, using a credential issued by the API.
- Relay-to-relay audio works (P1-T5).
- Private peers are denied (P1-T4).
- coturn is scraped by Prometheus.
- No browser has been given a TURN URL that resolves to a private address. This is enforced in code (P1-T6).

---

## Phase 2 — Data model, state machine and the shared agent line

**Status.** Started locally 7 December 2026 on branch `feat/webrtc-calls-p2-state`. P2-T2 done locally: 131 tests, 100% branch coverage of `call-state.ts`. P2-T3 done locally: `CallStateService` with the version-checked Lua write, 13 tests against a real Redis, including 50 concurrent answers (1 succeeds, 49 `stale`). P2-T1 done locally: `AgentLineService` replaces the in-memory `callStates` map, the call-state endpoint is an adapter onto the line, and the roster reads the line (falling back to presence if Redis is down). 143 rule tests (100% coverage), 15 Redis tests, and 16 roster tests pinning the old behaviour; there were no roster tests before. Full API suite: the same 15 suites fail as on `main` (login and environment failures in e2e suites, unrelated). Two upload suites started failing because of test order; the cause was a real bug (a regex stack overflow on uploads over the size limit gave a 500), fixed in `recording-file.ts` and `scan-file.ts`. Committed as `6afec68f` (upload fix) and `eb04ba3d` (T1–T3). P2-T4 done locally: migration `1700000000056-WebrtcCalls.ts`. Run, revert, run and a second run (no-op) passed on a copy of the local dev database at migration 055, with its 36 phone-desk history rows all reading `pstn`. Constraints, cascades and the history unlink were checked by hand and are repeated in CI by `webrtc-calls.migration.spec.ts` (6 tests, inside a rolled-back transaction). The run on a copy of the production schema is deferred to the readiness gate. Note: the migrations cannot build a database from empty (055 needs `users.allowed_modules`, which no migration creates), so "a local database built from all migrations" is not possible; see analysis §3 item 13. Committed as `fc7b9e69`. P2-T5 done locally: entities for the three tables, `call_history.channel` and `webrtc_call_id` on the entity, and `CallRecordsService` (events and samples buffered in Redis, written with the record and the projection in one transaction when the call ends). 35 tests: the history status for every end reason, connected or not; the record's timings, quality summary and retention date; idempotent finalise; the projection appearing in `getCallHistory`; and caller lookup never matching a web call. Two changes to the phone desk: caller lookup filters to `channel = 'pstn'`, and the history backfill check counts phone-desk rows only. Committed as `46d24b43`. P2-T6 done locally: one guard in `CallCenterService` returns 409 for a `channel = 'webrtc'` row in `attachBrowserRecording` (both upload endpoints), `readRecording`, `transcribeRecording`, and the gateway webhook `attachRecording`. It runs after the access check and before any file check. There were no tests for these paths before; 8 new tests cover the 409s and confirm phone-desk rows still accept, play back and transcribe recordings (in-memory storage). Committed as `ae389afc`. P2-T7 done locally: `calls.config.ts` reads every §13 setting; `CallsModule` (skeleton, in `app.module`) provides it as `CALLS_CONFIG`; `main.ts` runs the same check before Nest starts. 26 settings tests, and a start-up test that launches `main.ts` in production with `CALLS_ENABLED=true` and no `CALLER_TOKEN_SECRET`: it exits with `[CALLS CONFIG] Web calls cannot start` before connecting to anything. With calls off the API booted locally as before (`/health` 200). `.env.example` has the settings, off.

**Local exit, 7 December 2026.** P2-T1 to P2-T7 pass locally. Full API suite: no new failures (the same 15 suites fail as on `main`). The `callStates` grep test passes. The PSTN regression checklist is written (`checklists/pstn-regression.md`); running it on staging is deferred to the production readiness gate. Note on rule 2: `npm run lint` in `apps/api` already fails on `main` (no ESLint installed or configured, and CI does not run it), so tasks are checked with `tsc --noEmit` and `npm run build` until lint is set up.

**Outcome.** Tables, entities and the pure state machine exist and are tested. The agent line lives in Redis and is used by the existing PSTN desk, which fixes the in-memory `callStates` map. Users see no change, except that "On Call" survives an API restart.

**Entry.** Phase 0 has exited. It can run in parallel with Phase 1. Under local-first development it starts now (see that section).

**Implements.** D-06, D-08, D-14, architecture §4, §10.

### Tasks

| ID | Task | Task validation |
|---|---|---|
| P2-T1 | `AgentLineService` with the Redis layout in architecture §4.2. Replace `CallAgentsService.callStates` and `setCallState`. Keep `POST /call-center/agents/me/call-state` as an adapter (`ringing`/`in-call` → `pstn_busy`, `idle` → previous state). `buildRoster` reads the line | Unit tests for every line transition. An integration test with two `AgentLineService` instances on one Redis shows the same state. After an API restart an agent marked busy is still busy. The existing roster tests still pass, and `operatorStatus` gives the same results for the old three states |
| P2-T2 | Pure state machine `apps/api/src/calls/state/call-state.ts`: a table of `(state, event) → (state, effects)` following architecture §4.1 | Table-driven tests cover every row in §4.1, and every pair not in the table is rejected. Branch coverage of the file is 100% |
| P2-T3 | `CallStateService`: the Redis hash per call and a Lua script that applies a transition only if `version` matches, then increments it | A concurrency test fires 50 `call:answer` transitions at one ringing call: exactly one succeeds and 49 return `stale`. A transition with an old version is rejected |
| P2-T4 | Migration `1700000000056-WebrtcCalls.ts`: `webrtc_calls`, `webrtc_call_events`, `webrtc_call_quality` (architecture §10) and `call_history.channel`, `call_history.webrtc_call_id` | `migration:run` then `migration:revert` then `migration:run` succeeds on a copy of the production schema. Existing `call_history` rows read `channel = 'pstn'`. A second `migration:run` is a no-op |
| P2-T5 | Entities and `CallRecordsService`: buffered writes of events, the final record, and the `call_history` projection with the status mapping in architecture §10.4. Caller lookup by number skips `channel = 'webrtc'` | A test per end reason checks the `call_history.status` it produces. A web-call projection appears in `GET /call-center/history`. `GET /call-center/caller-lookup` with `web:xxxx` returns nothing |
| P2-T6 | Keep phone-desk and web-call recordings apart: `POST /call-center/history/:id/recording`, `/recording/base64`, `GET /call-center/history/:id/recording` and `/transcribe` return 409 for `channel = 'webrtc'`. Web-call recordings arrive only through the endpoints in P7-T10, and are played only through `GET /api/calls/:id/recording` | API tests for the four endpoints. Phone-desk rows still accept and play recordings, checked by the existing recording tests |
| P2-T7 | `CallsModule` skeleton in `app.module.ts`, settings from architecture §13 validated at start. In production with `CALLS_ENABLED=true`, refuse to start without `CALLER_TOKEN_SECRET` (≥ 32 bytes), `TURN_STATIC_AUTH_SECRET`, `TURN_URLS` and `CALLS_IP_HMAC_KEYS` | A start-up test with `NODE_ENV=production`, `CALLS_ENABLED=true` and a missing secret exits with a clear message. With `CALLS_ENABLED=false`, start is unchanged |

### Phase exit

- P2-T1 to P2-T7 pass, and the full API test suite passes.
- The PSTN desk regression checklist passes on staging: inbound ring, answer, outbound call, transfer, history row, recording, agent roster status. Checklist in `docsplan/in-app-calling/checklists/pstn-regression.md`, written in this phase.
- The in-memory `callStates` map is gone (a grep test).

---

## Phase 3 — Caller sessions and the signalling gateway

**Status.** At local exit, 7 December 2026, on branch `feat/webrtc-calls-p2-state`. Deferred to the production readiness gate: the Android phone PoW timing (P3-T1) and running the exit on staging behind nginx. What was done:

- **P3-T1.** `calls/session/pow.service.ts`, with 14 tests. At the default difficulty a solve takes about 50,000 hashes, about 170 ms in Node. In a browser Web Worker on the dev Mac, `crypto.subtle` took about 1.4 s for 50,000 hashes and a synchronous JS SHA-256 took about 0.4 s. The caller page's worker (P6) uses synchronous SHA-256. The phone timing is deferred: if a mid-range Android phone takes over 2 s, lower `CALLS_POW_DIFFICULTY`.
- **P3-T3.** `calls/session/caller-token.service.ts`. `JwtStrategy.validate` and the `/realtime` handshake refuse the `webrtc-caller` audience whatever key signed the token. Tested with unit tests, and on a running API: a caller token on `GET /api/call-center/history` returns 401.
- **P3-T2.** `calls/session/caller-session.controller.ts`, with 11 tests against real Redis. A guard checks enabled and the IP limit before body validation, so malformed requests count against the limit too. Challenges have their own limit of 3 × `CALLS_RATE_PER_MINUTE` per minute. A failed PoW returns 400 `pow_failed` (architecture §8 updated). `CALLS_PRIVACY_NOTICE_VERSION` is a new setting (§13). The pre-call TURN credential comes from a minimal `calls/turn/turn-credentials.service.ts`, which P1-T6 completes. On the local stack, a session's pre-call credential got an allocation from coturn and relayed data.
- P3-T1 to P3-T3 committed as `89577a0f`.
- **P3-T4.** `calls/gateway/calls.gateway.ts` and `calls/protocol.ts`, with 9 tests using real socket.io clients. The handshake middleware decides who the socket is and refuses others with `connect_error`: `unauthorized` (no token, bad token, locked user, service account, a caller-audience token signed with `JWT_SECRET`), `forbidden` (a staff role without web-call access, including PU agents) or `disabled`. Staff go through `JwtStrategy.validate` (now exported by `AuthModule`), so the role comes from the database and revoked sessions are refused. D-08 grants use `users.allowed_modules`: `web-calls` lets a user take web calls without the call-centre role, and `web-calls-board` gives board access beyond Super Admin and User Administrator. The phone-desk module `/call-center` does not grant web calls. Setting these from the admin screen is part of P4-T6/P7-T1. A packet middleware runs before any handler: an unknown event gets `bad_payload`, and an event the socket may not send gets `invalid_state`. Until P3-T5 and P3-T6 add handlers, permitted events also get `invalid_state`. Checked on a running API with the Redis adapter: caller and agent connect, a PU agent is refused, and a caller token on `/realtime` is disconnected. Still open for P3-T5: caller tokens last 20 minutes, so how a long call keeps its socket after expiry (the handshake checks expiry only once) is decided together with `call:rejoin`.
- P3-T4 committed as `24af1b6d`.
- **P3-T5.** All event handling is in `calls/engine/call-engine.service.ts`. The gateway is a thin dispatcher: per-socket limit, sender check, payload check (`gateway/calls.dto.ts`, the same whitelist rules as HTTP), then the engine, whose answer is the ack. The ownership check runs before the state machine: the caller of the call, or the agent the call is assigned to now. An unknown call id also answers `not_your_call`, so ids cannot be probed. The SDP check refuses any media section other than one `m=audio`, so data channels are refused as well as video. Also enforced here: one live call per caller token, and `CALLS_RATE_LIVE` per IP (counted at `call:start`, released when the record is written). Tested in `calls-signalling.spec.ts` (29 tests, one real instance).
- **P3-T6.** The caller's offer is held in the call hash (`offerSdp`, set once) and its relay candidates in `calls:call:{id}:cands` (at most 50). `call:incoming` goes out once both the reservation and the offer exist, whichever comes second; the line's version check lets only one delivery through. After delivery, candidates trickle straight through. A decline or a lost agent re-rings the next agent with the same offer and candidates. Non-relay candidates are dropped and counted in `calls_candidates_dropped_total{side}` (`engine/calls-metrics.service.ts`; P8 exposes it). After `connected`, and when the call ends, `offerSdp` and the candidate list are deleted.
- **Minimal router.** `CallEngineService.route()` takes queued calls in order and reserves the longest-idle ready agent not excluded from the call, using the version checks on both the line and the call. That is enough for the exit test. P4 replaces it with the single Lua step and the lock, and adds the timers: until then `schedule` and `cancel` effects do nothing, so nothing times out (ring, queue wait, connect, wrap-up, signal grace). An agent whose last `/calls` socket closes while ready or rung goes offline, and a ring goes back to the queue. A caller's disconnect waits for signal grace (P4).
- **P3-T7.** `calls/health/calls-health.service.ts`. With calls on, `/calls` refuses handshakes with `disabled` unless call-state Redis answers a ping and the namespace runs on the Socket.IO Redis adapter. If `RedisIoAdapter` fell back to memory at start, calls stay down until a restart. `/health` now returns `{status:'ok', calls:'off'|'up'|'down'}`; the probe still passes when calls are down. `/realtime` is unchanged. Emits that fail because the adapter's Redis is gone are logged, not thrown. Tested in `calls-strict-redis.spec.ts` (Redis stopped, in-memory adapter, both up, calls off).
- **P3-T8.** `apps/web/lib/calls/protocol.ts` is a copy of the server's `protocol.ts` below a `// PROTOCOL-START` marker. `calls-protocol-parity.spec.ts` fails, with the differing names, if an event name or payload key differs. A renamed key was tried and the test failed as it should. The protocol file now also holds the payload types, the caller reasons (provisional until P6-T3) and the limits.
- **Exit.** `calls-exit.spec.ts` runs two API instances on one Redis, with the Redis adapter, the caller on one and the agent on the other, through the plan's sequence. It checks the record, its events, the history row and that only the call hash is left in Redis. Ring delay across instances: 46 ms. The same flow was run against two real API processes (`dist/main`, real `JwtStrategy`, `RedisIoAdapter`, the local dev database): both reported `calls: up`, ring delay 27 ms, the record and history row were written, and the live-call counter went back to 0. The test rows were then deleted. A caller token gets 401 on staff HTTP routes and is refused by `/realtime` (P3-T3). CI: the `api-tests` job in `ci.yml` has Postgres and Redis and runs all of these, but the job is non-blocking (`continue-on-error`) because `main` already has failing suites (analysis §3). Making it blocking is a separate decision.
- **Test harness.** `apps/api/test/calls/calls-harness.ts` (outside `src`, so not built) boots gateway instances on the test database and Redis.
- **IP for limits.** nginx appends to `X-Forwarded-For` (`$proxy_add_x_forwarded_for`), so the first entry is whatever the client sent. The limits use `X-Real-IP`, which nginx overwrites, then the last `X-Forwarded-For` entry. `clientIp()` in the realtime gateway still reads the first entry. That only affects the presence display, but it is noted for a separate fix. Per-IP live calls (`CALLS_RATE_LIVE`) are counted at `call:start` (P3-T4/P4), not at session.

**Outcome.** A public caller can get a session token after proof-of-work. Callers and agents can connect to `/calls`. Every event is authenticated, validated, rate-limited and checked against the state machine. SDP and ICE pass between the two parties.

**Entry.** Phase 2 has exited.

**Implements.** D-06, D-07, architecture §5, §7.1, §7.2.

### Tasks

| ID | Task | Task validation |
|---|---|---|
| P3-T1 | `PowService`: HMAC-signed challenges, single use (Redis `SETNX` with 5-minute TTL), difficulty from `CALLS_POW_DIFFICULTY` | Tests: a valid solution is accepted once, a replay is rejected, an expired challenge is rejected, a tampered signature is rejected. On a low-cost Android phone from the P0-T7 matrix (a Tecno, Infinix or itel), the default difficulty solves in under 2 s in a Web Worker. The time is recorded |
| P3-T2 | `CallerSessionController`: `GET /api/calls/config`, `POST /api/calls/challenge`, `POST /api/calls/session`, with per-IP limits in Redis (D-07). The IP is read from `X-Forwarded-For` as set by nginx, as `clientIp()` in the realtime gateway does | The 6th session in a minute from one IP returns 429 with `retryAfter`. The 31st in a day returns 429. A session with an old privacy-notice version returns 400. With `CALLS_ENABLED=false`, config says `enabled: false` and session returns 503 |
| P3-T3 | `CallerTokenService` (audience `webrtc-caller`, 20 minutes, `CALLER_TOKEN_SECRET`). `JwtStrategy` rejects that audience | A caller token on `GET /api/call-center/history` returns 401. A caller token on the `/realtime` handshake is disconnected. An agent access token is not accepted as a caller token |
| P3-T4 | `CallsGateway` on namespace `/calls`: handshake picks agent, supervisor or caller, joins rooms (architecture §5.2), and rejects anything else. Agent events need the call-centre role or the per-user web-call flag (D-08) | socket.io-client tests: a caller joins only `caller:{ref}`. A polling-agent token is disconnected. A supervisor joins `calls-board` and gets `invalid_state` for any `call:*` event |
| P3-T5 | Event handlers with `class-validator` DTOs, an ownership check per call, and a per-socket limit of 50 events in 10 s | Tests: an event for another call returns `not_your_call`. The 51st event in 10 s disconnects the socket and ends the call `rejected_limit`. An SDP with `m=video`, with two `m=audio`, or over 16 KB returns `bad_payload` |
| P3-T6 | Offer and candidate relay. Hold the caller's offer and candidates in Redis while ringing, drop non-relay candidates when the policy is `relay`, delete transient keys on connect or end | A host candidate sent by the caller is not delivered and increments a counter. After `connected`, `calls:call:{id}` has no `offerSdp` and `calls:call:{id}:cands` does not exist |
| P3-T7 | Strict Redis for calls. When `CALLS_ENABLED=true`, `RedisIoAdapter` does not fall back to memory: `/calls` refuses handshakes and `/health` reports `calls: down`. Behaviour with `CALLS_ENABLED=false` is unchanged | Start the API with Redis stopped and calls on: `/health` shows calls down, and a `/calls` handshake is refused with `disabled`. With calls off, `/realtime` still falls back as before (existing behaviour, tested) |
| P3-T8 | Protocol parity: `apps/api/src/calls/protocol.ts` and `apps/web/lib/calls/protocol.ts` | A test reads both files and fails if an event name or payload key differs |

### Phase exit

- A scripted test with two plain socket clients (a fake caller and a fake agent, no media) runs `call:start` → `call:incoming` → `call:answer` → `call:answered` → both `call:media` → `call:hangup` → `call:ended`, against **two** API instances sharing one Redis, with the caller on one instance and the agent on the other.
- The caller token cannot read any non-calls endpoint.
- Everything above runs in CI.

---

## Phase 4 — Queue, router and timers

**Status.** At local exit, 7 December 2026, on branch `feat/webrtc-calls-p2-state`. Nothing in this phase needs production. What was done, and where it differs from the tasks below:

- **P4-T1.** The router is in `CallEngineService` (`route()` and `matchOnce()`), with the Lua match in `calls/engine/call-router.ts`. `route()` sets a dirty flag, takes `calls:router:lock`, and matches until the flag stays clear, so a trigger that arrives while another instance holds the lock is not lost. The Lua script only pairs calls and agents. Each pair is then reserved with the version checks on the line and the call, so a pair that changed between the match and the reservation is dropped and matched again. Triggers: `call:start`, any effect that puts an agent back to `ready` (including the end of wrap-up), a re-queued call, and the sweep. Tested in `call-router.spec.ts`: 4 tests of the Lua match, and the property test (200 arrivals, 10 agents, 1,200 random steps) checks after every step that no agent or call is double-booked, that lines and calls agree, and that no queued call waits while an agent it may have is ready.
- **P4-T2.** `calls/engine/call-timers.service.ts` uses BullMQ directly, because Jest stubs `@nestjs/bullmq`. Two departures from the task: BullMQ refuses `:` in custom job ids, so ids are joined with `.` (`callId.kind.attempt`). And a job is not checked against the call's version, because every relay event moves the version. Each job checks the state it was set for instead: ring timeout and queue wait carry the attempt, signal grace carries a per-side epoch, and wrap-up carries the agent. The sweep runs every 5 s under a lock. It runs any timer more than 5 s overdue (deadlines are kept in the call hash) and ends wrap-up past its time. `calls:live` (a sorted set of live calls) gives the sweep its list. Tested in `calls-timers.spec.ts` (17 tests, with timeouts of 1–3 s rather than a fake clock): a stale job does nothing, a stopped worker restarted after the due time still fires within 5 s, and a lost job is caught by the sweep.
- **Signal grace.** When the caller's last socket or the agent's last socket closes during a call, grace starts. Rejoining cancels it. If it runs out while the other side reported audio arriving in the last 10 s, it is extended once. Otherwise the call ends `dropped`. A call stuck in `connecting` ends `ice_failed` at the connect timeout.
- **P4-T3.** RONA and declines as specified, with a new line reason `declines`. A ring that times out before the offer arrived (the line was still `reserved`) returns the agent to `ready` without a RONA.
- **P4-T4.** All four paths are tested, including a caller who closes the page while queued (abandoned after signal grace).
- **P4-T5.** Positions go to each queued caller when theirs changes, and at least every 15 s. `queue:stats` and `board:update` are throttled across instances by a Redis key per message (`calls:gate:*`, 1 s). The trailing send recomputes the figures, so the last change is always sent.
- **P4-T6.** `calls/board/` holds the controller and the snapshot service. The board shows agents (name, line, since, reason, call), live calls (state, waited, agent, attempt) and the queue, and no caller data. Access is Super Admin, User Administrator, or the `web-calls-board` grant. Forcing an agent who is on a call returns 409. Forcing an agent being rung puts the call back in the queue. Each force writes the audit event `calls.line.forced`.
- **P4-T7.** One in-app notice per RONA (`SYSTEM`, linked as `web_call`, which opens `/call-center`, with an idempotency key per call and attempt). No email or SMS. Nothing for a decline.
- **Exit.** `calls-simulation.spec.ts`: 30 scripted callers (5 abandon, 20 hang up, 5 hung up on by the agent) and 5 scripted agents (one always declines until benched, one rings out once) on two instances sharing Redis. Three runs each gave abandoned 5, caller_hangup 20, agent_hangup 5, with no live call and no line in `reserved`, `ringing` or `in_call` afterwards. In the fourth run the callers' instance is stopped after 15 callers and replaced. Callers reconnect to the new one and rejoin, and the counts are the same. That run passed 5 times in a row. Fix found by this test: an instance that is shutting down no longer emits, because the adapter's publish rejected outside any handler. The disconnects it causes still start signal grace.

**Outcome.** Calls queue, ring the longest-idle ready agent, time out after 30 seconds, move on, end as missed, busy, abandoned or closed, and keep callers told of their position. Timers survive restarts. Supervisors see the board.

**Entry.** Phase 3 has exited.

**Implements.** D-08, D-09, architecture §3.2–3.5, §4.

### Tasks

| ID | Task | Task validation |
|---|---|---|
| P4-T1 | `CallRouterService`: a Lua match of queue head to longest-idle ready agent not excluded for that call, under `calls:router:lock`. Triggered by enqueue, agent ready, wrap-up end, and a 5-second sweep | A property test with 200 random arrivals, 10 agents and random answer, decline and timeout behaviour never double-books an agent or a call. Calls are offered in arrival order, except a re-queued call goes back to the head. The agent chosen always has the lowest `readySince` |
| P4-T2 | `CallTimersProcessor` on BullMQ queue `calls-timers`: ring timeout, queue wait, connect timeout, signal grace, wrap-up. Each job has a `jobId` of `callId:kind:version` and is ignored if the version moved | Tests with a fake clock for each timer. A stale job does nothing. Stop the worker while a call rings and start it again: the ring timeout still fires within 5 s of its due time |
| P4-T3 | Ring-out moves the agent to `not_ready (rona)`. Declines are counted, and 3 in 10 minutes moves the agent to `not_ready (declines)` | Tests for both. A RONA agent is not offered the next call until they press Ready |
| P4-T4 | The closed, busy, missed and abandoned paths (D-09) | One test per path checks `call:ended.reason`, the `webrtc_calls.end_reason`, the `call_history.status`, and that no Redis key for the call remains after 2 h TTL or end |
| P4-T5 | `call:position` to queued callers and `queue:stats` to `call-agents`, at most once per second | With 10 queued callers, answering the head updates the other nine positions to 1–9. Over a 60-second burst, `queue:stats` is never sent more than once a second |
| P4-T6 | Supervisor board: `GET /api/calls/board`, `board:update` events, `POST /api/calls/agents/:id/line` to force `not_ready` or `offline`. Role-gated. Forcing writes an audit event | A call-centre agent gets 403 on all three. A Super Admin forcing a line produces an audit event `calls.line.forced` with the reason. The board contains no caller names |
| P4-T7 | Notification to an agent after a RONA: "You missed a web call and are now Not ready", through the existing `NotificationsService` (in-app plus web push if subscribed) | One notification per RONA, linked to the call-centre route. No notification for a decline |

### Phase exit

- A socket-level simulation (no media) with 30 callers and 5 scripted agents, run 3 times, produces the expected count of each end reason, leaves no call in a non-terminal state, and leaves no agent line stuck in `reserved` or `ringing`.
- The same simulation with an API instance killed and restarted halfway gives the same counts.

---

## Phase 5 — Browser call engine

**Status.** At local exit, 7 December 2026, on branch `feat/webrtc-calls-p2-state`, Chrome only. Deferred: the browser and device matrix (Firefox, Safari, Android, iOS), and the network checks on real networks. What was done:

- **The engine.** `apps/web/lib/calls/`: `engine.ts` (one call at a time, either side), `sdp.ts`, `callCode.ts`, `ladder.ts`, `stats.ts`, `support.ts`, and `signaller.ts` (the `CallSignaller` interface and the `/calls` socket version). The stub signaller is `__tests__/stubSignalling.ts`. A test checks that these files import only each other and `socket.io-client`, so the engine has no dependency on JsSIP, stores or `softphone.ts`.
- **Tests.** Unit tests run with `npm run test:calls` in `apps/web` (Node's test runner through `tsx`; 33 tests). Browser tests are in `apps/api/test/calls/browser/` and run with `CALLS_BROWSER=1 npx jest test/calls/browser` once the local stack is up. They drive the installed Google Chrome with `playwright-core` (no browser download), serve the engine bundled by `esbuild`, and run against the stub signaller and against real API instances, through the local coturn. Both packages are new API dev dependencies. Skipped in CI.
- **How the plan's checks were run locally.** The plan's container firewall rule and `tc netem` are replaced by a UDP and a TCP relay in front of coturn that the test can cut or make lossy (`browser-kit.ts`). The caller reaches coturn through them, and the agent directly.
- **P5-T1.** The fmtp rewrite is tested on offers from Chrome (captured), Firefox and Safari (written by hand from their known shape, because neither can be driven on the dev machine; `fixtures/README.md`). In a relayed call, `getStats` shows `sdpFmtpLine` with `useinbandfec=1;usedtx=1` on both sides.
- **P5-T2.** Connect time (Answer → audio both ways) over 20 calls through the server and coturn on one machine: about 230 ms, at most 430 ms, in 20 of 20, in every run. Calls in the test are paced about 3.5 s apart: back to back, the agent's socket passes the limit of 50 events in 10 s and is cut off, which is the limit working.
- **P5-T3.** Cutting the caller's UDP: Chrome moved the call to the TCP relay pair on its own, without a restart, and audio was back 3.8 s later. Cutting every path: the engine restarts ICE (fresh TURN credentials first) and audio came back over TCP when TCP was reopened during the attempt. Cut for good: three failed attempts, then `ice_failed` on both sides. The server needed a change: `call:media {flowing:false}` from the caller during a restart now counts a failed attempt, and the third ends the call (`calls-media.spec.ts`, 4 tests).
- **P5-T4.** The stats sample of architecture §8.3 is read the same way from the Chrome, Firefox and Safari reports. When the agent stopped sending audio, the caller's watchdog ended the call `media_lost` after 15.1–15.3 s. `call:media {flowing:false}` with no restart running is that report.
- **P5-T5.** With 5% loss on the caller's side, step 2 (20 kbit/s) after 19.7 s in 5 of 6 runs and 29.7 s in one, and back to step 1 (32 kbit/s) about 40 s after the loss stopped, with no new offer. The 30 s target is at the edge of D-11's rule: with 10 s windows, "two windows in a row above 3%" takes 20–30 s, and one window measured just under 3% makes it 30 s or more. If that matters on real networks, the fix is in D-11 (shorter windows), not the code. Two changes from the first build: a window's loss is the mean `fractionLost` of the receiver reports in it (a plain 10 s delta of cumulative loss lags by up to one report and took 29.7 s), and the 30 s under 1% counts from the start of the first good window (it took 60 s otherwise).
- **P5-T6.** Both sides show the same 4 words. With the stub swapping the answer's fingerprint, they differ.
- **P5-T7.** `support.ts` with unit tests for each missing feature. The P0-T7 matrix is not run: only desktop Chrome is on the dev machine (`baseline/browsers.md`).
- **Exit.** A 5-minute relayed call between two Chrome profiles passed (about 15,180 audio packets each way, no restart; `CALLS_BROWSER_LONG=1`). The other pairs wait for the device matrix (`baseline/browsers.md`). The browser suite passed 3 runs in a row; an earlier run failed in a chain because a failed test left its agent Ready, which is fixed.
- **D-20 (7 December 2026).** Calls move to their own service. The engine is unaffected: it talks to the server only through `CallSignaller`, and the socket path will be a setting.

**Outcome.** `apps/web/lib/calls/engine.ts` makes reliable relay-only audio calls between all supported browsers, with Opus FEC and DTX, ICE restart, a bitrate ladder, stats reporting and the call code. The caller page and the agent desk will both use it.

**Entry.** Phase 1 has exited. The engine is built against a stub signaller (`apps/web/lib/calls/__tests__/stubSignalling.ts`) and switched to the real one once Phase 3 exits.

**Implements.** D-03, D-04, D-11, D-12, D-13, architecture §8.

### Tasks

| ID | Task | Task validation |
|---|---|---|
| P5-T1 | Peer connection setup: `iceServers` and `icePolicy` from the server, audio constraints, the Opus `fmtp` rewrite (architecture §5.3), audio-only enforcement | Unit tests on SDP fixtures captured from Chrome, Firefox and Safari: the fmtp line comes out as specified and other lines are untouched. In a Playwright test between two browser contexts through staging coturn, `getStats` shows `codec.sdpFmtpLine` containing `useinbandfec=1;usedtx=1` |
| P5-T2 | Trickle ICE, relay-only candidate handling, caller offer created on `call:ringing`, agent `setRemoteDescription` and mic opened on `call:incoming` before Answer | On the office LAN with a scripted Answer, connect time (Answer → inbound audio on both sides) is ≤ 1.5 s in 20 of 20 tries |
| P5-T3 | ICE restart per D-12: on `failed`, or `disconnected` for more than 4 s, caller side only, up to 3 times, with `call:turn-refresh` first | Playwright with the caller's UDP blocked mid-call (container firewall rule): the engine restarts, picks a TCP or TLS relay, and audio resumes within 10 s. With all relay paths blocked, the call ends `ice_failed` after the third attempt |
| P5-T4 | Stats reporter (sample in architecture §8.3), `call:media {flowing}` when inbound audio packets first increase, and the 15-second no-audio watchdog | Unit tests against recorded `getStats` reports from Chrome, Firefox and Safari produce the same sample shape. A test that stops remote packets for 15 s triggers `media_lost` |
| P5-T5 | Bitrate ladder (architecture §8.2) with `RTCRtpSender.setParameters` | Under `tc netem loss 5%` on one side, the sender reaches step 2 within 30 s. After the loss is removed it returns to step 1 within 60 s. No new offer is sent during either change |
| P5-T6 | Call code (architecture §7.3) and its word list | Both sides show the same 4 words in a normal call. In a stub test where the signaller swaps the answer's fingerprint, the two sides show different words |
| P5-T7 | Support detection: secure context, `RTCPeerConnection`, `getUserMedia`, `AudioContext`. Returns a reason for the caller page | Unit tests for each missing feature. The P0-T7 matrix is run and updated with results |

### Phase exit

- A 5-minute relay-only call works between each pair of: desktop Chrome, desktop Firefox, desktop Safari, Android Chrome, iOS Safari. The result table is in `baseline/browsers.md`.
- The engine has no dependency on JsSIP, dashboard stores or `softphone.ts`.

---

## Phase 5A — Calls as their own service (D-20)

**Status.** Exited locally on 8 December 2026, on branch `feat/webrtc-calls-p2-state`. T1 to T4 done locally (7 December 2026, commit `b571bdba`), T5 done locally (8 December 2026):

- **P5A-T1.** The sign-in check moved out of `JwtStrategy` into `src/auth/staff-identity.ts` (`resolveStaffIdentity`, `sessionProblem`, `SessionLiveness`). The API's `JwtStrategy` and `SessionsService` and the service's `StaffTokenVerifier` (`calls/auth/staff-token-verifier.ts`, with the HTTP guard `CallsStaffGuard`) all use it, so the two cannot drift. `staff-token-verifier.spec.ts` runs both on 18 token cases and gets the same answer in each. One deliberate difference: service-account tokens are refused by the calls service, because they never make calls.
- **P5A-T2.**
  - `CallsAudit` (`calls/records/calls-audit.service.ts`) writes `audit_outbox` rows with the same redaction and request fields as the API's audit, and the API's chain worker seals them.
  - `CallsNotifier` queues notices on `calls-notify`. `CallsNotifyWorker`, in the API through `CallsNotifyBridgeModule`, hands them to `NotificationsService`.
  - Checked by `calls-notify-audit.spec.ts`:
    - the sealed row is in the chain, and the chain verifies;
    - the same notice queued twice is one job;
    - with no API worker running the notice waits, and it is delivered once when the worker starts.
- **P5A-T3.**
  - `src/calls-main.ts` and `CallsServiceModule` (`calls/service/`). The service:
    - refuses to start without `CALLS_ENABLED=true`, or without Redis for the Socket.IO adapter;
    - registers only the entities the calls modules ask for;
    - never runs migrations;
    - uses a Postgres pool of `CALLS_DB_POOL_MAX` (default 10);
    - serves `/health` and `/metrics` (404 unless `CALLS_METRICS_TOKEN` is set and sent as a bearer token).
  - The start-up secret checks, CORS rule and database connection moved to `common/production-secrets.ts`, `common/cors.ts` and `database/db-connection.ts`, shared by both programs.
  - `nest build` gives `dist/main.js` and `dist/calls-main.js`.
  - Started by hand against the local database and Redis:
    - health is up;
    - the board answers 200 to a real staff token, by header or cookie, and 401 without one;
    - the API's own routes give 404.
  - `calls-service-boundary.spec.ts` walks every import reachable from `calls-main.ts` and fails on any file outside `src/calls/` and a short allowed list of entities and helpers. It was checked to fail when a module is added.
- **P5A-T4.**
  - `calls/api-mode.ts`: `CALLS_IN_API` (default `true`). With `false`, the API mounts only `CallsCoreModule`, skips the call-settings start-up check, and reports `calls: "off"` in `/health`.
  - With calls enabled, the API writes the heartbeat key `calls:api-runs-calls` (30 s TTL, renewed every 10 s), and `RefuseWhileApiRunsCalls` stops the service from starting while it is fresh.
  - `calls-api-mode.spec.ts` boots the real API entry point with the flag off. It checks that health reports calls off, that `/api/calls/*` is 404 and that `/calls` is an invalid namespace.
  - The refusal was also checked by hand with the real service (exit 1 with the message, then a clean start once the key was gone).
- **A Phase 5 bug found on the way: agent ICE candidates lost on a race.**
  - The cause. The agent's browser sent its first ICE candidates right after its answer. When the server handled one of them before it had applied the answer, the call was still `ringing`. The server refused the candidate (`invalid_state`) and the caller never got it.
  - What it looked like. The call stuck in `connecting`: the caller's ICE stayed `new` while the agent's was checking. P5-T2 failed in 3 of 6 full browser runs.
  - The fix. `engine.ts` now holds the agent's candidates until the server has accepted the answer, then sends them in order (the caller already held its candidates until its offer was accepted).
  - Since the fix, P5-T2's ICE stall has not come back in 4 full runs (connect times 224–443 ms). Runs 2 and 3 passed whole. The other two failed for other reasons:
    - Run 1: P5-T4 and P5-T5 failed with no detail recorded.
    - Run 4: P5-T2's first call failed because the caller page sent its offer only after the 30 s ring timeout. The dev machine was at load 4 on 4 cores before the run.
  - Both look like machine load, but that is not proven. Re-run on a quieter machine before Phase 5A exits.
  - The failure dump in the browser test now includes each side's ICE and connection state.
- **P5A-T5.**
  - `CallsServiceModule.register({ settings })`: with `settings`, ConfigService reads only those (no `.env`, no `process.env`). Tests use this, so they never reach the development database.
  - `CallsModule` now provides the production values of the sweep, timer-worker and strict-adapter switches, and `CallsCoreModule` closes Redis only if it created the client (`CALLS_REDIS_OWNED`).
  - The harness starts that module and overrides only Redis, the key prefix, the call settings, those switches and the notifier. It applies the same app setup as `calls-main.ts` (`configureCallsApp`).
  - Two problems the real module tree exposed:
    - **Start-up check without Redis.** The check for an API still running calls crashed the instance when Redis was down. It now skips with a warning, keeping P3-T7's rule that calls degrade without Redis (`calls-main.ts` still refuses to start without Redis for the adapter).
    - **Rejoin race (a Phase 4 bug).** The gateway saw no socket left for a side, the side reconnected and sent `call:rejoin`, and only then did the grace start. Nothing cancelled it and the call ended. Now, after starting a grace, the gateway checks the room again. If the side is back, it cancels that grace only, by compare-and-delete on its epoch (`sideBack`). A new test forces the order and fails without the fix.
  - Results:
    - calls, call-centre, health and session suites: 572 of 572 in 3 runs in a row;
    - browser suite: passed twice on the new harness.
  - Before the rejoin fix, two full runs each lost one timing test: the rejoin test, and once the kill-halfway simulation test. The latter has not failed since.
- **P5A-T6** (commit `f0e37a33`).
  - Web: `lib/calls/endpoint.ts` works out the socket URL, socket path and HTTP base from `NEXT_PUBLIC_CALLS_URL`, `NEXT_PUBLIC_CALLS_SOCKET_PATH` and the API URL. A path prefix goes into the socket path, never the namespace. The signaller connects over WebSocket only.
  - Service: `CALLS_PORT`, `CALLS_SOCKET_PATH`.
  - The browser suite's real-server tests now run the service on its own port with the socket path `/calls-io`, and pass.
- **P5A-T7** (commits `f0e37a33`, `d8cbe2bd`, `5e5d6dba`).
  - The sharded Redis adapter (Redis 7 `SPUBLISH`), WebSocket only, so no sticky sessions.
  - Finalise writes the records before the call leaves the live list, and the sweep retries ended calls still on it. A test kills an instance mid-write.
  - The board is counts plus paged lists (`BOARD_LIMITS`), and `board:update` sends only the counts.
  - The sweep reads calls in pipelined batches of 500.
  - Queue positions, stats and board updates are throttled to one a second with a trailing send.
  - Router: pairs in a round move side by side, and routing runs after the triggering event's ack, not before it. Histograms `calls_router_round_seconds` and `calls_route_assign_seconds`.
  - Not covered: the board's 200 ms target at 10,000 calls in Redis.
- **P5A-T8.**
  - `apps/api/test/calls/load/calls-load.ts` drives K `calls-main` processes.
  - The figures are in `baseline/calls-load.md`, and the sizing for 10,000 calls is in architecture §9.1:
    - 2,000 calls across 4 instances, none failed;
    - ≈ 0.11 MB per socket, ≈ 4 KB of Redis per call, 4.8 Postgres rows per call;
    - router at 100 calls a second: server-side p99 at most 100 ms.
  - The first run found the router falling behind: 1.5 s from start to ring. Fixed in T7.
  - Client p99 under 300 ms held in one run of two. The other had `call:start` at 317 ms and `call:answer` at 345 ms, on a 4-core laptop already at load 6. Re-measure on a separate load host.
- **P5A-T9.**
  - `deploy/calls/docker-compose.calls.yml`, a compose override: two `calls-main` instances; the API set to `CALLS_IN_API=false`; the web build given `/calls-io`.
  - `deploy/calls/nginx-calls-upstream.conf` and `nginx-calls-locations.conf`: an upstream with `least_conn`, `/calls-io/` and `/api/calls/`.
  - The web Dockerfile takes `NEXT_PUBLIC_CALLS_URL` and `NEXT_PUBLIC_CALLS_SOCKET_PATH`, both empty by default, so builds are unchanged.
  - The coturn sizing is in architecture §9.1 and `baseline/calls-load.md`.
  - Written and checked by parsing only: Docker is not on the dev machine, and nothing was deployed. The live compose and nginx files are not changed.
- **Phase 5A exit, locally (8 December 2026).**
  - Calls, call-centre, health and session suites: 576 of 576.
  - Browser suite: 7 of 7 against the service on its own port and path.
  - `baseline/calls-load.md` written; architecture §2, §9.1 and §13 updated.
  - Carried to the readiness gate:
    - the 10,000-call run on target hosts;
    - the router's 50 ms p99 and the board's 200 ms on a quiet host;
    - a separate Redis for calls with `noeviction`;
    - raising `CALLS_MAX_QUEUE`.
- **Lint.** `apps/api` has no ESLint configuration, so `npm run lint` cannot run there (already the case before this phase). The type check passes.

**Outcome.** Web calls run in their own process, `calls-service`, deployed and scaled apart from the API. The API no longer serves `/calls` or `/api/calls/*`. Many instances of the service share Postgres and Redis and behave as one. Local load figures show how many instances, Redis and coturn hosts 10,000 calls need.

**Entry.** Phase 5 has exited locally.

**Implements.** D-20, architecture §2 and §9.

### How the code is split

- **One codebase, two programs.** The service's code stays in `apps/api/src/calls/`, and gets its own start file (`src/calls-main.ts`) and root module (`CallsServiceModule`). The same image runs `node dist/main` for the API or `node dist/calls-main` for the service. There are no npm workspaces in this repository, and a separate package would mean copying the `User`, `Notification`, `call_history` and audit entities and keeping them in step by hand. One codebase keeps one migration history and one set of entities, and still gives a separate process, deploy and scale.
- **A narrow boundary, enforced by a test.** The service's module tree may load only:
  - its own code;
  - the entities it reads or writes (`users`, `auth_sessions`, `call_history`, `audit_outbox`, `webrtc_*`);
  - `role.enum`.
  
  It does not load `AuthModule`, `NotificationsModule`, `AuditModule`, `RealtimeModule` or any other API module. A test walks the module tree to check this.
- **What replaces each API dependency.**

| Was | Now | Why |
|---|---|---|
| `JwtStrategy` from `AuthModule` | `StaffTokenVerifier` in `calls/`: the same secret, audience refusal, UUID subject, user lookup and lock check, `mustChangePassword` refusal for agents, and live-session check against `auth_sessions` (15 s cache). A parity test runs both on the same tokens | The service checks sign-ins itself, without loading the API's auth module |
| `AuditService.record` | `CallsAudit`: inserts into `audit_outbox`. The API's `AuditChainWorker` chains it as it does any row | The outbox is already safe for many writers; only the API chains |
| `NotificationsService.create` | `CallsNotifier`: a BullMQ job on `calls.notify`. A worker in the API calls `NotificationsService.create` with the same idempotency key | A notification goes out over the API's own socket, email and push; the service must not deliver it |
| `CallsHealthService` inside the API's `/health` | The service's own `/health` and `/metrics`. The API's `/health` no longer reports calls | Each process reports itself |
| `loadCallsConfig` in the API's `main.ts` | In `calls-main.ts` only | The API no longer refuses to start over call settings |

- **What stays in the API.**
  - `CallsCoreModule`: Redis call state, `AgentLineService` and the records service. The phone desk still sets the agent line in Redis, and the service's router reads it there.
  - `isCallerAudience`, a pure function. The API's REST guard and `realtime` gateway still use it to refuse caller tokens.
  - The `webrtc_*` migration, in the API's single migration history.
- **Routing.**
  - `/calls` (Socket.IO) and `/api/calls/*` (HTTP) go to the service, and everything else goes to the API, by path at the reverse proxy.
  - Locally, the web app reads `NEXT_PUBLIC_CALLS_URL`, which defaults to the API's URL, so nothing changes until it is set.
  - The socket path is a setting (`CALLS_SOCKET_PATH`, default `/socket.io`) for a proxy that serves the service under a prefix.
- **Turning it on.** `CALLS_IN_API` (default `true` until P5A-T4 passes, then `false`):
  - with `true`, the API mounts `CallsModule` as today;
  - with `false`, it mounts only `CallsCoreModule`;
  - `calls-main` refuses to start if the API it shares Redis with still runs calls. It can tell from a heartbeat key that the API writes when it mounts `CallsModule`.

### Tasks

| ID | Task | Task validation |
|---|---|---|
| P5A-T1 | `StaffTokenVerifier`: the API's sign-in check, without `AuthModule` | A parity test runs `JwtStrategy.validate` and the verifier on the same set of tokens and accounts: valid, expired, wrong audience, caller audience, service account, non-UUID subject, unknown user, locked user, agent with `mustChangePassword`, revoked session, idle session. Both give the same answer for every case |
| P5A-T2 | `CallsAudit` (outbox insert) and `CallsNotifier` (`calls.notify` queue, and its worker in the API) | A board action writes an `audit_outbox` row that the API's chain worker chains, and the chain still verifies. A RONA notice reaches the agent once even when the job runs twice (idempotency key). With the API stopped, notices wait in the queue and arrive when it starts |
| P5A-T3 | `CallsServiceModule` and `src/calls-main.ts`: HTTP, `/calls`, the router and timer workers, `/health` and `/metrics`. A boundary test over the module tree | The service starts on its own against the local database and Redis. The boundary test fails if any module outside the allowed list is loaded. `npm run build` gives both `dist/main.js` and `dist/calls-main.js` |
| P5A-T4 | The API stops running calls: `CALLS_IN_API=false` mounts only `CallsCoreModule`, and its heartbeat key. `calls-main` refuses to start while that key is fresh | With the flag off, the API serves no `/calls` namespace and `/api/calls/*` returns 404, and the phone desk's line tests still pass. `calls-main` refuses to start while an API with the flag on is running against the same Redis |
| P5A-T5 | Move the test harness to the service: `calls-harness.ts` starts `CallsServiceModule` instances. All Phase 2 to 5 calls tests, the browser suite included, run against the service | Every calls suite passes against the service, 3 runs in a row. The 2-instance tests run with two service processes and no API process, except where a test needs the API (notices) |
| P5A-T6 | Web: `NEXT_PUBLIC_CALLS_URL` and `CALLS_SOCKET_PATH`. The engine's signaller takes the URL and the path | The browser suite passes with the service on a different port from the API |
| P5A-T7 | Scale for 10,000 calls: Socket.IO over WebSocket only, so no sticky sessions are needed; the Redis sharded adapter (Redis 7 sharded pub/sub); measured router throughput under the single router lock; event rows written in batches; the board as counts plus a paged list instead of every call | Load test (P5A-T8). The router assigns 100 calls a second with p99 under 50 ms. The board answers in under 200 ms with 10,000 calls in Redis |
| P5A-T8 | Load test: a signalling-only client (no media) holds N waiting and connected calls across K service instances, with M agents answering. Measures memory per socket, CPU per instance, Redis commands and memory per call, Postgres writes per call, and event latency | Locally: 2,000 calls across 4 instances, no failed calls, and p99 signalling latency under 300 ms. The per-call figures are recorded in `baseline/calls-load.md`. They set the instance, Redis and coturn counts for 10,000 calls in architecture §9. The 10,000-call run itself is deferred to the readiness gate |
| P5A-T9 | Deploy: a `calls` service in `docker-compose.yml` (same image, `node dist/calls-main`), the proxy rules, a coturn sizing note for 1.25 Gbit/s each way | Written and reviewed. Not run: Docker is not on the dev machine, and nothing goes to production (local-first). Deferred |

### Phase exit

- The calls suites, the browser suite and the phone-desk tests all pass with calls in the service and `CALLS_IN_API=false`.
- `baseline/calls-load.md` holds the local load figures and the sizing they give for 10,000 calls.
- Architecture §2, §9 and §13 describe the service.

---

## Phase 5B — Signed-in callers and calls along the reporting line (D-20)

**Status.** All tasks built and tested locally on 8 December 2026, on branch `feat/webrtc-calls-p2-state`. Not exited: the entry conditions (D-06 to D-08 revised, the DPO's review) and the owner's decisions below are still open.

- **P5B-T2** (`a2f5b40e`). `ReportingLine` over a `LineStore`, SQL store, 24 cases against the hand-written table, and the same table through Postgres.
- **P5B-T3** (`79467d96`). `npm run calls:line-report`, read-only, counts only. The local result is in `baseline/reporting-line-data.md`: no coordinators placed, 9 state leads none placed, 4,213 of 4,215 roster rows without a login.
- **P5B-T1** (`87c5c8f1`). Any signed-in user may call the command centre; the call carries `caller_user_id`; not counted in the per-IP limit; the caller is never routed their own call.
- **P5B-T4** (`977cb49a`). Presence in Redis (zset renewed every 10 s, stale after 30 s), pushed only to the people on the user's line. `GET /api/calls/line`, `GET /api/calls/presence/:id` (403 and audited off the line).
- **P5B-T5** (`b2b3ead6`). `call:direct`: rings every device of the callee, no queue, ends `declined`, `no_answer`, `callee_busy` or `callee_offline`; `kind` on `webrtc_calls`; no `call_history` row.
- **P5B-T6** (`e3586af9`). The Calls dock in the top bar, off unless `NEXT_PUBLIC_CALLS_IN_APP=true`. Browser tests in Chrome through coturn: a direct call with audio both ways, codes matching and presence changing; a command-centre call.
- **P5B-T7** (`d20094f5`). Phase C of the load script. All 300 direct and 300 queued calls connected, 2,000 presence reads correct. **Presence p99 was 87 ms at 20 reads in flight on this loaded machine (p50 21 ms; at 2 in flight p99 24–52 ms), so the 50 ms target is not shown locally.** Re-run on the target hosts. Figures in `baseline/calls-load.md` §5.

- **Superseded in part by D-21** (8 December 2026, `d4355eb7`, `86464a84`). Direct calls and presence reads are open to everyone in the directory, not only the reporting line (Party Member / Supporter and Support Group Leader accounts are left out). The line stays, pinned first in the Calls panel, and presence is still pushed only along it; anyone else's presence is read in a batch (`GET /api/calls/presence?ids=`). The dock is now the floating Calls button (P7-T12). The open items below about who may call whom no longer apply; the routing and data items still do.

**Open before Phase 5B exits.**
- The DPO's review (the caller is identified), and D-06 to D-08 revised.
- D-20: what the caller sees when the callee is busy or offline. Built as the working assumption (the call ends at once with "On another call" or "Not available").
- The reporting-line data (T3 report) must be cleaned before the line is useful: nobody is placed today.
- A user who holds a desk line and a post on the line could be routed a queued call during a direct call. Today the router does not check the `caller:`/`callee:` keys.
- **P7-T7 conflicts with D-20.** It says agents open no `/calls` socket from the dashboard, but presence (T4) needs every signed-in user's app to hold one. P7-T7 must be revised.

**Outcome.** A signed-in user can call the command centre from the app through the existing queue. A field agent and their coordinators can call each other directly, one level each way along the reporting line, and see whether the other is free.

**Entry.** Phase 5A has exited locally. The decisions file has D-06 to D-08 revised for signed-in callers, and the DPO has seen the change (the caller is identified).

**Implements.** D-20 (call types, the reporting line, reach, state lead, empty post).

### Tasks

| ID | Task | Task validation |
|---|---|---|
| P5B-T1 | Signed-in callers into the command centre: `/calls` accepts a staff or agent sign-in as a caller (it refuses agents today, P3-T4), and the call carries the caller's user id. The agent's desk shows the caller's name and role. Anonymous public callers are unchanged | A signed-in field agent calls in, joins the queue and is answered. The call row and `call_history` carry the caller's user id. A user signed in on two devices has only one call at a time. The P3-T4 test changes from "agent refused" to "agent accepted as caller, refused as answerer" |
| P5B-T2 | `ReportingLineService`: works out, for a user, who is one level up and one level down, from their role and assigned unit (polling unit → ward → LGA → state, through `parent_id`). Ward or LGA post from the assigned unit's level. State lead = State Chairman and National/State Director assigned to the state. An empty post falls to the next level up. Only roster agents with a login count | Unit tests on a fixture tree with each post filled, each post empty, a coordinator assigned to a label instead of a unit (not on any line, reported), and an agent with no login. Results match a table written by hand |
| P5B-T3 | Data check: a read-only report of users who cannot be placed on the line: coordinators and state leads with no unit, or a unit at the wrong level; roster agents with no login | The report runs against the local database and gives counts. No data is changed by this task |
| P5B-T4 | Presence: online when the user has an open app socket, on a call when their line is busy, otherwise offline. Kept in Redis with a heartbeat, readable only for the people on the user's line | A user sees presence for the people on their line, and asking for anyone else is refused. Presence changes within 5 s of connect, disconnect or call start. With 2 instances it is the same on both |
| P5B-T5 | Direct calls: `call:direct {calleeId}`. The server checks the line (T2), rings every device the callee is signed in on, has no queue, and uses the same timers, ICE and records as queued calls. A busy or offline callee gets an immediate answer (working assumption in D-20: "Not available" offers the command centre, "On another call" does not queue) | Allowed pairs connect and audio flows (browser test). A call to someone not on the line is refused and audited. Busy, offline, decline and no answer each end with the right reason. Answering on one device stops the others ringing |
| P5B-T6 | UI in the web app: a "Call" button on the people on the user's line, with presence, and "Call the command centre". Uses the engine and signaller as they are | A browser test makes one direct call and one call into the command centre from the app |
| P5B-T7 | Load: direct calls added to the P5A-T8 load test, mixed with queued calls | Same targets as P5A-T8, and presence reads stay under 50 ms p99 |

### Phase exit

- Both call types work through the service locally, with the reporting-line rules tested against the hand-written table.
- The data report (T3) is given to the owner, who decides how the assignments are cleaned up.
- Still open from D-20: what a caller sees when the callee is offline or busy. The working assumption is built, and is changed if the owner decides otherwise.

---

## Phase 6 — Public caller page

**Retired by D-21 (8 December 2026).** Web calls are internal only. The page and its machinery (caller tokens, proof of work, per-IP limits, the privacy-notice session, the pre-call check, the `/call` CSP and service-worker rule) were removed in `b3c92890` and `d4355eb7`. Nothing below applies any more; it is kept as the record of what was built.

**Former status.** Built and tested locally on 8 December 2026 (commits `7665fabc`, `d05dcf0f`). Not exited: the exit needs a phone on 4G against staging and five non-staff testers.

- **Done and checked.** T2–T6 by unit tests (`publicCaller`, `pow`, `callI18n`) and by `test/calls/browser/caller-page.e2e-spec.ts` in Chrome against a test calls instance. A full call to a desk agent with matching codes, the Recorded badge and the reference; axe reports no serious or critical issue on the form, connected and ended screens; with TURN blocked the network message shows, no `call:start` is sent and `calls_precall_failures_total{reason="network"}` goes up; at 4× CPU throttle no main-thread task is over 200 ms while solving. Requests go only to the site and the API origin. The `/call` CSP is served.
- **Not yet checked.**
  - First-load JS under 200 KB from `next build`: not run, because `next build` would overwrite the running dev server's `.next`. An esbuild estimate of the page's own code is 33 KB gzipped (worker 1.4 KB), plus React and the Next runtime.
  - Opening `/call` offline: the worker skips `/call` (a fetch listener before Serwist's), but the worker is off in development, so this is unchecked.
  - Total page weight under 500 KB (T8): needs a production build.
  - Keyboard use was not tested on its own; every control is a native button, input or select.
  - T7: Hausa, Yoruba, Igbo and Pidgin are drafts. Each needs a native speaker's sign-off.
  - The root layout still wraps `/call` (fonts, the toaster, service-worker registration). A separate root layout would need route groups across the app.

**Outcome.** A light, accessible public page at `/call` that checks the device and network, shows the privacy notice, queues the caller, connects them and explains every way a call can end.

**Entry.** Phases 3, 4 and 5 have exited.

**Implements.** D-01, D-07, D-09, D-13, D-14, architecture §3.1, §7.5.

### Tasks

| ID | Task | Task validation |
|---|---|---|
| P6-T1 | Route `apps/web/app/call/` with its own layout. CSP for `/call` from architecture §7.5. Service worker `NetworkOnly` for `/call`. No dashboard or marketing imports | Playwright records no request to any origin but our own. Response headers include the `/call` CSP. Opening `/call` offline shows the browser's offline page, not a cached page. First-load JavaScript for `/call` is under 200 KB gzipped (from `next build` output) |
| P6-T2 | States from `/api/calls/config` and support detection: unsupported browser, desk closed, calls disabled, ready | One test per state with a mocked config. The unsupported page names the browser and tells the caller to open Chrome |
| P6-T3 | Privacy notice (version from config), stating that the call is recorded and transcribed, who can access it and for how long. Optional first name (≤ 40 characters) and reason from a fixed list. No free-text field | The Call button is disabled until the notice is acknowledged. While `CALLS_RECORDING_ENABLED` is true, the notice contains the recording statement, and a test fails if it does not. The form has no `textarea` and no field for a phone number or email. The session request carries the notice version |
| P6-T4 | Pre-call test: mic permission, live level meter, relay candidate within 5 s using a short-lived pre-call TURN credential from the session response | With a fake mic, the meter moves. With TURN blocked, the network message is shown and no `call:start` is sent. Both failures increment `calls_precall_failures_total` |
| P6-T5 | Proof-of-work in a Web Worker, then session, socket, `call:start` | With 4× CPU throttling in Chrome DevTools, the main thread has no task over 200 ms while solving |
| P6-T6 | Queue screen (position, waiting time), ringing, connected (timer, mute, hang up, call code, short call reference, a "Recorded" badge), ended screen with text per end reason | A snapshot test per end reason. axe-core reports no serious or critical issue. Every control can be reached and used by keyboard. Text contrast meets WCAG AA |
| P6-T7 | Translations through the existing `apps/web/lib/i18n` for English, Hausa, Yoruba, Igbo and Nigerian Pidgin | A test fails if any `/call` string is not an i18n key, or if any locale is missing a key. A native speaker reviews each language and signs it off in the PR |
| P6-T8 | Data notice: "A 5-minute call uses about 5 MB" (architecture §9), and a page weight budget | The page load transfers under 500 KB in total. The notice text matches the measured figure from P8-T7 once available |

### Phase exit

- A tester using a phone on 4G completes a call to a staging agent from the public URL alone.
- Five people who are not staff each try it unaided on their own phones. At least four complete a call. Their problems are written down in `docsplan/in-app-calling/checklists/caller-usability.md`.

---

## Phase 7 — Agent desk

**Status.** Built and tested locally on 8 December 2026 (commits `cbe1545b`, `ca1822f1`, `d147d60c`, `3661e5ef`, `9c9da8b2`, `09c1cb70`). P7-T13 done locally on 8 December 2026: the roster already returned `userId`; an API test now pins it, and the roster row shows Call for an agent with a login who is not suspended (checked in Chrome: Call places a direct call; rows without a login show none). Found while checking, not fixed: an LGA coordinator's dashboard scope is the LGA name ("Agege"), and the roster sends it as `state=`, so the roster is empty for that user. Not exited: the exit needs the internal trial, the PSTN regression checklist on staging and the call-centre lead's review.

- **Done and checked.**
  - T1, T2: one desk socket per agent (`auth.desk`); a newer tab takes over unless a call is live; the in-app dock never gets desk rings. `calls-desk.spec.ts`, `desk.test.ts`.
  - T3–T5, T8: the desk bar (Ready switch, ring with "Web call — recorded", call panel with the code, mute, quality dot, wrap-up, report form, help text). `desk-browser.e2e-spec.ts` in Chrome: the ring shows within 3 s and goes within 1 s of the caller leaving, the codes match, and mute takes the caller's received level to about 0.
  - T6: `lib/calls/lineArbiter.ts`. While a web call rings or is live (desk or dock) the softphone answers a PSTN ring with 486; the softphone's busy/free goes to the server as `agent:pstn`, and a waiting web call is routed as soon as the phone call ends. Unit tests, and a server test that a desk on the phone gets no web call and rings at once on free.
  - T9: `lib/calls/recorder.ts`, started by the desk at `connected`. Browser test: uploads blocked for 12 s mid-call still give a `complete`, two-channel file of the call's length ± 2 s, the caller heard on the left throughout and the agent's channel quiet after mute.
  - T10: chunk, complete and playback endpoints; `complete` vs `partial` vs `failed`; the sweep joins at the 10-minute deadline; playback audited. `calls-recording.spec.ts`.
  - D-21 (8 December 2026, `d4355eb7`, `86464a84`): T11 the callee records a direct call (browser test: a direct call between two colleagues off each other's line gives a `complete` recording); T12 the floating Calls button and panel (search, reporting line pinned, favourites, recents, command centre) and a Call button in user management. API tests for the directory, recents and batch presence.
  - A bug found by T9: browsers report fractional RTT and `rtt_ms` is an integer, so one sample failed the whole record write (no record, no history, no recording join; the sweep retried forever). Fixed in `3661e5ef` by rounding.
- **Not yet checked.**
  - T6 on staging with Asterisk (the next agent rings on 486). Needs staging; add to the PSTN regression checklist. Note: a PSTN ring on the shared identity still marks every ringing agent `pstn_busy` briefly, as the HTTP report already did.
  - T7: the desk chunk loads only with `NEXT_PUBLIC_CALLS_DESK` and `canTakeWebCalls`; the dock only with `NEXT_PUBLIC_CALLS_IN_APP`. The main bundle takes only `access.ts` and `lineArbiter.ts`, neither with imports. The Playwright network log was not run. Conflict: under D-20 the dock is for everyone on a reporting line, polling agents included, so "a polling agent opens no `/calls` socket" holds only while the in-app flag is off. Owner to decide.
  - T8: the call-centre lead has not reviewed the help text. "Extend" in wrap-up is Not ready (report).
  - T9: the 5-minute call, uploads blocked for 60 s, killing the tab at 2:30 (`partial` ≥ 2:20) and the ICE-restart gap were not run; the server side of a dead tab is covered by `calls-recording.spec.ts`. Run them for desk calls and for direct calls (T11).
  - A direct call from a phone on 4G against staging (T11, T12); the device matrix itself is P11-T2.
  - T13 and T14 are not started.
  - T10: encryption at rest only with `CALLS_RECORDING_SSE` on S3/MinIO; the local store (`CALLS_RECORDING_DIR`) is not encrypted. Not recorded in `baseline/infra.md`. Must be on before production (readiness gate item 4). Transcription is not queued (Phase 9).

**Outcome.** Call-centre agents can go Ready, receive and answer web calls in the dashboard, file a report, and never hold a web call and a phone call at once. Every connected web call is recorded in the agent's browser and stored in the data centre, without the agent having to do anything.

**Entry.** Phases 3, 4 and 5 have exited.

**Implements.** D-02, D-08, D-10, architecture §12.

### Tasks

| ID | Task | Task validation |
|---|---|---|
| P7-T1 | `webCallStore` and agent signalling. A Ready / Not ready switch in the AppShell header, only for users who can take web calls, with the line state and reason | The switch does not render for other roles (component test). After a page reload, the switch shows the server's line state |
| P7-T2 | One active desk per agent. The newest tab owns the `/calls` agent socket. Older tabs show "Web calls are active in another tab" | With two tabs, only the newest rings. Closing it does not silently pass calls to the old tab: the line goes `offline` until the agent presses Ready again |
| P7-T3 | `WebCallRing` modal: ringtone, caller first name and reason, time waited, countdown, Answer and Decline, labelled "Web call — recorded" and visually different from the PSTN ring. Withdrawn calls close it | In Playwright the modal appears within 1 s of `call:incoming` and closes within 1 s of `call:withdrawn`. The label text is present |
| P7-T4 | In-call panel: timer, mute, hang up, call code, a quality indicator from the last stats sample, and "File report", which opens the existing call-log form with channel web and the call id | Mute drives the remote side's measured `audioLevel` to about 0. The report saves with the `webrtc_call_id` link and appears in the agent's existing logs |
| P7-T5 | Wrap-up: 15-second countdown, Done and Extend | Line returns to `ready` after 15 s or on Done. The recording upload (P7-T9) keeps going during wrap-up and after the agent goes Ready |
| P7-T6 | `lineArbiter.ts`: SIP 486 for a PSTN ring during a web call, and `agent:pstn {busy | free}` around every JsSIP call | On staging with Asterisk: while agent A is on a web call, a phone call to the DID rings agent B and not A. While A is on a phone call, a web call goes to B. Both cases are in the PSTN regression checklist from P2 |
| P7-T7 | Load the web-call code only for users who can take web calls or see the board | A polling-agent session opens no `/calls` socket and downloads no `lib/calls` chunk (Playwright network log) |
| P7-T8 | Agent help text: what the call code is for, that web calls are recorded and transcribed and that the agent should not close the tab until the upload indicator clears, Ready etiquette and what RONA means | The call-centre lead reviews and approves the text in the PR |
| P7-T9 | `apps/web/lib/calls/recorder.ts`. Starts at `connected` and runs to the end, across ICE restarts. Two channels through a `ChannelMergerNode` (caller left, agent right). `MediaRecorder` Opus WebM at 48 kbit/s with a 10-second `timeslice`. Each chunk is uploaded with a sequence number and retried with backoff, with up to 5 minutes of chunks held in memory. No pause or stop control. A "Recorded" indicator, and an upload indicator that stays on until the last chunk is accepted. The phone desk's `CallRecorder` is not changed | A 5-minute Playwright call produces a file 5:00 ± 2 s long. Channel analysis finds the caller's test audio on the left and the agent's on the right. Uploads blocked for 60 s mid-call, then unblocked, still give a complete file. Killing the agent tab at 2:30 gives a `partial` recording of at least 2:20. An ICE restart leaves no gap over 1 s |
| P7-T10 | Server side of recording: `POST /api/calls/:id/recording/chunks/:seq`, `POST /api/calls/:id/recording/complete`, `GET /api/calls/:id/recording` (architecture §5.1, §7.6). Chunks are accepted only from the assigned agent's session, at most 1 MB each, until 10 minutes after the call ends. On complete, or at that deadline, the chunks are joined in order into one object in the recordings bucket, its SHA-256 and size are stored, `recording_status` is set, the `call_history` recording columns are filled, and transcription is queued (P9). Playback streams through the API, never through a presigned URL, and is audited | Chunks from another agent, outside the window or over 1 MB are rejected. A repeated sequence number is accepted once. A missing sequence gives `partial`. The stored object's SHA-256 matches the record. An agent can play their own call and gets 403 on another agent's. A supervisor and the DPO can play both. Each play writes `calls.recording.played`. The object is encrypted at rest: `mc stat` shows server-side encryption, or the MinIO volume is on an encrypted disk, recorded in `baseline/infra.md` |
| P7-T11 | (D-21) Direct calls are recorded by the callee's browser with the same recorder and endpoints as T9 and T10; the in-app client warns before the tab closes mid-upload; the call card says the call is recorded | Browser test: a direct call between two users off each other's reporting line ends with a `complete` recording owned by the callee. The T9 checks (5-minute call, 60 s upload outage, tab killed, ICE-restart gap) pass for a direct call too |
| P7-T12 | (D-21) One floating Calls button on every page of the signed-in app: search (name, role, email), the reporting line pinned first, favourites, recent calls, the command centre; presence for people off the line read in one batch every 15 s while open. `CallPersonButton` places a call from anywhere through the panel | Unit tests for search, recents, favourites and batch presence; API tests for `/api/calls/directory`, `/people`, `/recents`, `/presence?ids=`. The button and panel render for a coordinator (checked in Chrome). A field agent may use the reads (interceptor allowlist) |
| P7-T13 | A Call button on the field-agent roster. The roster API returns each agent's login `user_id` (null when the agent has no login), and the row shows `CallPersonButton` only when it is set | A roster row with a login shows Call and places a direct call to that user; a row without one shows no button. Field agents still see only their own unit |
| P7-T14 | Favourites on the server: decide whether to keep them in the browser (today, per user, lost on another device) or store them per user in the API | The decision is recorded in `01-decisions.md` D-21. If moved: favourites follow the user to a second browser, and the device list is imported once |

### Phase exit

- Internal trial: staff call the desk and each other from the app (D-21) for one week or 50 calls, whichever comes later. No agent line is left stuck. Every problem is fixed or recorded with a reason to defer.
- At least 98% of the trial's connected calls have a `complete` recording, and the rest are `partial` with a known cause.
- The PSTN regression checklist passes again.

---

## Phase 8 — Quality and monitoring

**Status.** Started locally 8 December 2026, on branch `feat/webrtc-calls-p2-state`.
- **P8-T2 done** (`a5b01169`): `apps/api/src/calls/mos.ts`, table tests. The perfect-line value is 4.40 with the formula's 20 ms codec delay (the table said 4.41).
- **P8-T1 done** (`4e4163b6`): the server scores every sample (never the browser), stores it, keeps the latest per side on the live call, and the record's summary matches a reference computation on 30 samples per side. A stranger's sample is refused.
- **P8-T4 done** (`0796807c`): the §11 metrics on the calls service's `/metrics` and the API's `/api/calls/metrics` (404 without `CALLS_METRICS_TOKEN`). Counted once, where each change is applied. Alert label sets start at 0. `calls_precall_failures_total` is gone with the public page (D-21). `calls_sessions_refused_total` reasons are now `disabled`, `redis`, `queue_full`.
- **P8-T6 done** (`0796807c`): Call Centre > Live agents shows "Web calls, live" to the board's users: each call's latest MOS, ladder step, relay protocol and loss per side, refreshed every 5 s. Checked in Chrome on a live call between two browsers.
- **P8-T5 written, not yet run** (`fb1ceb30`): seven alerts in `deploy/prometheus/alert.rules.yml`, 11 cases in `calls.rules.test.yml`, and a CI job running promtool from the official image. Not run locally (no Docker or promtool on the dev machine). The validation is the CI run. `CallsTranscriptionBacklog` was added in P9-T7 (`6049616a`). The `calls` and `turn` scrape jobs are in `prometheus.yml`, commented out until calls run in production.
- **Left:** P8-T3 (MOS calibration: 20 calls, 5 listeners) and P8-T7 (cost report from coturn's counters) need people or coturn on staging; the phase exit needs staging.

**Outcome.** Every call has a quality record and estimated MOS. Prometheus has the call metrics and coturn's. Alerts fire on real failure, and there is a measured bytes-per-minute figure for the budget.

**Entry.** Phase 5 has exited for T1–T4. Phase 7 has exited for T6.

**Implements.** D-13, D-16, D-17, architecture §8.3, §11.

### Tasks

| ID | Task | Task validation |
|---|---|---|
| P8-T1 | `CallQualityService`: validate `call:stats`, store samples, keep a running summary on the call, write `mos_avg`, `mos_min`, `loss_max_pct`, `jitter_max_ms`, `rtt_avg_ms` and `relay_protocol` at the end | A sample from a socket that is not a party to the call is rejected. A call with 30 samples per side ends with a summary equal to a reference computation |
| P8-T2 | `mos.ts` from architecture §8.3 | Table test: (RTT 0, jitter 0, loss 0) → 4.40 (the formula with its 20 ms codec delay; 4.41 was without it). (100, 10, 1%) → 4.25 ± 0.02. (100, 10, 3%) → 3.95 ± 0.03. The result is always within [1, 4.5] |
| P8-T3 | Calibrate `CALLS_MOS_IE` and `CALLS_MOS_BPL`: 20 test calls at 0, 1, 3, 5 and 10% loss. Five listeners rate each call from 1 to 5. Fit both constants | The mean absolute error between estimated and panel MOS is ≤ 0.4. Constants and data are in `docsplan/in-app-calling/baseline/mos-calibration.md` |
| P8-T4 | Metrics from architecture §11 in `calls.metrics.ts`, on the existing `/metrics` | `/metrics` lists every metric. A single test call moves `calls_started_total`, `calls_ended_total`, `calls_connect_seconds` and `calls_mos` |
| P8-T5 | Alert rules from architecture §11 in `deploy/prometheus/alert.rules.yml`, with `promtool test rules` cases | `promtool check rules` and `promtool test rules` pass in CI |
| P8-T6 | Supervisor board shows each live call's latest MOS, ladder step and relay protocol | Values on the board match the last sample within 10 s |
| P8-T7 | Daily cost report: calls, connected minutes, bytes relayed from coturn's counters, bytes per call-minute (D-16) | `docsplan/scripts/calls_cost_report.py` prints the figures for a day. On a staged 10-call run, bytes per minute is within 25% of architecture §9 or the difference is explained |

### Phase exit

- Stopping coturn on staging raises `CallsTurnDown` within 2 minutes. Stopping Redis raises `CallsRefusingRedis` on the next attempted call.
- Every staged call has a quality summary.
- MOS calibration is recorded.

---

## Phase 9 — Transcription inside the data centre

**Status.** Built locally 9 December 2026, on branch `feat/webrtc-calls-p2-state`. Not exited: T4 needs native-speaker recordings, T5 needs the P0-T8 host, T6 needs the owner's agreement, and T1's container checks need Docker.

- **P9-T1 built and tested locally** (`23b203c0`), not exited. `apps/stt-service/` runs faster-whisper 1.2.1 (`small`, int8, CPU) under Python 3.12, managed by uv with a frozen `uv.lock`. A stereo recording is split into caller (left) and agent (right), and the segments are merged in time order. A mono file is labelled `mixed`. `POST /transcribe?language=` and `GET /health` are served. The model loads from local files only (`HF_HUB_OFFLINE=1`), and the service refuses to start without it. Logs hold sizes and timings, never transcript text. `scripts/download_model.py` pins the model revision (`536b0662…`) and records the SHA-256 of `model.bin`. There are 13 tests, including a run on the real model with networking blocked. On the dev laptop (2-core i5), 11.3 s of audio took 8.8 s, a real-time factor of about 0.8. Audio is decoded with PyAV, not with faster-whisper's own decoder, which breaks on PyAV 15 and later. onnxruntime is pinned to 1.23.2, the last release with Intel-Mac wheels.
- **Not checked yet (no Docker on the dev machine):** the image build, the internal-network check (`deploy/stt/docker-compose.stt.yml`, `internal: true`) and the CPU limit shown by `docker inspect`. The CI job `stt-service` runs the unit tests only. The real-model tests skip on CI because they need the model and macOS `say`.
- **P9-T2 done locally** (`bd963c9a`, `160399a4`). `src/transcription/` has `TranscriptionProvider` with `local` (stt-service) and `openai` (the Whisper call, moved out of `CallCenterService`). `TRANSCRIPTION_PROVIDER` picks the phone desk's provider (default `openai`). Web calls always use `local`. stt-service has a new `channels=mixed` option, so a phone-desk file is read as one track. 15 provider tests run with mocked HTTP. One test sets `TRANSCRIPTION_PROVIDER=openai` and shows a web-call recording still goes only to stt-service. Four phone-desk tests cover both providers. The existing guard tests still pass. Migration 061 adds `call_history.transcript_language` and transcript columns on `webrtc_calls`, because direct calls have no `call_history` row. It has been run on the local dev database.
- **P9-T3 done locally** (`59f101e2`, `13297ac8`, `254db06e`):
  - **Queue.** BullMQ `calls-transcribe`, one job per call, 3 tries with exponential backoff from 1 minute, concurrency `STT_CONCURRENCY`. A recording is queued when it is joined.
  - **Output.** The transcript is written as `Caller:` and `Agent:` lines to `webrtc_calls` and to `call_history`, where `transcribed_by` reads "Machine transcript, stt-service (small)".
  - **Change from the task text.** If stt-service is unreachable, the job goes back to the queue without using a try, and the queue waits 30 s before trying again. With "3 retries" alone, a 70-minute outage would have failed every job.
  - **Immediate failure.** A 4xx from stt-service, a missing recording or a hash mismatch marks the job `failed` at once.
  - **Retry.** `POST /api/calls/:id/transcript/retry` is for supervisors and the DPO, and is audited.
  - **Off switch.** An empty `STT_SERVICE_URL` switches transcription off.
  - **Tests.** 6 queue tests against a fake stt-service: hands-off completion, an outage that finishes after the service is back without using a try, the third failure showing the error, then a retry, an unreadable file, a hash mismatch, and the off switch. An opt-in run against the real model (`calls-transcription.e2e-stt.spec.ts`) transcribed 8.7 s of stereo audio correctly, Caller and Agent, in 24.7 s on the dev laptop.
  - **UI.** In call history, a web call plays through `/api/calls`. Its transcript is headed "Machine transcript (en)". Pending calls have no button, and a failed one shows the error plus Retry STT for supervisors. Logic is in `lib/calls/transcript.ts`, with 6 tests. Not yet checked in a browser: the web and API dev servers were not running.
- **P9-T4 tooling done; the measurement needs people.**
  - **Warning.** History rows carry `transcriptLowAccuracy`: a transcript in a language outside `STT_RELIABLE_LANGUAGES` shows "Low accuracy: listen to the recording" (web test). Until the list is set, every web-call transcript shows the warning. An OpenAI phone-desk transcript has no language and shows no warning, as before.
  - **Tools.** `apps/stt-service/scripts/score_accuracy.py` scores recorded scripted calls by WER and prints the report and the list value. `stt/wer.py` keeps tone marks, including combining ones; this was a bug, found by its test.
  - **Risk for the owner.** Whisper has no Igbo (`ig`) and no Nigerian Pidgin (`pcm`). Igbo cannot pass with any Whisper model. Pidgin calls are labelled `en`, so if English is listed as reliable, Pidgin transcripts show no warning whatever their accuracy. The report flags both.
- **P9-T5 tooling done; the run needs the P0-T8 host.** `scripts/measure_capacity.py` sends N recordings at `STT_CONCURRENCY` and reports the real-time factor and drain time. On the dev laptop (2 cores, nothing else running) the real-time factor was 1.9 with language detection on both sides. The 0.8 measured in T1 used an English hint. A 2-core host would not drain 100 minutes of audio in 60 minutes.
- **P9-T6 code-complete, not switched.** `TRANSCRIPTION_PROVIDER=local` moves the phone desk to stt-service, tested with mocked HTTP. The setting stays `openai` until the owner agrees (D-19). Nothing is recorded in `01-decisions.md` yet.
- **P9-T7 done locally, alert not yet run** (`59f101e2`, `6049616a`):
  - **Metrics.** The four metrics are on `/api/calls/metrics`, checked in the queue tests.
  - **Alert.** `CallsTranscriptionBacklog` is `max(transcription_oldest_seconds) > 3600` for 15 minutes. The two promtool cases (fires at minute 76; a queue that drains first does not fire) run in CI only.
  - **Note on the exit check.** "Stopping stt-service for 70 minutes fires it" is true only if a job was already waiting when the outage began. The alert fires 75 minutes after the oldest job was queued.

**Outcome.** A speech-to-text service with no internet access transcribes web-call recordings, and, once switched, phone-desk recordings too. Accuracy is measured per language, and transcription never slows live calls.

**Entry.** P0-T8 is done for T1 and T5. Phase 7 has exited for T3 and T4.

**Implements.** D-10, D-14, D-19, architecture §2, §7.6, §11.

### Tasks

| ID | Task | Task validation |
|---|---|---|
| P9-T1 | `apps/stt-service/`: faster-whisper on CPU, model from `STT_MODEL` (default `small`, int8), weights copied into the image at build time. `POST /transcribe` takes audio and a language hint and returns segments with channel (caller or agent), start and end times. `GET /health`. In Compose it runs on an internal network with no route out, and has a CPU limit of `STT_CPU_LIMIT` | The container transcribes a sample file with networking to the internet blocked (Compose `internal: true`). An outbound request from inside it fails. `docker inspect` shows the CPU limit. The image build does not download anything at container start |
| P9-T2 | `TranscriptionProvider` in `apps/api/src/transcription/`, with `local` (the service above) and `openai` (the existing Whisper call, moved out of `CallCenterService.transcribeRecording`). `TRANSCRIPTION_PROVIDER` picks one for the phone desk. Web calls always use `local`, whatever the setting | Unit tests for both providers with mocked HTTP. A test with `TRANSCRIPTION_PROVIDER=openai` shows a web-call recording still goes to `local`, and no request reaches `api.openai.com`. The existing phone-desk transcribe tests still pass |
| P9-T3 | BullMQ queue `calls-transcribe`, concurrency `STT_CONCURRENCY` (default 1), 3 retries with backoff. A web-call recording is queued when it completes (P7-T10). The transcript is written to `call_history.transcript` as lines labelled Caller and Agent, with `transcript_status`, and labelled machine-made in the UI | A completed recording reaches `transcript_status = ready` without anyone pressing a button. A service outage leaves jobs pending and they finish after it comes back. A failed job after 3 tries is `failed` with the error and is visible in the UI |
| P9-T4 | Accuracy per language. Record 10 scripted calls each in English, Nigerian Pidgin, Hausa, Yoruba and Igbo with native speakers. Score word error rate (WER) against the script. Set `STT_RELIABLE_LANGUAGES` to the languages under 35% WER. Transcripts in other languages show "Low accuracy: listen to the recording" | `baseline/stt-accuracy.md` has the WER per language, the model and the settings. The UI test shows the warning for a language outside the list. If a bigger model is chosen to pass more languages, T5 is re-run |
| P9-T5 | Capacity. Measure the real-time factor on the P0-T8 host. Run 20 five-minute recordings through the queue while a 20-call test runs on the API and coturn host | All 20 are transcribed within 60 minutes. The call test's connect times and MOS are no worse than without transcription running. `baseline/stt-capacity.md` records the real-time factor and the queue drain time |
| P9-T6 | Switch the phone desk to `TRANSCRIPTION_PROVIDER=local` once the owner agrees (D-19). Until then the setting stays `openai`, and the DPO brief records the cross-border transfer | With `local` set, a phone-desk transcription completes and no request reaches `api.openai.com` (network egress log). The owner's agreement, or refusal, is recorded in `01-decisions.md` D-19 |
| P9-T7 | Metrics and alerts: `transcription_queue_waiting`, `transcription_oldest_seconds`, `transcription_duration_seconds{language}`, `transcription_failures_total`. Alert `CallsTranscriptionBacklog` when the oldest waiting job is over 60 minutes for 15 minutes | `promtool test rules` covers the alert. Stopping `stt-service` for 70 minutes with jobs waiting fires it |

### Phase exit

- Every recording from the Phase 7 trial is transcribed, with nothing leaving the data centre.
- Accuracy per language is recorded and the low-accuracy warning is live.
- The capacity test (P9-T5) passes.
- The phone-desk decision (P9-T6) is recorded either way.

---

## Phase 10 — Records, retention and the NDPA

**Status.** Built locally 9 December 2026, on branch `feat/webrtc-calls-p2-state` (commits `c70e5b14`, `449ee7f1`). Done locally: the retention job (daily, Redis lock and per-day claim, keeps calls linked to an incident or evidence), DPO export and erase (audited), the records list for supervisors and the DPO with the agent filter, the versioned recording notice served by `/api/calls/config` and shown in the Calls panel, and the privacy test (no caller IP in any table or log). Tests: `calls-records-retention.spec.ts` (6), `calls-privacy.spec.ts` (2), web `records.test.ts`. Not exited: the DPO has not signed the notice (`dpoSignedOff: false`) or the DPIA (draft 0.2, checked against the code on 9 December).

**D-21 changes (8 December 2026).** There is no public caller. T1 becomes the staff notice that every call is recorded, including person-to-person calls, and the DPO's sign-off on recording them and on who may play them back. T2 applies only where an IP is still hashed: signed-in callers keep no IP on the call record. T3–T5 and T7 cover direct calls and their recordings too.

**Outcome.** The data rules in D-14 are enforced by code and tested, including recordings and transcripts. The DPO has export and erase tools, and the DPIA is signed.

**Entry.** Phase 2 has exited for T2–T5. Phase 7 has exited for T3, T4 and T7.

**Implements.** D-10, D-14, D-19.

### Tasks

| ID | Task | Task validation |
|---|---|---|
| P10-T1 | DPO sets the lawful basis for the call records and for the recordings, and the final privacy notice. The notice is stored as a versioned file, and its version is served by `/api/calls/config` | The served version equals the file's version. The notice states that calls are recorded and transcribed. The DPO's sign-off is recorded in the PR |
| P10-T2 | IP HMAC with two keys (current and previous) from `CALLS_IP_HMAC_KEYS`, rotated every 30 days, with a runbook step | The same IP under one key gives the same hash, and a different hash after rotation. A test of a full call checks that the caller IP is not in any Postgres column (search of a database dump) |
| P10-T3 | `CallRetentionJob`, daily, under a Redis lock: delete `webrtc_calls` past `retain_until` (cascading to events and quality) with their `call_history` projections. Delete recording objects past `recording_retain_until` (`CALLS_RECORDING_RETENTION_DAYS`, default 90), unless the call is linked to an incident or evidence item, which then sets the retention. Delete quality samples older than `CALLS_QUALITY_RETENTION_DAYS` | A test with rows at 364 and 366 days deletes only the second. A recording at 91 days is deleted from MinIO, and its `call_history` key and SHA-256 are cleared while the transcript stays. A 91-day recording linked to an incident is kept. A second run deletes nothing. The job runs on one instance when two are up |
| P10-T4 | DPO export and erase endpoints (architecture §5.1), audited | Export returns the call, its events, its samples, the recording file and the transcript. Erase removes the rows in all four tables and the recording object, and writes `calls.record.erased`. Non-DPO roles get 403 |
| P10-T5 | Log review | A test runs a call with a known caller name and IP, captures the API and `stt-service` logs, and finds neither of them, no transcript text, and no `a=fingerprint` or `candidate:` line |
| P10-T6 | DPIA finalised and signed | The signed DPIA is in `docsplan/in-app-calling/compliance/`. It matches what the code stores, checked against the `webrtc_calls` columns, the recordings bucket and the transcript fields |
| P10-T7 | Records list for supervisors and the DPO in the call-centre view, filtered by date, agent and end reason | The list matches `GET /api/calls/records`. The IP HMAC is never shown |

### Phase exit

- The DPO signs the DPIA.
- Retention is shown working on staging with records whose dates have been moved back.

---

## Phase 11 — Weak networks, real devices, pilot

**Status.** Tools only, 9 December 2026. P11-T1: `load_tests/webrtc_calls/impair.sh` applies each matrix case with `tc netem` and `iptables` on a Linux caller laptop and runs the caller harness per case (commit `ce0fab99`). Not run: it needs staging and Linux laptops. T2 to T5 need devices, the pilot group and staging.

**D-21 changes (8 December 2026).** Callers are staff in the app, not the public. The pilot (T3) is staff calling the desk and each other. T1's 443-only case and T5 no longer use the pre-call check (removed): measure calls that end `ice_failed` instead. T2 includes a direct call from a phone on 4G, and any device that kills audio is named in the staff help text, not on a caller page.

**Outcome.** Evidence that calls survive the networks and phones callers actually use, and a pilot with real callers and agents.

**Entry.** Phases 6, 7 and 8 have exited. P10-T1 is done, so the privacy notice is final.

**Implements.** D-11, D-12, D-15, D-17.

### Tasks

| ID | Task | Task validation |
|---|---|---|
| P11-T1 | Impairment matrix on staging with `tc netem` on the caller harness: loss 1, 3, 5 and 10%. Added delay 100 and 300 ms. Jitter 30 and 60 ms. Bandwidth caps 300 and 100 kbit/s. UDP blocked. Only TCP 443 allowed out | `baseline/impairment.md` has one row per case with connect time, drops, MOS and ladder step. Every call stays up for 5 minutes at 5% loss with a 300 kbit/s cap. With UDP blocked, calls connect over TCP 3478 or TLS 5349. **443-only case:** before stage 2 is live, the pre-call check fails with the network message and no call is created. Once stage 2 is live, on the second IP or on staging through the nginx fallback, calls connect through `turns:` on 443 |
| P11-T2 | Real-device run: callers on Tecno, Infinix, itel and a Samsung A-series phone, with Chrome and Opera. A Wi-Fi to 4G switch during a call. The caller switches to another app for 60 s during a call | `baseline/devices.md` records each result. The network switch recovers with an ICE restart within 10 s. Background behaviour is recorded per device, and any device that kills audio is named on the caller page's help text |
| P11-T3 | Pilot: 5 agents, an unlisted URL shared with a test group, at least 100 calls | Drop rate under 2%. Connect time p95 ≤ 3 s. Ring delay p95 ≤ 1 s. Missed and abandoned rates recorded. At least 98% of connected calls have a complete recording and a transcript. Agent and caller feedback written up |
| P11-T4 | Close or defer every pilot finding | Each finding in the pilot report is fixed (linked PR) or deferred with a reason and an owner |
| P11-T5 | Stage 2 decision (D-05). From the pilot, work out the share of pre-call checks that failed with `kind="turn"`, leaving out callers with no network at all. If it is over 2%, or P0-T6 found a 443-only agent network, make stage 2 live before Phase 12: on the second IP if the DC has provided it, otherwise through the nginx fallback, tried on staging first | The share and the decision are recorded in `baseline/infra.md`. If stage 2 goes live, the 443-only row of P11-T1 is re-run and passes, `TURN_URLS` includes the `:443` URL, and the website still passes a smoke test after any nginx change |

### Phase exit

- Pilot thresholds in P11-T3 are met.
- The stage 2 decision (P11-T5) is recorded, and carried out if required.
- No open finding is rated as blocking by the call-centre lead.

---

## Phase 12 — 20-call acceptance test and go-live

**Status.** Started locally 9 December 2026.

- P12-T2 done locally (commits `f8cf60cd`, `e84723e8`): accounts marked `acceptance-test` are left off the call-centre roster (test against the database). `npm run acceptance:accounts -- create` makes agents, callers, a supervisor and a DPO, enrolled in TOTP, with secrets in a 0600 file outside the repo. `disable` was run and checked: 6 accounts locked, sign-in answers 401.
- P12-T1 built (commit `e84723e8`): `load_tests/webrtc_calls/`. The 2-call local dry run produced a report with every D-15 measure filled in (`acceptance/dry-run-*.md`, not committed). Findings from the dry runs:
  - With 4 browsers on the 4-core dev laptop beside the dev servers, the 1-minute load average reached 68. One call ended `ice_failed`: the agent's Answer took 14 s to reach the server. Ring and answer times were seconds long. These numbers are not valid D-15 measurements.
  - A single call with less load passed every network and recording check: server ring 152 ms, connect 564 ms, MOS 4.39, jitter ≤ 10 ms, recording 20.16 s for a 20 s call, caller left and agent right.
  - Still over target in that run: about 3.5–4 s from Call pressed to the server receiving `call:start` (the caller browser opens the microphone first), and 2.3 s from the server's ring to the agent's ring dialog. D-13 counts both in the ring delay. Re-measure on separate machines before judging; if it stays, look at opening the microphone before Call is pressed.
  - The record's `ring_delay_ms` is ring → Answer (pickup), not D-13's ring delay. The harness uses the browsers (same machine) or `queue_wait_ms`.
  - Transcripts stayed pending locally: `STT_SERVICE_URL` in the local `.env` points at port 8000, which another program uses.
- P12-T6 written: `deploy/calls/RUNBOOK.md` (commit `ce0fab99`). Not yet done by the on-call engineer on staging. Gap found: `CALLS_ENABLED` is read at start-up, so switching off restarts the calls service and live calls lose their controls. D-17 asks that switching off ends no live call; that needs a runtime switch.
- T3 to T5 and T7 need staging or production.

**D-21 changes (8 December 2026).** Go-live (T7) switches calls on for signed-in staff, not the public; no URL is published. The runbook (T6) drops caller-token rotation. The acceptance harness (T1) signs its callers in as test users.

**Outcome.** D-15 passes three times in a row on production. The runbook is tested. Calls are switched on for signed-in staff (D-21).

**Entry.** Phase 11 has exited. Phase 10 has exited.

**Implements.** D-15, D-16, D-17.

### Tasks

| ID | Task | Task validation |
|---|---|---|
| P12-T1 | Harness `load_tests/webrtc_calls/`: Playwright, 20 caller contexts with `--use-fake-device-for-media-stream --use-file-for-fake-audio-capture=speech.wav`, on laptops on two mobile networks (MTN and Airtel). 20 agent contexts logged in as test agents on the office network, pressing Answer after a random 2–8 s. It collects server records and client stats into one report. It is not built on `load_tests/test_websocket_push.py` (analysis §3 item 10) | A 2-call dry run produces a report with every D-15 measure filled in |
| P12-T2 | 20 test agent accounts with a `test` marker, excluded from call-centre statistics, and a script that disables them afterwards | The accounts exist only during the test window. Their calls are excluded from agent stats (test). The disable script is run and checked |
| P12-T3 | Run the acceptance test 3 times | Each run meets every D-15 criterion. Reports in `docsplan/in-app-calling/acceptance/run-<n>.md` |
| P12-T4 | Impaired-network run (D-15, report only) | Report saved. Every call stays connected for 5 minutes with estimated MOS ≥ 3.5, or the miss is explained |
| P12-T5 | Failure drills during a 10-call run: restart one API instance, stop Redis for 30 s, stop coturn for 30 s, stop `stt-service` for 10 minutes, stop MinIO for 60 s | Observed behaviour matches architecture §6 for each. `stt-service` stop: calls unaffected, transcripts catch up afterwards. MinIO stop: the recorder holds chunks and the recordings still complete. API restart: no connected call drops. Redis stop: new calls refused, live calls keep audio. coturn stop: calls end `ice_failed` or `media_lost`, and the alert fires |
| P12-T6 | Runbook for calls: turn on and off, rotate TURN and caller-token secrets, rotate IP HMAC keys, force an agent offline, read the board, respond to each alert | The on-call engineer does each step on staging from the runbook alone |
| P12-T7 | Go-live: `CALLS_ENABLED=true` in production. The URL is published where the comms team decides. Rollback is switching the flag off | The first 24 h stay inside the D-15 and alert thresholds. Rollback has been rehearsed once on production before the URL was published |

### Phase exit

- D-15 passed three runs in a row.
- The runbook is tested.
- Calls are live for signed-in staff, with the flag, alerts and on-call in place.
- The cost per minute (D-16) is reported to the budget owner from P8-T7 data.

---

## Revision table

| Version | Date | Change |
|---|---|---|
| 1.0.0 | 7 December 2026 | First plan, from the source document and the codebase analysis at commit `4cf5d739` |
| 1.0.1 | 7 December 2026 | D-05 stage 1 / stage 2 split: P0-T4 asks for the forwards first, P0-T6 tests agent ports, P1 uses TLS on 5349, P11-T1 adds the 443-only case, and the new P11-T5 decides on stage 2 |
| 1.1.0 | 7 December 2026 | Recording and in-DC transcription (decisions 1.1.0, D-10, D-19). New Phase 9 for transcription. Old phases 9, 10 and 11 renumbered to 10, 11 and 12. New tasks P0-T8, P7-T9 and P7-T10. Recording-related checks added to P2, P6, P7, P10, P11 and P12 |
| 1.3.0 | 7 December 2026 | D-20: new Phase 5A (calls as their own service, sized for 10,000 calls) and Phase 5B (signed-in callers, direct calls along the reporting line, presence) |
| 1.2.4 | 7 December 2026 | Phase 5 at local exit (Chrome only), with the local versions of its checks; D-20 noted |
| 1.2.3 | 7 December 2026 | Phase 4 at local exit: router, timers, RONA and declines, end paths, positions and stats, board, RONA notice, simulation exit |
| 1.2.2 | 7 December 2026 | Phase 3 at local exit: P3-T4 to P3-T8, minimal router, exit test across two instances |
| 1.2.1 | 7 December 2026 | Phase 3 progress: P3-T1, P3-T2 and P3-T3 done locally, with findings |
| 1.4.0 | 8 December 2026 | D-21, internal only: Phase 6 retired; 5B superseded in part; new P7-T11 to T14 (direct-call recording, the floating Calls panel, a roster Call button, favourites on the server); open items listed in the readiness gate; D-21 notes on P10, P11 and P12 |
| 1.2.0 | 7 December 2026 | Local-first development. Phase 0's DC and production tasks move to a new production readiness gate. A table splits each phase into local and deferred checks. P2 can start now |

When a decision changes, phases that are open re-run the tasks that cite it. Closed phases stay closed unless the change names them.
