# In-app calling — codebase analysis

**Document ID:** CC-CALL-PLAN-ANL-001
**Version:** 1.1.1
**Date:** 7 December 2026
**Source design:** `docsplan/In-app calling architecture.docx` (7 December 2026)
**Read with:** [01-decisions.md](./01-decisions.md), [02-architecture.md](./02-architecture.md), [03-implementation-plan.md](./03-implementation-plan.md)

This is what the repository already has, reviewed on 7 December 2026 at commit `4cf5d739`. It records what the in-app calling work can reuse, what it must not touch, and the defects found along the way. Every row names the file it came from. Where the repository and production may differ (nginx, firewall), the row says the server must be checked.

---

## 1. Summary

The command centre already makes and takes calls, but they are telephone calls. A browser softphone (JsSIP) registers to an Asterisk gateway in the same data centre, and Asterisk bridges to a Nigerian carrier SIP trunk. Media always passes through Asterisk, and every call is recorded. This is the opposite of the design in the source document: there, browsers talk to each other, a TURN server relays packets it cannot read, and nothing is recorded.

So in-app calling is a **second media path**, not an upgrade of the first. It can reuse a lot of the control plane: JWT auth, the Socket.IO gateway with its Redis adapter, presence, BullMQ, web push, the audit chain, Prometheus, and the call-centre screens and `call_history` table. It cannot reuse the media plane: Asterisk and MixMonitor must stay out of an in-app call. Web calls are recorded (decisions 1.1.0, D-10), but by a new recorder in the agent's browser with its own upload path. Transcription moves to a service inside the data centre (D-19), because today's transcription sends audio to the United States (§3 item 12).

Nothing in the repository lets a member of the public reach an agent from a web page today. There is no anonymous identity, no call queue, no ring timeout, no TURN server that a browser can reach, and no call-quality measurement.

---

## 2. What exists

### 2.1 Telephony (PSTN path)

| Fact | Where | Meaning for in-app calling |
|---|---|---|
| Asterisk (Alpine, `asterisk-opus`, `asterisk-srtp`) with PJSIP. WebSocket transport on 8088, carrier trunk UDP 5060 | `apps/telephony-gateway/Dockerfile`, `config/pjsip.conf` | Stays as is. In-app calls never touch it |
| 40 per-agent WebRTC endpoints `agent01`–`agent40` (extensions 2001–2040) plus a legacy shared `webrtc_agent` | `pjsip.conf` | Agents on the PSTN desk hold a JsSIP registration all shift. The in-app engine runs beside it in the same tab |
| Inbound PSTN calls ring **every** registered agent at once (`dial-registered-agents`, 60 s) | `config/extensions.conf` | Asterisk does not know whether an agent is busy on an in-app call. The browser has to refuse the PSTN ring while it is on an in-app call (see plan P7-T6) |
| Every inbound, outbound and robocall leg runs `MixMonitor` and posts the WAV to the API | `extensions.conf`, `scripts/post-call-recording` | Recording is the default on this path. Web calls are recorded in the agent's browser instead (D-10), never by Asterisk |
| Asterisk advertises a DNAT public VIP `41.222.211.188` for LAN `10.60.10.111`. RTP range 10000–10100 | `config/rtp.conf`, `pjsip.conf` | The same VIP and firewall are where coturn has to be published (D-05) |
| Asterisk uses Google STUN `stun.l.google.com:19302` | `config/rtp.conf` | A third-party lookup outside Nigeria. The in-app path uses only our own coturn (D-14) |
| API originates robocalls through ARI. Hangup handlers post call events to `/api/call-center/webhook/*` with `CALL_WEBHOOK_SECRET` | `asterisk-dialer.service.ts`, `call-webhook.controller.ts`, `scripts/post-call-event` | The CDR pattern (event → `call_history` row) can be reused for in-app calls, without the webhook |

### 2.2 Browser softphone

| Fact | Where | Meaning |
|---|---|---|
| `WebRTCSoftphone` singleton wraps JsSIP: register, dial, answer, hold, mute, transfer, ICE restart on `failed`, audio watchdog, Web Audio ringtones | `apps/web/lib/telephony/softphone.ts` (1,283 lines) | Ringtone, remote-audio element and ICE-restart handling are patterns to copy. The class is coupled to JsSIP sessions and cannot carry a plain `RTCPeerConnection` call |
| `iceServers: []`. The comment says browser STUN/TURN lookups delayed dialling, and that the LAN coturn `10.60.10.111` stalled ICE | `softphone.ts` lines ~70–85 | There is no TURN a browser can use today. Asterisk's public candidate works because Asterisk anchors the media. Browser-to-browser calls have no anchor, so a **public** TURN is required (D-05) |
| Git history: `d6e32466` added coturn ICE servers (7 Nov), `24767e1d` removed them (9 Nov) because the advertised address was LAN-only | `git log -- apps/web/lib/telephony` | The lesson is about the address, not about TURN. Never hand a browser a TURN URL it cannot route to. P1 tests reachability from mobile networks before any code uses it |
| `CallRecorder` mixes mic and remote tracks into a `MediaRecorder` and uploads to `/call-center/history/:id/recording` | `apps/web/lib/telephony/callRecorder.ts` | Its mixing idea is reused. Web calls get their own two-channel recorder with chunked upload (P7-T9), so this recorder and its upload path stay unchanged and cannot carry a web call |
| The global dialpad and the incoming-call toast are mounted for **every** signed-in user | `apps/web/app/components/AppShell.tsx` ~4198 | In-app ringing UI should mount only for users who can take web calls |
| Incoming-call state is a tiny Zustand store with one `incoming` slot | `apps/web/store/incomingCallStore.ts` | Needs a `channel` so a PSTN ring and a web-call ring do not overwrite each other |
| Agent call state is posted by the browser: `POST /call-center/agents/me/call-state` (`idle`/`ringing`/`in-call`) | `apps/web/store/callCenterStore.ts` line ~498 | The server already has a notion of "agent is busy". It is stored badly (next table) |

### 2.3 API control plane

| Fact | Where | Meaning |
|---|---|---|
| NestJS 11, TypeORM 0.3 on Postgres 16, 63 migrations, Jest | `apps/api/package.json`, `src/migrations/` | New tables go in as numbered migrations (next free prefix `1700000000056`) |
| Socket.IO gateway, namespace `/realtime`. JWT from `auth.token`, `Authorization` or the `es360_access_token` cookie. Every non-PU role is auto-joined to the `dashboard` room | `src/realtime/realtime.gateway.ts` | Anonymous callers must never reach this namespace: they would receive the dashboard feed. In-app signalling gets its own namespace with its own token audience (D-06) |
| Socket.IO Redis adapter. If Redis is unreachable at boot it **falls back to in-memory silently** | `src/realtime/redis-io.adapter.ts` | With more than one API instance, a silent fallback splits callers and agents across instances that cannot see each other. The calls service must refuse new calls when Redis is down (D-06) |
| `RealtimeService` is an in-process `EventEmitter2` | `src/realtime/realtime.service.ts` | Fine for fan-out inside one instance only. Call routing cannot rely on it |
| Presence: per-user socket hash, heartbeats, idle, Online/Away/Offline, `user_sessions` table, Redis or memory store, a swept timeout with a Redis lock | `src/presence/*` | Reused as the base signal for "agent is reachable". Not enough on its own: online is not the same as ready to take a call |
| **Agent call state lives in `CallAgentsService.callStates`, a `Map` in process memory**, with a 2-minute TTL | `src/call-center/call-agents.service.ts` | Lost on restart, invisible to other instances. Routing would offer calls to busy agents. P2 moves the agent line to Redis |
| BullMQ 6 and `@nestjs/bullmq` are dependencies. Notifications already use a queue and a worker | `package.json`, `src/notifications/notification-delivery.queue.ts` | Ring timeouts and queue-wait timeouts become delayed BullMQ jobs, so they survive a restart (D-09) |
| Web push with VAPID, push subscriptions table, service worker handles `push` and `notificationclick` | `src/notifications/push-*.ts`, `apps/web/app/sw.ts` | Useful for "web call missed while you were away". Not good enough to wake a closed tab inside a 30 s ring (D-08) |
| `@nestjs/throttler` guards exist for sign-in, refresh, OCR and turnout. There is no global throttler | `src/auth/*throttler*.ts`, `src/ocr/guards/user-throttler.guard.ts` | The public caller endpoints need their own IP-keyed limits (P3) |
| `prom-client` is installed. Prometheus scrapes `api:4000` and OCR metrics | `deploy/prometheus/prometheus.yml`, `src/ocr/metrics/ocr-metrics.service.ts` | Call metrics are added the same way (P8) |
| Hash-chained audit with an outbox | `src/audit/*` | Call lifecycle events that matter for accountability (answer, decline, end, DPO erase) go through it |
| Helmet CSP on the API, a separate CSP in `next.config.mjs`. `Permissions-Policy` already allows `microphone=(self)` | `src/main.ts`, `apps/web/next.config.mjs` | No header change is needed for the microphone. CSP `connect-src` already allows `wss:` |
| Production start-up refuses weak `JWT_SECRET`, `DB_PASSWORD`, `MFA_ENCRYPTION_KEY` | `src/main.ts` | The same check is extended to the TURN secret and the caller-token secret (P1, P3) |

### 2.4 Data

| Table | What it holds | Use |
|---|---|---|
| `call_history` | One row per PSTN call: numbers, direction, `answered`/`missed`/`busy`/`failed`, duration, operator, recording keys, transcript | The existing call-centre screens and agent stats read it. In-app calls write a projection row with `channel = 'webrtc'` so the screens show them (D-14) |
| `call_logs` | Operator's report on a call (category, desk, notes) | Reused unchanged. An agent files a report for a web call exactly as for a phone call |
| `users.sip_agent_slot` | Unique slot 1–40 per user, never released | Not used by in-app calling |
| `user_sessions` | Presence sessions | Read by agent stats |

There is no retention job for `call_history` or for recordings. The only scheduled purge is the optional `pg_cron` SQL for `osint_raw_data` (`src/migrations/007_pg_cron_purge_setup.sql`).

### 2.5 Web app

| Fact | Where | Meaning |
|---|---|---|
| Next.js 15 App Router, React 19, Zustand, Tailwind v4, Serwist service worker | `apps/web/package.json` | The caller page is a new App Router route |
| `/` redirects to `/login`. Dashboard routes are guarded in the `(dashboard)` layout, not in middleware. Middleware only does canonical-host redirects | `next.config.mjs`, `middleware.ts` | A public route outside `(dashboard)` needs no middleware change |
| Marketing pages live under `(marketing)` | `apps/web/app/(marketing)/` | The caller page should not load marketing or dashboard bundles. It gets its own minimal layout |
| Socket client singleton in `lib/websocket.ts` targets `/realtime` | `apps/web/lib/websocket.ts` | The caller page uses a separate socket to `/calls` with the caller token |

### 2.6 Deployment

| Fact | Where | Meaning |
|---|---|---|
| Docker Compose on one host: postgres, redis, minio, engine, prometheus, api (4001), tts, ocr, web (3001), telephony-gateway, tailscale | `docker-compose.yml` | coturn is added here, with host networking or a published relay range |
| nginx terminates TLS on 443 for `commandcenter.com.ng`. `/socket.io/` goes to the API with a 24 h read timeout | `commandcenter.com.ng.conf` | The `/calls` namespace rides the existing `/socket.io/` location, so nginx needs no new location for signalling |
| A k8s manifest with `replicas: 3` exists, but production deploys go through Compose and a GitOps repo | `deploy/k8s/deployment.yaml`, `.github/workflows/*` | Design for several API instances anyway: state in Redis, timers in BullMQ |
| CI builds and pushes images per changed service, then updates the deploy repo | `.github/workflows/build-and-push.yml` | A new `turn` service needs a matrix entry |

---

## 3. Defects and risks found

These are pre-existing. Items 1–4 are security issues that should get their own ticket whether or not in-app calling goes ahead. The plan only fixes what blocks it (items 5–9).

| # | Finding | Where | Severity | Handled by |
|---|---|---|---|---|
| 1 | Carrier SIP password and the shared agent SIP password are committed in plain text. Compose has default values for `SIP_PASSWORD` and `CALL_WEBHOOK_SECRET` | `pjsip.conf`, `docker-compose.yml` | High | Separate ticket. Recommended: rotate both, template `pjsip.conf` from env at start-up as `start-asterisk` already does for `ari.conf` |
| 2 | All 40 agent endpoints share one password. `GET /call-center/softphone-config` returns it | `call-agents.service.ts` (`SIP_AGENT_PASSWORD`) | High | Separate ticket |
| 3 | `CallCenterController` has `JwtAuthGuard` only, no role guard. Any signed-in user, a polling agent included, can call `softphone-config`, get the SIP password, and permanently take one of the 40 slots | `call-center.controller.ts`, `allocateSipSlot` | High | Separate ticket. P7 does not copy this pattern: in-app endpoints are role-gated |
| 4 | Asterisk's DTLS certificate is self-signed at image build and changes on every rebuild | `apps/telephony-gateway/Dockerfile` | Low | Not in scope. In-app calls use browser-generated DTLS certificates |
| 5 | Agent call state is an in-process `Map`. It is lost on restart and not shared between instances | `call-agents.service.ts` | Blocks routing | P2-T1 |
| 6 | The Socket.IO Redis adapter silently falls back to in-memory | `redis-io.adapter.ts` | Blocks multi-instance signalling | P3-T7 |
| 7 | No browser-reachable TURN. The last attempt advertised a LAN address | `softphone.ts`, commits `d6e32466`, `24767e1d` | Blocks calls across NAT | P0-T3, P1 |
| 8 | `rtp.conf` allows RTP ports 10000–10100. Compose and the Dockerfile publish only 10000–10050 | `rtp.conf`, `docker-compose.yml`, `Dockerfile` | Medium for PSTN audio: a call landing on 10051–10100 has no inbound audio | Note only. Fix in the PSTN ticket. It is a warning for the coturn relay range: publish exactly the range coturn uses (P1-T2) |
| 9 | The softphone connects to `wss://<host>/ws`. The committed nginx config proxies `/ws/sip` only. Production must have a different config, or the PSTN softphone would not register | `softphone.ts` ~line 433, `commandcenter.com.ng.conf` | Config drift | P0-T2 records the live nginx config before any nginx change |
| 10 | `load_tests/test_websocket_push.py` waits on an `asyncio.Event` and never opens a socket. The "100 clients, 0.052 s" result in `docs/LOAD_TEST_RESULTS.md` does not measure the gateway | `load_tests/`, `docs/LOAD_TEST_RESULTS.md` | Medium: misleading baseline | The 20-call acceptance test (P12) drives real browsers through real sockets, and its harness is not built on that file |
| 11 | A comment in `softphone.ts` names `102.164.35.206` as the advertised address. `rtp.conf` uses `41.222.211.188` | `softphone.ts`, `rtp.conf` | Low: documentation drift | P0-T2 confirms which public IP the DC owns |
| 12 | Phone-desk transcription uploads the call recording to OpenAI's Whisper API (`api.openai.com/v1/audio/transcriptions`, model `whisper-1`) in the United States. Robocall script translation also calls OpenAI | `call-center.service.ts` `transcribeRecording` (~line 2260) and ~line 1186 | High under the NDPA: callers' voices are transferred abroad | D-19 and P9-T6 move phone-desk transcription to the in-DC service. The DPO brief asks for review until then. Script translation carries no audio and is out of scope |
| 13 | The migrations cannot build a database from empty. On a new database `migration:run` stops at `CanvasserPortal1700000000055`: column `users.allowed_modules` does not exist. No migration creates it; existing databases got it from entity synchronisation. Tests build their schema with `synchronize: true`, so they don't notice. Found 7 December 2026 during P2-T4 | `src/migrations/`, `users` entity | Medium: a new server, or a restore without data, cannot be built from migrations alone | Outside this programme. Fix with a migration that adds what synchronisation added, written from a schema diff of a current database. P2-T4 is tested on a copy of an existing database and in a rolled-back transaction instead |
| 14 | `npm run lint` in `apps/api` fails: ESLint is not a dependency and there is no config. CI does not run lint | `apps/api/package.json` | Low: no lint checks at all on the API | Plan rule 2 uses `tsc --noEmit` and `npm run build` until lint is set up |
| 15 | Oversized base64 uploads (call recordings over 32 MB, result scans over 20 MB) could overflow the stack in the character regex and return 500 instead of the size message. **Fixed** in commit `6afec68f` (size checked first) | `recording-file.ts`, `scan-file.ts` | Was low: wrong error on a rare upload | Fixed |

---

## 4. What the plan reuses, adds and leaves alone

| Reuse | Add | Leave alone |
|---|---|---|
| JWT auth and `JwtAuthGuard`, `RolesGuard` | `apps/api/src/calls/` module: caller sessions, call state machine, router, signalling gateway, TURN credentials, quality ingest, retention | Asterisk, dialplan, carrier trunk, robocalls, IVR |
| Socket.IO + Redis adapter, the `/socket.io/` nginx location | `/calls` Socket.IO namespace | `/realtime` namespace and its rooms |
| Presence service (reachability signal) | Agent line state in Redis, shared with the PSTN desk | JsSIP softphone internals, except one guard that refuses a PSTN ring during a web call |
| BullMQ | Delayed jobs for ring timeout and queue wait | |
| `call_history` (including its recording and transcript columns), `call_logs`, call-centre screens | `webrtc_calls`, `webrtc_call_events`, `webrtc_call_quality` tables. `channel` column on `call_history`. Web-call recorder and upload endpoints, recordings bucket, `stt-service`, `TranscriptionProvider` | MixMonitor, the phone desk's `CallRecorder` |
| Audit chain, prom-client, Prometheus | coturn service in Compose, its config, firewall/DNAT rule | |
| Web push (missed-call notice only) | Public caller page `apps/web/app/call/`, browser call engine `apps/web/lib/calls/` | |

---

## 5. Revision table

| Version | Date | Change |
|---|---|---|
| 1.0.0 | 7 December 2026 | First analysis at commit `4cf5d739` |
| 1.1.0 | 7 December 2026 | Recording decision changed (option C). Finding 12 added: phone-desk transcription goes to OpenAI in the US |
