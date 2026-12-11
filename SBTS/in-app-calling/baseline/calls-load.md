# Baseline — calls service load (local)

**Plan tasks:** P5A-T7, P5A-T8. Sizing feeds architecture §9.
**Status:** Measured locally on 8 December 2026. The 10,000-call run is deferred to the production readiness gate.

---

## 1. How it was run

- **Tool.** `apps/api/test/calls/load/calls-load.ts`, a signalling-only client: no media, no browsers. Agents answer every ring at once and report media flowing. Callers send their offer when told to ring and report media when answered.
- **Command.**
  ```
  npx ts-node -T test/calls/load/calls-load.ts --dist <compiled src> \
    --instances 4 --agents 500 --callers 2000 --rate 100 --router 300 --out results.json
  ```
- **Service.** 4 processes of `node dist/calls-main.js`, the production entry point, on ports 4300–4303. They share local Postgres (its own database, `sentinel360_load`) and Redis 7.4 (db 14), with the sharded Socket.IO adapter. Settings: `CALLS_DB_POOL_MAX=10`, `CALLS_WRAP_UP_SECONDS=0`, `CALLS_MAX_QUEUE=4000`.
- **Phase A, hold.** 500 agents go Ready. 2,000 callers start at 100 a second, spread over the 4 instances. 500 are connected and 1,500 wait in the queue. They hold 10 s, then all hang up at once.
- **Phase B, router.** 300 more callers arrive at 100 a second with 300 agents free. Measures how fast calls are assigned.
- **Machine.** Developer laptop: 4 cores, already at load 6 from the editor before the run. The load generator (2,800 sockets in one Node process), the 4 instances, Redis and Postgres all share those 4 cores. Treat the latency figures as upper bounds. Between two runs, client-side p99s moved by up to 2×.

## 2. Results

Three full runs. Run 1 found the router problem (§3). Runs 2 and 3 are after the fix. The figures below are from run 3 unless a range is given.

| Measure | Result |
|---|---|
| Calls held | 2,000: 500 connected, 1,500 queued. None ended or failed while held |
| End reasons | 800 `caller_hangup`, 1,500 `abandoned` (queued callers who hung up) |
| Records written | 2,000 `webrtc_calls`, 5,500 `webrtc_call_events` (2.8 per call), 2,000 `call_history`. 4.8 rows per call (no quality samples: the client sends no stats) |
| Records lag | All written within 50 ms of the last call leaving the live list |
| Memory per instance | 128 MB idle. 175–212 MB holding 625 sockets: **≈ 0.11 MB per socket** |
| CPU per instance | 8% of one core while calls arrived and held (25 arrivals a second per instance) |
| Redis memory | +7.7 MB for 2,000 calls and 500 agents: **≈ 4 KB per call** |
| Redis commands | ≈ 200 per call over the 60 s hold, most of them queue-position updates to the 1,500 waiting callers |
| Router, server side (phase B) | Start to reservation: 70% within 50 ms, 99.7% within 100 ms. Router rounds: 76% within 25 ms, 95% within 50 ms (histogram buckets: upper bounds) |
| Router, client side (phase B) | Start to agent ring p50 58 ms, p99 148 ms |
| Ack latency, p99 (run 2 / run 3) | `call:start` 116 / 317 ms. `call:offer` 63 / 243 ms. `call:answer` 153 / 345 ms. `call:ice` 48 / 135 ms. `call:media` 76 / 259 ms. `call:hangup` (paced) 79 ms |
| Hold, start to agent ring, first 500 | p50 92–103 ms, p99 375–631 ms. Includes the caller's own round trip to send the offer |
| Teardown burst | 2,000 hang-ups sent at the same instant: acked p50 3.5 s, p99 5.7 s. That is about 400 finalised calls a second across 4 instances with 10 database connections each. A stress figure: at 10,000 calls of 5 minutes, calls end at about 33 a second |

**Against P5A-T8's targets.**
- 2,000 calls across 4 instances with no failed calls: **met**.
- p99 signalling latency under 300 ms: **met in run 2, missed in run 3** (`call:start` 317 ms, `call:answer` 345 ms) on a machine already at load 6 on 4 cores. Re-measure on a quieter or separate load host before the readiness gate.
- **Against P5A-T7's router target** (100 a second, p99 under 50 ms): throughput **met**. Server-side p99 is at most 100 ms and p95 of rounds at most 50 ms, so the 50 ms p99 is **not shown** on this machine.
- The board under 10,000 calls (under 200 ms) is not covered by this run.

## 3. What the load test found

- **Router fell behind at 100 calls a second (run 1).**
  - What happened: a match round moved its pairs one after another. Each pair took 10–20 ms of Redis round trips: about 3 ms reserving the line, 7 ms applying the call change, 5 ms delivering. A round of 19 pairs took 200–390 ms, so new calls waited behind it, and phase B took 1.5 s (p50) to ring an agent.
  - Also, an event that triggered routing (`call:start`, `agent:ready`) awaited the router before acking. The instance holding the lock made its own caller wait for everyone's routing: `call:start` max 6 s.
  - The fix (commit `5e5d6dba`): pairs in a round run side by side (no two share a call or an agent, and every move is version-checked), and routing runs in the background after the event. Phase B start→ring went from p50 1,523 ms to 58 ms.
- **Metrics added:** `calls_router_round_seconds` and `calls_route_assign_seconds` on each instance's `/metrics`.

## 4. Sizing for 10,000 concurrent calls

The local figures, extrapolated. The 10,000-call run at the readiness gate confirms or corrects them.

| Part | Need | Basis |
|---|---|---|
| Sockets | Up to 20,000: 10,000 callers and up to 10,000 answering parties | One socket per side |
| Calls instances | **6**, each 1 vCPU and 1 GB. About 3,400 sockets each, or 4,000 with one instance lost | 0.11 MB per socket + 128 MB base ≈ 500 MB each. CPU was 8% of a core at 625 sockets. No instance was tested above 625 sockets locally |
| Router | One lock. 10,000 calls of 5 minutes start at about 33 a second | Measured at 100 a second without falling behind |
| Redis | **A Redis of its own for calls**, `noeviction`, 256 MB. One primary is enough: about 40 MB, up to about 35,000 commands a second at peak | 4 KB per call. 200 commands per call-minute in a queue-heavy hold. The shared Redis today is `maxmemory 512mb` with `volatile-lru`, which could evict call keys (they all have TTLs) |
| Postgres | 60 connections (6 × 10). About 33 finished calls a second × 5 rows, plus quality samples | The API's pool and `max_connections 200` must leave room |
| Signalling bandwidth | About 20 Mbit/s | Under 2 kbit/s per call (architecture §9) |
| coturn | 20,000 relay allocations, **1.25 Gbit/s each way** at the peak 62 kbit/s per leg. **4 hosts** (3 carry the load, 1 spare), each with a 1 Gbit/s NIC at about 420 Mbit/s each way and about 6,700 allocations. Relay port range 49152–65535 on each host, and quotas raised from 200 | §9 per-leg figure. Not measured here: no media in this test |

**Open for the readiness gate.**
- Run the 10,000-call test against the target hosts, with a separate load-generator host.
- Measure memory and CPU per instance at about 3,400 sockets.
- Check that the DC can carry 1.25 Gbit/s each way for coturn, and what it costs.
- Relay-to-relay traffic between two coturn hosts (when caller and agent picked different hosts) must stay on the private network, not hairpin through the public address. See architecture §9's hairpin risk.
- `CALLS_MAX_QUEUE` is 40 by default. For a desk of hundreds of agents it must be raised to the expected queue.

## 5. Direct calls and presence reads (P5B-T7, 8 December 2026)

Phase C of the same script (`--direct 300 --presence-reads 2000`), after phases A and B, 4 instances. Coordinators and field agents on a real line (one ward and one polling unit each). One direct call and one queued call per tick, at 100 starts a second in all.

| Measure | Result |
|---|---|
| Connected | 300 of 300 direct, 300 of 300 queued |
| Direct calls recorded | 300, all `kind = 'direct'`, all connected, 0 `call_history` rows |
| Busy keys left after hang-up | 0 |
| Direct: start → callee rings | p50 153 ms, p99 491 ms |
| Mixed queued: start → agent rings | p50 236 ms, p99 650 ms |
| `call:direct` ack | p50 99 ms, p99 357 ms |
| Presence reads, 20 in flight | `presence/:id` p50 21 ms, p99 88 ms. `line` p50 21 ms, p99 86 ms. 2,000 of 2,000 correct (`on_call`) |
| Presence reads, 2 in flight (small run) | p50 3 ms, p99 24–52 ms |
| CPU per instance in phase C | 18–20% of a core |

**Notes.**
- The machine was at load 5 on 4 cores, and other tests ran during part of this run. The router's assignment in phase B was slower than in run 2 (p99 at most 0.5 s against 0.1 s), which points at the machine, not a change. Not proven: re-run on a quiet machine or the target hosts.
- The first small run had `presence/:id` p50 at 46 ms: it checked the line fresh in SQL on every read. It now trusts the cached line (60 s) when the person is on it and checks fresh only otherwise (`ReportingLineService.onLine`). p50 fell to 21 ms.
- **The 50 ms p99 target for presence reads is not shown locally.** Most of the tail is queueing at 20 reads in flight over 4 instances on a busy machine.
