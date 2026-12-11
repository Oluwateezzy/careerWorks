# In-app calling — architecture

**Document ID:** CC-CALL-PLAN-ARCH-001
**Version:** 1.3.0
**Date:** 8 December 2026
**Decisions:** [01-decisions.md](./01-decisions.md)
**Current state:** [00-codebase-analysis.md](./00-codebase-analysis.md)

This describes the system once the plan in [03-implementation-plan.md](./03-implementation-plan.md) is done. Names of files, tables, events and settings are the ones the plan creates. Where a value is a setting, its default is given and the setting is listed in §13.

---

## 1. Shape

```
   Member of the public                                      Call-desk agent
   (any browser, no account)                                 (signed-in dashboard tab)
 ┌──────────────────────────┐                             ┌──────────────────────────┐
 │ /call  (Next.js, public) │                             │ AppShell + WebCallDesk   │
 │  lib/calls/engine.ts     │                             │  lib/calls/engine.ts     │
 │  RTCPeerConnection       │                             │  RTCPeerConnection       │
 └───┬───────────┬──────────┘                             └──────────┬───────────┬───┘
     │HTTPS      │WSS /socket.io  ns=/calls       ns=/calls WSS      │           │ JsSIP (unchanged)
     │           │                                                   │           │ PSTN softphone
     ▼           ▼                                                   ▼           ▼
 ┌────────────────────────── nginx :443 commandcenter.com.ng ─────────────────────────────┐
 └──────┬─────────────────────────────┬───────────────────────────────────────────────────┘
        │ /api/*                      │ /socket.io/*
        ▼                             ▼
 ┌──────────────────────────────────────────────────────────────┐      ┌──────────────────┐
 │ NestJS API  (1..n instances)                                  │      │ Asterisk         │
 │  calls/  CallerSessionController  (public, PoW, rate limits) │      │ (PSTN, unchanged)│
 │          CallsGateway  ns=/calls  (signalling)               │      └──────────────────┘
 │          CallStateService (state machine, Lua in Redis)      │
 │          CallRouter       (queue → longest-idle agent)       │
 │          CallTimersProcessor (BullMQ delayed jobs)           │
 │          TurnCredentialsService (HMAC, 15 min)               │
 │          CallQualityService (MOS), CallRecordsService (CDR)  │
 │          CallRetentionJob (daily)                            │
 └──────┬──────────────────────────────┬────────────────────────┘
        │ live state, queue, limits,   │ records, events, quality
        │ Socket.IO adapter, BullMQ    │
        ▼                              ▼
 ┌──────────────┐               ┌──────────────┐        ┌───────────────────────────────┐
 │ Redis 7      │               │ PostgreSQL 16│        │ Prometheus  (+ coturn :9641)  │
 └──────────────┘               └──────────────┘        └───────────────────────────────┘

        Media, relay-only (D-04), DTLS-SRTP end to end (D-03):

   caller browser ──UDP/TCP 3478, TLS 5349 (443 in stage 2)──► coturn ◄── same ── agent browser
                                    turn.commandcenter.com.ng  (public IP via DNAT, Abuja DC)
                                    relays ciphertext only, holds no keys

        Recording and transcription (D-10, D-19), after the call audio is decrypted in the agent's browser:

   agent browser ──chunk every 10 s, HTTPS /api/calls/:id/recording──► API ──► MinIO  sentinel360-call-recordings
                                                                        │       (encrypted at rest)
                                                                        └─ BullMQ calls-transcribe ──► stt-service
                                                                           (faster-whisper, no internet route,
                                                                            not on the API/coturn host)
                                                                                 └─► transcript → call_history
```

Signalling and media never share a server process. The API sees who is calling whom and when, and never receives live audio. coturn receives live audio and cannot read it. The only audio the system keeps is the recording the agent's browser makes and uploads (D-10), and it never leaves the data centre (D-19).

---

## 2. Components and where they live

**Two programs from one codebase (D-20, plan Phase 5A).** Web calls run in their own process, `calls-service`, started by `apps/api/src/calls-main.ts` with the root module `CallsServiceModule`. It is deployed and scaled apart from the API, from the same image. The service owns `/calls` (Socket.IO) and `/api/calls/*` (HTTP), and the reverse proxy routes those paths to it. Both programs share Postgres and Redis. The service does not load the API's auth, audit, notifications or realtime modules:

- it checks sign-ins with `StaffTokenVerifier`;
- it writes audit rows to `audit_outbox`, which the API chains;
- it asks the API to send notices through the BullMQ queue `calls-notify` (BullMQ forbids `:` and the job ids use `.`).

The API keeps `CallsCoreModule` (the Redis agent line used by the phone desk) and the `webrtc_*` migration. The paths below are under `apps/api/src/calls/` either way.

As built (Phase 5A):
- **Switch.** `CALLS_IN_API` (default `true`) keeps calls in the API. With `false` the API mounts only `CallsCoreModule`. While the API runs calls with calls enabled it renews the Redis key `calls:api-runs-calls` (30 s), and `calls-main` refuses to start while that key is fresh.
- **Address.** The service listens on `CALLS_PORT` (default 4100). Its Socket.IO path is `CALLS_SOCKET_PATH` (default `/socket.io`; the deploy files use `/calls-io`), always WebSocket only, so the proxy needs no sticky sessions. The web app finds it from `NEXT_PUBLIC_CALLS_URL` (default: the API's origin) and `NEXT_PUBLIC_CALLS_SOCKET_PATH`. A path prefix in the URL goes into the socket path, never into the namespace.
- **Sharing.** Instances share rooms through the sharded Redis adapter (Redis 7 `SPUBLISH`/`SSUBSCRIBE`, channel prefix `calls-io`).
- **Probes.** `/health` and `/metrics` (bearer `CALLS_METRICS_TOKEN`, else 404) on each instance, outside the `api` prefix.
- **Deploy files.** `deploy/calls/`: a compose override (two instances, the API switched off for calls) and nginx snippets for `/calls-io/` and `/api/calls/`. Written, not deployed.

| Component | Path | Responsibility |
|---|---|---|
| Calls module | `apps/api/src/calls/calls.module.ts` | Wires everything below. Imported by `app.module.ts`. Off when `CALLS_ENABLED=false` (it still loads, it refuses) |
| Caller session controller | `apps/api/src/calls/caller-session.controller.ts` | `GET /api/calls/config`, `POST /api/calls/challenge`, `POST /api/calls/session`. Public. IP limits |
| Proof-of-work | `apps/api/src/calls/pow.service.ts` | Issues and verifies signed challenges. Single-use (Redis `SETNX`) |
| Caller token | `apps/api/src/calls/caller-token.service.ts` | Signs and verifies the `webrtc-caller` JWT with `CALLER_TOKEN_SECRET` |
| Signalling gateway | `apps/api/src/calls/calls.gateway.ts` | Namespace `/calls`. Authenticates agents (access token) and callers (caller token). Relays SDP and ICE. Turns client events into state-machine commands |
| State machine | `apps/api/src/calls/state/call-state.ts` (pure), `call-state.service.ts` (Redis) | Pure transition table (unit-tested without Redis). Service applies transitions atomically with Lua and a version check |
| Agent line | `apps/api/src/calls/agent-line.service.ts` | One line per agent for both channels. Replaces `CallAgentsService.callStates` |
| Router | `apps/api/src/calls/engine/call-router.ts` (Lua), run by `CallEngineService.route()` | Matches queue head to the longest-idle ready agent under a Redis lock |
| Timers | `apps/api/src/calls/engine/call-timers.service.ts` | BullMQ queue `calls-timers`: ring timeout, queue wait, connect timeout, signal grace, wrap-up |
| Board | `apps/api/src/calls/board/` | `GET /api/calls/board`, `POST /api/calls/agents/:id/line`, `board:update` |
| TURN credentials | `apps/api/src/calls/turn-credentials.service.ts` | Builds `iceServers` with a 15-minute HMAC credential for one call |
| Quality | `apps/api/src/calls/call-quality.service.ts`, `mos.ts` | Validates `getStats` samples, estimates MOS, keeps the summary |
| Records | `apps/api/src/calls/call-records.service.ts` | Writes `webrtc_calls`, `webrtc_call_events`, `webrtc_call_quality`, and the `call_history` projection |
| Retention | `apps/api/src/calls/call-retention.job.ts` | Daily delete of rows past retention |
| Supervisor board | `apps/api/src/calls/calls-board.controller.ts` | `GET /api/calls/board` snapshot. Live updates over `/calls` room `calls-board` |
| Metrics | `apps/api/src/calls/calls.metrics.ts` | prom-client gauges, counters and histograms (§11) |
| Entities | `apps/api/src/calls/entities/*.entity.ts` | `WebrtcCall`, `WebrtcCallEvent`, `WebrtcCallQuality` |
| Migration | `apps/api/src/migrations/1700000000056-WebrtcCalls.ts` | The three tables and `call_history.channel`, `call_history.webrtc_call_id` |
| Browser call engine | `apps/web/lib/calls/engine.ts` | One `RTCPeerConnection`, mic, Opus SDP settings, trickle ICE, ICE restart, bitrate ladder, stats reporter, call code. Used by both caller page and agent desk |
| Signalling client | `apps/web/lib/calls/signalling.ts` | Socket.IO client to `/calls`. Typed events (§5.2). Reconnect and rejoin |
| Shared types | `apps/web/lib/calls/protocol.ts`, `apps/api/src/calls/protocol.ts` | Event names and payloads. Kept identical by a test that compares them |
| Caller page | `apps/web/app/call/page.tsx`, `apps/web/app/call/layout.tsx` | Public. Own minimal layout, no dashboard stores, no service-worker caching |
| Agent desk | `apps/web/app/components/calls/WebCallDesk.tsx`, `WebCallRing.tsx`, `ReadyToggle.tsx`, `apps/web/store/webCallStore.ts` | Ready switch, ring screen, in-call controls, wrap-up, call report shortcut |
| Line arbiter | `apps/web/lib/calls/lineArbiter.ts` | Makes the PSTN softphone and the web engine respect one agent line (§12) |
| Supervisor board UI | `apps/web/app/components/calls/WebCallBoard.tsx` | Inside the existing call-centre view |
| coturn | `apps/turn/turnserver.conf.template`, `apps/turn/Dockerfile`, `docker-compose.yml` service `turn` | Relay. Config rendered from env at start, like `start-asterisk` does for `ari.conf` |
| Recorder | `apps/web/lib/calls/recorder.ts` | Two-channel recording in the agent's browser (caller left, agent right), 10-second chunks, upload with retry (D-10) |
| Recording controller | `apps/api/src/calls/call-recording.controller.ts`, `call-recording.service.ts` | Accepts chunks from the assigned agent, joins them, stores the object in MinIO, fills `call_history` recording columns, queues transcription, streams audited playback |
| Transcription provider | `apps/api/src/transcription/` | `TranscriptionProvider` with `local` and `openai`. Web calls always use `local`. The phone desk uses `TRANSCRIPTION_PROVIDER` (D-19) |
| Transcription worker | `apps/api/src/transcription/transcription.processor.ts` | BullMQ queue `calls-transcribe`. Writes the transcript, labelled Caller and Agent, to `call_history` |
| stt-service | `apps/stt-service/`, Compose service `stt` | faster-whisper on CPU, weights built into the image, internal network only, CPU-limited |
| Load harness | `load_tests/webrtc_calls/` | Playwright scripts for the 20-call test and the impaired run |

---

## 3. Call flows

### 3.1 Happy path

```
Caller page            API (HTTP)          CallsGateway / state / router        Agent tab
    │ GET /calls/config ─►│                          │                                │
    │◄─ enabled, hours ───│                          │                                │
    │ pre-call test: mic level + TURN reachability (gather 1 relay candidate)         │
    │ POST /calls/challenge ►│                       │                                │
    │ solve PoW (~300 ms)    │                       │                                │
    │ POST /calls/session ──►│ check limits, verify  │                                │
    │◄─ callerToken, callerRef                       │                                │
    │ WSS /calls (auth: callerToken) ───────────────►│                                │
    │ call:start {reason?, name?} ──────────────────►│ create call, state=queued      │
    │                                                │ enqueue, router runs           │
    │                                                │ agent A is longest-idle ready  │
    │                                                │ line A: ready→reserved→ringing │
    │◄── call:ringing {callId, iceServers} ──────────│                                │
    │ createOffer (audio only, Opus fmtp, relay)     │                                │
    │ call:offer {sdp} ─────────────────────────────►│ hold offer in Redis (transient)│
    │ call:ice {candidate} ×n ──────────────────────►│ buffer candidates in Redis     │
    │                                                │── call:incoming {callId, offer,│
    │                                                │   candidates, caller, deadline,│
    │                                                │   iceServers} ─────────────────►│ ring UI, getUserMedia,
    │                                                │   ring-timeout job (30 s)       │ setRemoteDescription(offer)
    │                                                │                                │ agent presses Answer
    │                                                │◄─ call:answer {callId, sdp} ───│ createAnswer
    │                                                │ ringing→connecting (version ok)│
    │                                                │ cancel ring timer, start       │
    │                                                │ connect-timeout job (15 s)     │
    │◄── call:answered {sdp} ────────────────────────│                                │
    │◄─────────── call:ice (both ways, trickle) ─────┼───────────────────────────────►│
    │ ICE relay pair selected, DTLS handshake, SRTP audio flows via coturn            │
    │ call:media {flowing:true} ────────────────────►│◄── call:media {flowing:true} ──│
    │                                                │ connecting→connected           │
    │                                                │ delete transient SDP/cands     │
    │ call:stats every 10 s ────────────────────────►│◄────────── call:stats ─────────│
    │ call:hangup ──────────────────────────────────►│ connected→ended(caller_hangup) │
    │◄── call:ended {reason} ────────────────────────│── call:ended ─────────────────►│ wrap-up 15 s
    │                                                │ write webrtc_calls + call_history
    │                                                │ line A: in_call→wrap_up→ready  │
```

Timings the design is built around (D-13):

- Ring delay = `call:start` received → `call:incoming` delivered. Routing is one Lua call plus one emit. Target ≤ 1 s.
- Connect time = agent's Answer → both `call:media {flowing:true}`. The caller's offer and relay candidates already exist while the agent's phone rings, so Answer only costs `createAnswer`, one signalling round trip, the ICE checks and the DTLS handshake. Target ≤ 3 s.

### 3.2 Ring timeout and the next agent

```
ringing (agent A, attempt 1) ── ring-timeout job fires at 30 s, version matches
   │  line A → not_ready (reason: rona)   emit call:withdrawn to A
   │  call → queued at its original queue score (head of queue)
   ▼
router: agent B ready → ringing (agent B, attempt 2)
   │  the same offer and buffered candidates go to B in call:incoming
   │  (nobody applied an answer to it, so it is still valid)
   ▼
B answers → connecting …
```

If no agent is ready, the call waits at the head of the queue. The queue-wait job (`CALLS_MAX_WAIT_SECONDS`, counted from the first `call:start`) ends it as `missed`.

A timer whose call has moved on is ignored. Every job carries the `version` it was set for, and the Lua transition rejects a stale version.

### 3.3 Decline

Same as §3.2, except agent A stays `ready` and is excluded from this call's next offer. A third decline in 10 minutes sets A to `not_ready` (reason `declines`).

### 3.4 Busy and closed

`call:start` with no agent line in any state but `offline` → `call:ended {reason: no_agents}` immediately. The call record is still written. With the queue at `CALLS_MAX_QUEUE` → `call:ended {reason: queue_full}`.

### 3.5 Call waiting

While queued, the caller receives `call:position {position, waitingSeconds}` whenever the position changes, and at least every 15 seconds. Agents in the `call-agents` room receive `queue:stats {waiting, longestWaitSeconds}` when it changes, at most once a second.

### 3.6 Network change during a call

```
connected ── caller's ICE goes failed, or disconnected > 4 s
   │ caller: call:turn-refresh ─► server issues new credentials (same call id)
   │ caller: restartIce() → new offer (ice-restart) ─► call:offer {restart:true}
   │ server relays to agent (state stays connected, flag reconnecting=true)
   │ agent answers ─► call:answer {restart:true}
   │ agent: call:turn-refresh, then answers ─► call:answer {restart:true}
   │ media flows again within 10 s ─► call:media {flowing:true} ─► reconnecting=false
   │ no audio within 10 s ─► call:media {flowing:false} ─► one failed restart; the next attempt starts
   └ after 3 failed restarts ─► ended(ice_failed)
```

The caller side always drives the restart. The agent never starts one, so there is no restart glare.

The caller offers both a UDP and a TCP relay candidate. When only the UDP path breaks, Chrome moves the call to the TCP pair itself, without a restart (seen in P5: audio back over TCP 3.8 s after UDP was cut). The restart covers the case where every path broke, or a new allocation is needed.

The media watchdog is separate (D-12): no inbound audio packets for 15 s while ICE is up and no restart is running sends `call:media {flowing:false}`, which ends the call `media_lost`. It waits while ICE is down so a broken path is left to the restart, and silence does not trigger it because DTX still sends a packet every 400 ms.

### 3.7 Signalling drop during a call

The socket disconnects but media keeps flowing through coturn. The server starts a signal-grace job (20 s) for that side. If the browser reconnects and emits `call:rejoin {callId}` with the same token (caller) or same user (agent), the job is cancelled. If the job fires, the call ends as `dropped`, unless the other side's latest stats show inbound audio in the last 10 seconds. In that case the grace is extended once.

---

## 4. State machines

### 4.1 Call

```
         call:start
  (new) ───────────► queued ◄──────────────┐ ring timeout / decline
                       │ router match       │
                       ▼                    │
                    ringing ────────────────┘
                       │ call:answer (version ok)
                       ▼
                   connecting ── connect timeout 15 s ──► ended(ice_failed)
                       │ both call:media flowing
                       ▼
                   connected  (flag: reconnecting)
                       │ hangup / failure
                       ▼
                     ended   (terminal, with end_reason)
```

| From | Event | To | Side effects |
|---|---|---|---|
| — | `call:start` passes limits | `queued` | Record created. Queue-wait job set. Router runs |
| — | `call:start`, no agent on shift | `ended` | `no_agents` |
| — | `call:start`, queue full | `ended` | `queue_full` |
| `queued` | Router reserves agent | `ringing` | `attempt += 1`. Ring-timeout job. `call:ringing` to caller |
| `queued` | Queue-wait job | `ended` | `missed` |
| `queued`, `ringing` | Caller hangs up or caller grace expires | `ended` | `abandoned`. If ringing, the agent's line goes back to `ready` |
| `ringing` | Ring-timeout job | `queued` | Agent → `not_ready (rona)` |
| `ringing` | `call:decline` | `queued` | Agent excluded from this call. Decline counter |
| `ringing` | `call:answer` from the rung agent | `connecting` | Connect-timeout job. Line → `in_call` |
| `ringing` | `call:answer` from any other agent | — | Rejected: `not_your_call` |
| `connecting` | Both `call:media {flowing:true}` | `connected` | Transient SDP and candidates deleted |
| `connecting` | Connect timeout | `ended` | `ice_failed` |
| `connecting` | Hangup by caller or agent, before audio flows | `ended` | `caller_hangup` or `agent_hangup` |
| `connecting` | Signal grace expires | `ended` | `dropped` |
| `connected` | Hangup by caller or agent | `ended` | `caller_hangup` or `agent_hangup` |
| `connected` | 3 failed restarts | `ended` | `ice_failed` |
| `connected` | No inbound audio 15 s on either side | `ended` | `media_lost` |
| `connected` | Signal grace expires | `ended` | `dropped` |
| `connected` | ICE restart starts / succeeds / fails | `connected` | Sets or clears `reconnecting`. A success resets the failure count |
| any non-terminal | Abuse limit or internal error | `ended` | `rejected_limit` or `server_error` |
| any non-terminal | `CALLS_ENABLED` switched off | unchanged | New calls refused. Live calls continue |
| any non-terminal | Agent signs out or line forced `offline` | `ended` or `queued` | If `ringing`: back to `queued`. If `connecting` or `connected`: `ended (agent_hangup)` |

Implemented in `apps/api/src/calls/state/call-state.ts` (P2-T2). Any pair not in this table is rejected with `invalid_state`, and an action by an agent who is not on the call with `not_your_call`.

End reasons: `caller_hangup`, `agent_hangup`, `missed`, `abandoned`, `no_agents`, `queue_full`, `ice_failed`, `media_lost`, `dropped`, `rejected_limit`, `server_error`. Drops (D-13) are `ice_failed`, `media_lost` and `dropped` after `connected`.

### 4.2 Agent line

```
 offline ──Ready──► ready ◄──────────────────────────────┐
    ▲                │ router reserves                     │ wrap-up done / 15 s
    │                ▼                                     │
    │            reserved ──► ringing ──answer──► in_call ──hangup──► wrap_up
    │                │            │ timeout                     
    │                │            └──────────► not_ready (rona)
    │                └ (reservation not delivered in 2 s) ─► ready
    │
 any ─ socket gone + presence offline ─► offline
 ready ⇄ not_ready (agent switch, with reason: break, report, training)
 ready ─ PSTN softphone rings or connects ─► pstn_busy ─ PSTN call ends ─► ready
```

Implemented in `apps/api/src/calls/line/agent-line.ts` and `agent-line.service.ts` (P2-T1). Details settled there:

- `pstn_busy` can be entered from `offline`, `ready`, `not_ready` and `wrap_up`, because most phone-desk agents never press Ready for web calls. It is refused while `reserved`, `ringing` or `in_call` (the line arbiter answers 486). Leaving it returns to the previous state, except that `wrap_up` returns to `ready`.
- `pstn_busy` lapses 2 minutes after the last report (`PSTN_BUSY_TTL_MS`). The softphone repeats `in-call` every 60 s, and the in-memory map this replaces had the same 2-minute expiry. The lapse is applied when the line is read or written; the router's 5 s sweep (P4) also clears lapsed lines from the ready set.
- `not_ready` can also be entered from `offline` (an agent starting their shift on a break) and from `wrap_up`.
- An agent rung but not connected (reservation not delivered, decline, caller left) keeps their `readySince`, so their place in the longest-idle order.
- The hash, `calls:agents:ready` and `calls:agents:onshift` are written in one Lua step with a version check.

`pstn_busy` is the PSTN softphone saying "I'm on a phone call" (§12). The router treats it like `in_call`. It replaces the old `ringing`/`in-call` values in `CallAgentsService`.

Redis layout:

| Key | Type | Holds |
|---|---|---|
| `calls:agent:{userId}` | hash | `state`, `since`, `readySince`, `callId`, `version`, `declines` |
| `calls:agents:ready` | sorted set | userId scored by `readySince`. The lowest score is the longest idle |
| `calls:agents:onshift` | set | userIds whose line is not `offline` |
| `calls:call:{callId}` | hash | `state`, `version`, `callerRef`, `agentId`, `attempt`, `excluded`, timestamps, `offerSdp` (transient). TTL 2 h |
| `calls:call:{callId}:cands` | list | Caller ICE candidates while ringing (transient) |
| `calls:queue` | sorted set | callId scored by first enqueue time |
| `calls:call:{callId}:caller` | hash | Caller's first name, reason and IP HMAC until the record is written. TTL 2 h |
| `calls:caller:{callerRef}` | string | The caller token's live call (one at a time). Deleted when the record is written |
| `calls:rl:{ipHash}:m`, `:d`, `:c`, `:live` | counters | Rate limits (D-07): sessions a minute and a day, challenges a minute, live calls (incremented at `call:start`, decremented when the record is written). TTL 60 s, 24 h |
| `calls:pow:{challengeId}` | string | Marks a challenge as used. TTL 5 min |
| `calls:router:lock` | string | Router mutex, 2 s TTL |
| `calls:router:dirty` | string | Set by every trigger; the lock holder matches until it stays clear |
| `calls:live` | sorted set | Live callIds, for the sweep |
| `calls:sweep:lock` | string | Sweep mutex, 4 s TTL |
| `calls:gate:{stats,board}` | string | Cross-instance throttle for `queue:stats` and `board:update`, 1 s TTL |
| `calls:agent:{userId}:declines` | sorted set | Decline times in the last 10 minutes |

Routing is a Lua script that, in one step, pairs queued calls in arrival order with the lowest-scored ready agents not in each call's `excluded` set. Each pair is then reserved with the version checks on the line and the call, under `calls:router:lock`, and a pair that changed in between is matched again. Two API instances cannot give one agent two calls, or one call to two agents.

Timer jobs have ids `callId.kind.attempt` (BullMQ refuses `:`). A job checks the state it was set for (the attempt, a per-side grace epoch, or the agent), not the call's version, which moves with every relay event. Deadlines are also kept in the call hash for the sweep.

---

## 5. Interfaces

### 5.1 HTTP

| Method and path | Auth | Request | Response |
|---|---|---|---|
| `GET /api/calls/config` | Public | — | `{enabled, open, hours:{start, end, timeZone}, maxWaitSeconds, privacyNoticeVersion}`. Off: `{enabled:false, open:false}` |
| `POST /api/calls/challenge` | Public, IP limit (3 × `CALLS_RATE_PER_MINUTE` a minute) | — | `{challengeId, algorithm, challenge, salt, maxNumber, difficulty, expiresAt, signature}`. Nothing is stored: the id and expiry are in the signed salt. Off: 503 `disabled` |
| `POST /api/calls/session` | Public, IP limit | `{challengeId, solution:{salt, challenge, signature, number}, privacyNoticeVersion}` | 201 `{callerToken, callerRef, expiresAt, precallIceServers}`; 429 `rate_limited` with `retryAfter` (seconds); 400 `privacy_notice_outdated` with the current version; 400 `pow_failed` with `reason`; 503 `disabled`. `precallIceServers` carries a 2-minute TURN credential with username `<expiry>:precall-<callerRef>`, used only for the pre-call relay check |
| `GET /api/calls/board` | Supervisors | — | `{agents:[{id, name, line, since}], calls:[{id, state, waitedSeconds, agentId, mosLast}], queue:{waiting, longest}}`. No caller names |
| `GET /api/calls/records` | Supervisors, DPO | filters: date, agent, end reason | Paged `webrtc_calls` without the IP HMAC |
| `GET /api/calls/records/:id/export` | DPO | — | JSON of the call, its events and its quality samples |
| `DELETE /api/calls/records/:id` | DPO | `{reason}` | 204. Deletes the rows and the recording object. Audit event `calls.record.erased` |
| `POST /api/calls/:id/recording/chunks/:seq` | The agent assigned to the call | Body: one WebM chunk, ≤ 1 MB | 204. Accepted until 10 minutes after the call ends. A repeated `seq` is accepted once |
| `POST /api/calls/:id/recording/complete` | The agent assigned to the call | `{lastSeq, durationMs}` | `{status: 'complete' \| 'partial'}`. The API also completes on its own at the 10-minute deadline |
| `GET /api/calls/:id/recording` | The agent who took the call, supervisors, DPO | — | Audio stream (`audio/webm`). Audit event `calls.recording.played` |

The phone-desk recording and transcribe endpoints under `/api/call-center/history/:id/…` return 409 for a web call.
| `POST /api/calls/agents/:id/line` | Supervisors | `{state: 'not_ready' \| 'offline', reason}` | Forces an agent's line, for example someone who left Ready on |

The existing `POST /api/call-center/agents/me/call-state` stays as an adapter. It writes the new agent line (`ringing`/`in-call` → `pstn_busy`, `idle` → back to the previous state), so the PSTN screens keep working.

### 5.2 Socket.IO namespace `/calls`

Handshake: `auth.token` is either an access token (agent, supervisor) or a caller token (`aud = webrtc-caller`). Anything else is disconnected. A refused handshake gets `connect_error` with `unauthorized`, `forbidden` (a staff role without web-call access) or `disabled` (calls off, or Redis or the shared adapter missing). Who may answer and who may watch the board (D-08) comes from the role or from the `users.allowed_modules` grants `web-calls` and `web-calls-board`. The protocol, with payload types, is `apps/api/src/calls/protocol.ts`, copied to `apps/web/lib/calls/protocol.ts`. Rooms: `caller:{callerRef}`, `agent:{userId}`, `call-agents`, `calls-board`.

Every client event carries `callId` (except `call:start`, `agent:*`) and gets an ack `{ok:true}` or `{ok:false, code}`. Codes: `not_your_call`, `stale`, `invalid_state`, `rate_limited`, `disabled`, `bad_payload`.

Client → server:

| Event | From | Payload |
|---|---|---|
| `call:start` | caller | `{name?: string ≤ 40, reason?: enum}` |
| `call:offer` | caller | `{callId, sdp, restart?: boolean}` |
| `call:answer` | agent | `{callId, sdp, restart?: boolean, version?: number}`. `version` from `call:incoming`; a changed call answers `stale` |
| `call:decline` | agent | `{callId}` |
| `call:ice` | both | `{callId, candidate}` (relay candidates only. Others are dropped and counted) |
| `call:media` | both | `{callId, flowing: boolean}`. While `connecting`: that side's audio has started. While `connected`: `true` during a restart means it worked; `false` from the caller during a restart means that attempt failed; `false` with no restart running is the watchdog (`media_lost`). The agent's `false` during the caller's restart is ignored |
| `call:hangup` | both | `{callId}` |
| `call:stats` | both | `{callId, sample}` (§8.3) |
| `call:turn-refresh` | both | `{callId}` |
| `call:rejoin` | both | `{callId}` |
| `agent:ready` | agent | `{}` |
| `agent:not-ready` | agent | `{reason: 'break' \| 'report' \| 'training' \| 'other'}` |
| `agent:wrap-up-done` | agent | `{callId}` |
| `agent:pstn` | agent | `{state: 'busy' \| 'free'}` (from the line arbiter) |

Server → client:

| Event | To | Payload |
|---|---|---|
| `call:queued` | caller | `{callId, position}` |
| `call:position` | caller | `{callId, position, waitingSeconds}` |
| `call:ringing` | caller | `{callId, attempt, iceServers, icePolicy}` |
| `call:incoming` | agent | `{callId, attempt, version, offer, candidates, caller:{name?, reason?}, waitedSeconds, deadline, iceServers, icePolicy}`. Sent once both the reservation and the caller's offer exist |
| `call:withdrawn` | agent | `{callId, reason: 'timeout' \| 'caller_left' \| 'declined' \| 'agent_gone'}` |
| `call:answered` | caller | `{callId, sdp, agentLabel}`. The label is the agent's desk code, for example "Agent 14", not a name |
| `call:offer` | agent | ICE-restart offer only |
| `call:ice` | both | `{callId, candidate}` |
| `call:turn` | both | `{callId, iceServers}` |
| `call:ended` | both | `{callId, reason, durationSeconds}`. Also sent to the caller when `call:start` is refused at once (`no_agents`, `queue_full`) |
| `agent:line` | agent | `{state, since, reason?}` |
| `queue:stats` | `call-agents` | `{waiting, longestWaitSeconds}` |
| `board:update` | `calls-board` | Changes to the board snapshot |

### 5.3 SDP rules

The engine rewrites only the Opus `a=fmtp` line: `minptime=10;useinbandfec=1;usedtx=1;stereo=0;sprop-stereo=0;maxaveragebitrate=32000`. Both server and client reject an SDP containing `m=video` or `m=application`. The server checks that payloads are under 16 KB and contain exactly one `m=audio`.

---

## 6. Failure handling

| Failure | What the user sees | What the system does |
|---|---|---|
| Mic permission denied | Caller page explains how to allow the mic, with no Call button | No session is requested |
| Pre-call TURN check fails (no relay candidate in 5 s) | "Your network is blocking calls. Try another network or Wi-Fi" | Counted as `precall_turn_fail`. No call is created |
| PoW fails or rate limit hit | "Too many attempts. Try again in N minutes" | Rate limit: 429 with `retryAfter`. PoW failure: 400 `pow_failed`; the page fetches a new challenge and retries once, then shows the message |
| Redis down | Caller page: "Calls are unavailable". Agent: web-call switch disabled | `/calls` refuses handshakes. Health `calls: down`. Alert |
| API instance restarts | Sockets reconnect (Socket.IO backoff) and `call:rejoin` | State is in Redis, timers in BullMQ. Calls already connected keep audio through coturn |
| coturn down | Pre-call test fails for new callers. Live calls fail ICE and end `ice_failed` | Alert from coturn scrape and from `ice_failed` rate |
| Agent closes the tab while ringing | Caller hears ringing continue | Socket gone → line `offline` → call back to queue head, next agent |
| Agent closes the tab during a call | Caller: "The call was disconnected" after 20 s at most | Signal grace → `dropped` |
| Caller on a network that allows only port 443 out, before stage 2 (D-05) | Pre-call check: "Your network is blocking calls. Try mobile data" | Counted as `calls_precall_failures_total{kind="turn"}`. This count drives the stage 2 decision |
| Caller on 2G or a congested cell | Audio degrades, no hang-up | Ladder steps down to 12 kbit/s. Stats show it |
| Both sides lose network for more than 20 s | Call ends | `dropped`, or `media_lost` |
| Agent's tab crashes mid-call | Caller: call ends within 20 s (signal grace) | The recording keeps every chunk uploaded so far and is completed as `partial` at the 10-minute deadline |
| Recording upload fails (API or MinIO unreachable) | Agent: the upload indicator stays on | The recorder retries with backoff and holds up to 5 minutes of chunks in memory. Chunks lost beyond that make the recording `partial` |
| stt-service down or slow | Transcript shows "pending" | Jobs wait in `calls-transcribe` and finish later. `CallsTranscriptionBacklog` fires after 60 minutes |
| BullMQ job lost | — | The sweep every 5 s runs any timer (ring, queue wait, connect, signal grace, wrap-up) more than 5 s past its deadline |
| API instance stops | Its clients reconnect to another instance and send `call:rejoin` | Disconnects start signal grace; the stopping instance sends no events once shutdown begins |

---

## 7. Security

### 7.1 Tokens

| Token | Who | Lifetime | Secret | Can do |
|---|---|---|---|---|
| Access token (existing) | Agents, supervisors | `JWT_EXPIRES_IN` (8 h) | `JWT_SECRET` | `/calls` agent or supervisor events, by role |
| Caller token | Public caller | 20 min | `CALLER_TOKEN_SECRET` (≥ 32 bytes, checked at production start like `JWT_SECRET`) | `call:*` for its own call only, one live call |
| TURN credential | Both parties of one call | 15 min | `TURN_STATIC_AUTH_SECRET` (shared with coturn only) | Allocate a relay on coturn |

The caller token is not accepted by any HTTP route except `/api/calls/*`, and not by `/realtime`. The `JwtStrategy` rejects tokens with `aud = webrtc-caller`, and P3 has a test for it.

### 7.2 Authorisation in the gateway

- Every event handler loads the call from Redis and checks that the socket is the caller of that call, or the agent the call is assigned to now. An agent who was rung and timed out can no longer send `call:answer` for that call.
- Supervisors can read the board. They cannot send any `call:*` event.
- Payload validation with `class-validator` DTOs, the same `whitelist`/`forbidNonWhitelisted` rules as HTTP.
- Per-socket event limit: 50 events in 10 s, mostly ICE. Over the limit, the socket is disconnected and the call ends `rejected_limit`.
- All of this runs in one Socket.IO packet middleware before any handler (`gateway/calls.gateway.ts`): the limit, the sender check (who may send which event), the payload check, then the engine. An unknown event answers `bad_payload`. An unknown call id answers `not_your_call`, the same as someone else's call.
- SDP: at most 16 KB, exactly one media section, and it is `m=audio`. Video and data channels are refused.

### 7.3 The call code

Each browser computes it from its own view: `SHA-256(sort([localFingerprint, remoteFingerprint]).join('|'))`, then the first 4 bytes become 4 words from a fixed 256-word list in `apps/web/lib/calls/callCode.ts`. If the server swapped a fingerprint, the two browsers would see different codes. The server does not compute or store it.

### 7.4 coturn hardening

`use-auth-secret`, `static-auth-secret` from env, `realm=commandcenter.com.ng`, `fingerprint`, `no-multicast-peers`, `no-cli`, `no-tlsv1`, `no-tlsv1_1`, `denied-peer-ip` for every private, loopback and link-local range (D-05), `user-quota=4`, `total-quota=200`, `max-bps=256000` per session, `stale-nonce=600`, `prometheus` on an internal port. TLS certificate from Let's Encrypt for `turn.commandcenter.com.ng`, renewed by the same certbot as the web host, with a reload hook.

### 7.5 Caller page

- No third-party scripts, fonts or analytics. A strict CSP for `/call` only: `connect-src 'self' wss://commandcenter.com.ng`, no `frame-src`.
- The service worker does not cache `/call`. It is `NetworkOnly` in `sw.ts`.
- `Permissions-Policy` already allows `microphone=(self)`.

### 7.6 Recordings

- **Storage.** A separate bucket, `sentinel360-call-recordings`, so evidence-bucket permissions never cover call audio. Encrypted at rest: MinIO server-side encryption, or an encrypted disk under the MinIO volume. Object keys are random UUIDs, not call ids or names.
- **Upload.** Only the agent assigned to the call can upload, at most 1 MB per chunk, within the window in §5.1. Once completed, the object is not written to again. Its SHA-256 is stored in `call_history.recording_sha256`.
- **Playback.** Streamed through the API after a role check, never through a presigned URL that could be forwarded. Every play and download writes an audit event naming the user and the call.
- **Transcription.** The audio goes only to `stt-service` inside the DC. That service has no outbound network and logs no transcript text.
- **Retention.** Audio is deleted after `CALLS_RECORDING_RETENTION_DAYS` unless the call is linked to an incident or evidence item. The transcript is kept with the call record (D-14).

---

## 8. Media and quality

### 8.1 Engine behaviour

- `RTCPeerConnection({ iceServers, iceTransportPolicy: icePolicy, bundlePolicy: 'max-bundle', rtcpMuxPolicy: 'require' })`. `icePolicy` comes from the server (D-04).
- Audio constraints: `{echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1}`.
- Caller: the mic stream from the pre-call test is kept, with the track disabled until `connected`, so ringing does not wait on `getUserMedia`.
- Agent: `getUserMedia` starts when `call:incoming` arrives, before the agent clicks Answer.
- Ringtone: Web Audio, as in `softphone.ts`. The ring screen is a modal that stays until answered, declined or withdrawn.
- Remote audio: one hidden `<audio autoplay playsinline>` per engine, positioned off-screen as `softphone.ts` does, to avoid media throttling.

### 8.2 Bitrate ladder (D-11)

| Step | `maxBitrate` | Enter when | Leave up when |
|---|---|---|---|
| 1 | 32 kbit/s | Start | — |
| 2 | 20 kbit/s | Loss > 3% for two windows in a row | Loss < 1% for 30 s |
| 3 | 12 kbit/s | Loss > 8% for two windows in a row | Loss < 1% for 30 s |

Each side adjusts only its own sender, using the loss reported by the other side's RTCP (`remote-inbound-rtp`). A window's loss is the mean `fractionLost` of the receiver reports that arrived in it (about one every 5 s). Without one, it is the change in cumulative `packetsLost` over packets sent. A plain cumulative delta lags by up to one report and can miss "two windows in a row". The 30 s under 1% counts from the start of the first good window. Measured in P5 with 5% loss: step 2 after 20 s, back to step 1 about 40 s after the loss stopped.

### 8.3 Stats sample and MOS

The sample each browser sends every 10 s:

```
{ at, rttMs, jitterMs, packetsLost, packetsReceived, lossPct,
  bitrateInKbps, bitrateOutKbps, audioLevel, concealedSamplesPct,
  localCandidateType, relayProtocol, ladderStep, iceRestarts }
```

Estimated MOS (`apps/api/src/calls/mos.ts`) uses a simplified G.107 E-model:

```
d      = rttMs / 2 + 2 * jitterMs + 20                 // one-way delay incl. jitter buffer and codec
Id     = 0.024 d + 0.11 (d − 177.3) · [d > 177.3]
Ie_eff = Ie + (95 − Ie) · lossPct / (lossPct + Bpl)    // Ie = 0, Bpl = 20 for Opus with FEC (settings)
R      = 93.2 − Id − Ie_eff
MOS    = 1 + 0.035 R + 7·10⁻⁶ R (R − 60)(100 − R), clamped to [1, 4.5]
```

So 100 ms RTT, 10 ms jitter and 1% loss give R ≈ 86 and MOS ≈ 4.25. At 3% loss MOS falls to about 3.95. `Ie` and `Bpl` are settings, and P8-T3 calibrates them against a listening panel before the acceptance test.

---

## 9. Capacity and cost

Per direction, per leg, Opus at 32 kbit/s in 20 ms frames: 80 bytes payload + about 20 bytes of FEC, + 12 RTP + 10 SRTP tag + 8 UDP + 20 IPv4 + 4 TURN ChannelData ≈ 154 bytes × 50 packets/s ≈ **62 kbit/s**. DTX lowers the average when one side is silent. The figures below use the peak.

| Measure | 1 call | 20 calls |
|---|---|---|
| Caller's data use | ~124 kbit/s both ways, ≈ 0.9 MB/min, ≈ 4.6 MB per 5-min call | — |
| coturn NIC, in | ~124 kbit/s | ~2.5 Mbit/s |
| coturn NIC, out | ~124 kbit/s | ~2.5 Mbit/s |
| Through coturn per call-minute | ≈ 0.93 MB in + 0.93 MB out | — |
| Relay allocations | 2 | 40 (quota 200) |
| Relay UDP ports | 2 | 40. Range 49152–49407 (256 ports) |
| Signalling | < 2 kbit/s | < 40 kbit/s |
| Recording upload from the agent | ~48 kbit/s | ~1 Mbit/s into the API |
| Recording storage | ≈ 0.36 MB/min, ≈ 1.8 MB per 5-min call | ≈ 36 MB per round of 20 calls. 1,000 calls of 5 minutes ≈ 1.8 GB, held 90 days |
| Transcription | Measured in P9-T5. Runs on a separate host | 100 minutes of audio per round, target drained in ≤ 60 minutes |

The source's sizing holds: one 4 vCPU / 8 GB server runs API, Redis and coturn for this load. P12 confirms it with CPU < 50%.

### 9.1 At 10,000 concurrent calls (D-20)

From the local load test (P5A-T8, `baseline/calls-load.md`), extrapolated. The 10,000-call run at the readiness gate confirms it.

| Part | Need |
|---|---|
| Sockets | Up to 20,000 (both sides) |
| Calls instances | 6 × (1 vCPU, 1 GB): ≈ 0.11 MB per socket + 128 MB base, ≈ 3,400 sockets each, 4,000 with one lost |
| Router | One lock. Measured 100 assignments a second without falling behind. 10,000 calls of 5 minutes start at ≈ 33 a second |
| Redis | A Redis of its own for calls, `noeviction`, 256 MB. ≈ 4 KB and ≈ 200 commands per call-minute. The shared Redis (`volatile-lru`) could evict call keys |
| Postgres | 6 × `CALLS_DB_POOL_MAX` (10) = 60 connections. ≈ 5 rows per call plus quality samples |
| coturn | 20,000 allocations, 1.25 Gbit/s each way at 62 kbit/s per leg. 4 hosts (3 + 1 spare), each ≈ 420 Mbit/s each way and ≈ 6,700 allocations, relay ports 49152–65535, quotas raised |
| `CALLS_MAX_QUEUE` | Raised from 40 to the expected queue for the desk's size |

**Hairpin risk.** With relay-only ICE, both browsers allocate on the same coturn, so the caller's relay sends to the agent's relay address, which is the public VIP. Behind DNAT, that packet leaves coturn for the public IP and must come back in through the firewall (hairpin NAT). A comment in `rtp.conf` ("no hairpin required") suggests the DC firewall may not do this. P1-T5 tests relay-to-relay before anything else depends on it. The fixes, in order of preference: bind coturn directly to a public IP (no DNAT), turn on hairpin NAT for the relay range, or add the private address as a second `relay-ip` so coturn can route internally.

---

## 10. Data model

### 10.1 `webrtc_calls`

| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | Also the call reference shown to the caller (first 8 characters) |
| `caller_ref` | uuid | From the caller session |
| `caller_name` | varchar(40) null | Optional, given by the caller |
| `caller_reason` | varchar(32) null | Enum from the caller page list |
| `caller_ip_hmac` | char(64) null | HMAC-SHA256 under the current 30-day key (D-14) |
| `caller_browser` | varchar(32) null | Family and major version only, for example `Chrome 131` |
| `agent_user_id` | uuid null, FK `users` | The agent who answered |
| `final_state` | varchar(16) | Always `ended` once written |
| `end_reason` | varchar(24) | §4.1 |
| `ended_by` | varchar(8) | `caller`, `agent`, `system` |
| `ring_attempts` | int | |
| `ice_restarts` | int | |
| `relay_protocol` | varchar(8) null | `udp`, `tcp`, `tls` |
| `created_at`, `first_ring_at`, `answered_at`, `connected_at`, `ended_at` | timestamptz | |
| `queue_wait_ms`, `ring_delay_ms`, `connect_ms` | int null | §3.1 |
| `duration_seconds` | int | From `connected_at` to `ended_at`, 0 if never connected |
| `mos_avg`, `mos_min` | numeric(3,2) null | Lower of the two sides |
| `loss_max_pct`, `jitter_max_ms`, `rtt_avg_ms` | numeric null | |
| `call_history_id` | varchar null | The projection row |
| `retain_until` | date | `ended_at` + `CALLS_RECORD_RETENTION_DAYS`. Index |
| `recording_status` | varchar(10) | `none`, `recording`, `complete`, `partial`, `failed` |
| `recording_bytes` | int null | |
| `recording_retain_until` | date null | `ended_at` + `CALLS_RECORDING_RETENTION_DAYS`, or null while linked to an incident or evidence item. Index |

**How it is written (P2-T5, `apps/api/src/calls/records/call-records.service.ts`).** The row is written once, when the call ends, in one transaction with its events, its quality samples and the `call_history` projection. While the call is live, events and samples are appended to Redis lists (`calls:call:{id}:events`, `:quality`, TTL 2 h), so any API instance can add to them and a restart loses nothing. The `create_record` effect in §4.1 therefore writes no database row; the record exists only for ended calls, which keeps the foreign keys on events and samples simple. Writing is idempotent: a call already recorded is left alone. An agent id that is not a user is stored as null.

Timings: `queue_wait_ms` runs from call start to the first ring (or to the end, if no agent was rung); `ring_delay_ms` from the first ring to the answer, across re-rings; `connect_ms` from the answer to audio flowing both ways. `mos_avg` is the lower of the two sides' average MOS; `mos_min` the lowest single sample.

### 10.2 `webrtc_call_events`

`id` bigserial, `call_id` uuid FK cascade, `at` timestamptz, `from_state`, `to_state`, `actor` (`caller`, `agent:<userId>`, `system`), `detail` jsonb (attempt, reason, version). Index on `(call_id, at)`. The router and the timers write here through the records service in batches.

### 10.3 `webrtc_call_quality`

`id` bigserial, `call_id` uuid FK cascade, `side` (`caller`, `agent`), `at`, `rtt_ms`, `jitter_ms`, `loss_pct`, `bitrate_in_kbps`, `bitrate_out_kbps`, `mos`, `ladder_step`, `relay_protocol`. Index on `(call_id, side, at)` and on `at` for the 30-day purge.

### 10.4 `call_history` changes

Add `channel varchar(8) not null default 'pstn'` and `webrtc_call_id uuid null`. A web call's projection has id `CH-WEB-{callId}`, `desk = 'Web call'` and `hangup_cause` = the end reason, and: `caller_number = 'web:' + first 8 of call id`, `recipient_number = 'desk'`, `direction = 'inbound'`, `status` mapped (a call that reached `connected` → `answered`, whatever ended it; otherwise `missed`/`abandoned`/`no_agents` → `missed`, `queue_full` → `busy`, anything else → `failed`), `duration_seconds`, operator fields from the agent. The recording columns are filled by the recording service (`recording_object_key`, `recording_sha256`, `recording_mime_type = 'audio/webm;codecs=opus'`, `recording_source = 'browser'`), and the transcript columns by the transcription worker. Caller lookup by number skips `channel = 'webrtc'`, and a lookup for a `web:` label returns nothing. The history backfill check counts phone-desk rows only, so web projections cannot hide missing phone logs.

---

## 11. Observability

prom-client metrics on the API's existing `/metrics`:

| Metric | Type | Labels |
|---|---|---|
| `calls_active` | gauge | `state` |
| `calls_queue_waiting` | gauge | — |
| `calls_agent_lines` | gauge | `state` |
| `calls_started_total` | counter | — |
| `calls_ended_total` | counter | `end_reason` |
| `calls_ring_delay_seconds` | histogram | buckets 0.1–5 s |
| `calls_connect_seconds` | histogram | buckets 0.25–15 s |
| `calls_queue_wait_seconds` | histogram | buckets 1–600 s |
| `calls_mos` | histogram | `side` |
| `calls_ice_restarts_total` | counter | `outcome` |
| `calls_sessions_refused_total` | counter | `reason` (`pow`, `rate`, `queue_full`, `disabled`) |
| `calls_turn_credentials_issued_total` | counter | — |
| `calls_precall_failures_total` | counter | `kind` (`mic`, `turn`) |
| `calls_recordings_total` | counter | `status` (`complete`, `partial`, `failed`) |
| `calls_recording_chunk_failures_total` | counter | `reason` |
| `transcription_queue_waiting` | gauge | — |
| `transcription_oldest_seconds` | gauge | — |
| `transcription_duration_seconds` | histogram | `language` |
| `transcription_failures_total` | counter | — |

coturn's own exporter (allocations, bytes sent and received) is scraped as job `turn`.

Alert rules added to `deploy/prometheus/alert.rules.yml`:

| Alert | Condition |
|---|---|
| `CallsTurnDown` | `up{job="turn"} == 0` for 1 m |
| `CallsRefusingRedis` | `calls_sessions_refused_total{reason="redis"}` increase > 0 in 5 m |
| `CallsConnectSlow` | p95 `calls_connect_seconds` > 3 for 15 m |
| `CallsDropRateHigh` | drops / connected > 2% over 1 h, with at least 20 calls |
| `CallsQueueFull` | `calls_ended_total{end_reason="queue_full"}` increase > 0 in 10 m |
| `CallsMissedHigh` | missed / started > 20% over 1 h, with at least 10 calls |
| `CallsRecordingPartial` | (`partial` + `failed`) / all recordings > 5% over 1 h, with at least 10 recordings |
| `CallsTranscriptionBacklog` | `transcription_oldest_seconds` > 3600 for 15 m |

Logs: one structured line per transition (`callId`, `from`, `to`, `actor`, `version`), with no SDP, IP or caller name.

---

## 12. Living with the PSTN softphone

An agent's tab can hold a JsSIP session and a web call engine. The line arbiter (`lineArbiter.ts`) enforces one call at a time:

| Situation | Arbiter action |
|---|---|
| JsSIP rings (Asterisk ring-all) while the agent is `ringing` or `in_call` on a web call | Answer JsSIP with SIP 486 Busy Here for this agent. Other agents keep ringing |
| JsSIP rings or the agent dials out while `ready` | Emit `agent:pstn {busy}`. Line → `pstn_busy`. Router skips the agent |
| JsSIP call ends | Emit `agent:pstn {free}`. Line → previous state, or `ready` |
| Web call `call:incoming` while JsSIP is in a call | Cannot happen: the line is `pstn_busy`. If it does (race), the engine auto-declines with reason `busy` |

The phone desk's `CallRecorder` and its upload path are unchanged and are never used for a web call. Web calls use `lib/calls/recorder.ts` and `/api/calls/:id/recording` (D-10). The phone-desk upload, playback and transcribe endpoints return 409 for a `call_history` row with `channel = 'webrtc'`, so the two paths cannot mix.

---

## 13. Settings

| Setting | Default | Meaning |
|---|---|---|
| `CALLS_ENABLED` | `false` | Master switch (D-17) |
| `CALLS_ICE_POLICY` | `relay` | `relay` or `all` (D-04) |
| `CALLS_RING_TIMEOUT_SECONDS` | `30` | D-09 |
| `CALLS_MAX_WAIT_SECONDS` | `300` | D-09 |
| `CALLS_MAX_QUEUE` | `40` | D-07, D-09 |
| `CALLS_WRAP_UP_SECONDS` | `15` | D-08 |
| `CALLS_SIGNAL_GRACE_SECONDS` | `20` | D-12 |
| `CALLS_CONNECT_TIMEOUT_SECONDS` | `15` | §4.1 |
| `CALLS_DESK_HOURS` | `00:00-24:00` | Africa/Lagos |
| `CALLS_RECORD_RETENTION_DAYS` | `365` | D-14 |
| `CALLS_QUALITY_RETENTION_DAYS` | `30` | D-14 |
| `CALLS_RECORDING_ENABLED` | `true` | D-10. Changes the caller notice and badge too |
| `CALLS_RECORDING_RETENTION_DAYS` | `90` | D-14 |
| `CALLS_RECORDING_BUCKET` | `sentinel360-call-recordings` | §7.6 |
| `TRANSCRIPTION_PROVIDER` | `openai` until P9-T6, then `local` | Phone desk only. Web calls always use `local` (D-19) |
| `STT_SERVICE_URL` | `http://stt:8000` | Internal only |
| `STT_MODEL` | `small` | faster-whisper model, int8. Chosen in P9-T4 |
| `STT_CPU_LIMIT`, `STT_CONCURRENCY` | `2`, `1` | §9 |
| `STT_RELIABLE_LANGUAGES` | set in P9-T4 | Other languages show the low-accuracy warning |
| `CALLS_POW_DIFFICULTY` | `50000` | Expected hash attempts |
| `CALLS_RATE_PER_MINUTE`, `CALLS_RATE_PER_DAY`, `CALLS_RATE_LIVE` | `5`, `30`, `2` | Per IP. The IP is `X-Real-IP` (set by nginx), else the last `X-Forwarded-For` entry; only its HMAC is used as a key |
| `CALLS_PRIVACY_NOTICE_VERSION` | `1` | Version of the caller privacy notice. A session request quoting another version gets 400. 1–32 of `A-Z a-z 0-9 . _ -` |
| `CALLER_TOKEN_SECRET` | — | Required when `CALLS_ENABLED=true` in production |
| `CALLS_IP_HMAC_KEYS` | — | Current and previous 30-day key |
| `TURN_URLS` | — | Stage 1: `turn:turn.commandcenter.com.ng:3478?transport=udp,turn:turn.commandcenter.com.ng:3478?transport=tcp,turns:turn.commandcenter.com.ng:5349?transport=tcp`. Stage 2 adds `turns:turn.commandcenter.com.ng:443?transport=tcp` (D-05) |
| `TURN_STATIC_AUTH_SECRET` | — | Shared with coturn |
| `TURN_CREDENTIAL_TTL_SECONDS` | `900` | |
| `CALLS_MOS_IE`, `CALLS_MOS_BPL` | `0`, `20` | §8.3 |
| `CALLS_IN_API` | `true` | API only. `false` once the calls service runs them (§2) |
| `CALLS_PORT` | `4100` | Calls service only |
| `CALLS_SOCKET_PATH` | `/socket.io` | Calls service's Socket.IO path. Deploy files use `/calls-io` |
| `CALLS_METRICS_TOKEN` | — | Bearer token for the service's `/metrics`. Unset: 404 |
| `CALLS_DB_POOL_MAX` | `10` | Postgres pool per calls instance |
| `REDIS_DB` | `0` | Redis database for both programs |
| `NEXT_PUBLIC_CALLS_URL` | — | Web. The calls service's origin, with an optional path prefix. Unset: the API's origin |
| `NEXT_PUBLIC_CALLS_SOCKET_PATH` | — | Web. The Socket.IO path when it is not `<prefix>/socket.io` |

Implemented in `apps/api/src/calls/calls.config.ts` (P2-T7). Off (`CALLS_ENABLED` unset or false) means nothing is checked. On, every value is validated, and problems are reported together. In production the API also refuses to start unless `CALLER_TOKEN_SECRET` and `TURN_STATIC_AUTH_SECRET` are each at least 32 bytes and different from each other (and the caller secret differs from `JWT_SECRET`), `CALLS_IP_HMAC_KEYS` has at least one key and every key is at least 32 bytes, and `TURN_URLS` is set. Further rules: `CALLS_RECORD_RETENTION_DAYS` ≥ `CALLS_RECORDING_RETENTION_DAYS`, `CALLS_RATE_PER_DAY` ≥ `CALLS_RATE_PER_MINUTE`, `TURN_CREDENTIAL_TTL_SECONDS` ≥ 60, `CALLS_DESK_HOURS` as `HH:MM-HH:MM` within one day.

---

## 14. coturn configuration sketch

```
listening-port=3478
tls-listening-port=5349            # stage 1 (D-05). In stage 2 with a second IP, add alt-tls-listening-port=443;
                                   # with the nginx fallback, nginx forwards 443 to this 5349 listener
listening-ip=10.60.10.111          # private, behind DNAT — confirm in P0-T2
external-ip=41.222.211.188/10.60.10.111
relay-ip=10.60.10.111
min-port=49152
max-port=49407
realm=commandcenter.com.ng
use-auth-secret
static-auth-secret=${TURN_STATIC_AUTH_SECRET}
fingerprint
no-multicast-peers
no-cli
no-tlsv1
no-tlsv1_1
denied-peer-ip=0.0.0.0-0.255.255.255
denied-peer-ip=10.0.0.0-10.255.255.255
denied-peer-ip=100.64.0.0-100.127.255.255
denied-peer-ip=127.0.0.0-127.255.255.255
denied-peer-ip=169.254.0.0-169.254.255.255
denied-peer-ip=172.16.0.0-172.31.255.255
denied-peer-ip=192.168.0.0-192.168.255.255
denied-peer-ip=::1
denied-peer-ip=fc00::-fdff:ffff:ffff:ffff:ffff:ffff:ffff:ffff
user-quota=4
total-quota=200
max-bps=256000
stale-nonce=600
cert=/etc/coturn/certs/fullchain.pem
pkey=/etc/coturn/certs/privkey.pem
prometheus
log-file=stdout
simple-log
```

If P1-T5 shows hairpin is needed and cannot be enabled, the `relay-ip`/`external-ip` lines change as P1-T5 records, and the `denied-peer-ip` for `10.0.0.0/8` gets one `allowed-peer-ip` exception for coturn's own address only.

---

## 15. Revision table

| Version | Date | Change |
|---|---|---|
| 1.0.0 | 7 December 2026 | First version |
| 1.0.1 | 7 December 2026 | TLS on 5349 in stage 1, 443 only in stage 2 (decisions 1.0.1, D-05) |
| 1.3.0 | 8 December 2026 | §2 the calls service as built (switch, address, adapter, probes, deploy files); §9.1 sizing for 10,000 calls from the local load test; §13 the service's settings (P5A-T6 to T9) |
| 1.2.0 | 7 December 2026 | §2: calls run as their own service from the same codebase (D-20, plan Phase 5A) |
| 1.1.8 | 7 December 2026 | §3.6 restart as built (attempt outcome reported with `call:media`, TCP pair switching, watchdog); §5.1 `call:media` meanings; §8.2 ladder input and timing (P5) |
| 1.1.7 | 7 December 2026 | §2 router, timers and board as built; §4.2 new keys, the match-then-reserve step and timer ids; §6 lost jobs and a stopping instance (P4) |
| 1.1.6 | 7 December 2026 | §4.2 caller keys and live-call counter; §5.2 handshake errors, D-08 grants, `version` on answer and incoming, `call:ended` on refusal; §7.2 middleware order and SDP rule (P3) |
| 1.1.5 | 7 December 2026 | §5.1 caller session request and responses as built (P3-T2); §8 PoW failure is 400; §13 `CALLS_PRIVACY_NOTICE_VERSION`, IP source for limits |
| 1.1.4 | 7 December 2026 | §13: how settings are validated at start (P2-T7) |
| 1.1.3 | 7 December 2026 | §10: how records are written (Redis buffers, one transaction at the end), timing definitions, the projection's id and status rule, and the history backfill count (P2-T5) |
| 1.1.2 | 7 December 2026 | §4.2: agent line details settled while implementing P2-T1 (PSTN busy entry states and 2-minute lapse, not_ready entry states, longest-idle place kept on a released ring) |
| 1.1.1 | 7 December 2026 | §4.1: rows added while implementing P2-T2: hangup and signal grace while `connecting`, ICE restart events, and `abort` (`rejected_limit`, `server_error`) |
| 1.1.0 | 7 December 2026 | Recording in the agent's browser and transcription in the DC (decisions 1.1.0, D-10, D-19): §1, §2, §5.1, §6, §7.6, §9, §10, §11, §12, §13 |
