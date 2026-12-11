# Baseline — live infrastructure

**Plan tasks:** P0-T2 (infrastructure), P0-T4 (DC answers), P0-T8 (transcription host). Later: P1-T5 (hairpin fix), P7-T10 (encryption at rest)
**Status:** Pre-filled from the repository on 7 December 2026. Every row marked **To collect** needs the live server or the DC.

How to collect: run `tools/collect-infra.sh --sample-24h` on each host (read-only), copy the output folder off the host, and fill the rows below. Do not paste secrets, `.env` contents or private keys here.

---

## 1. Public addresses and NAT

| Question | From the repository | Live answer | Source |
|---|---|---|---|
| Public IP of the API host | `41.222.211.188` (`rtp.conf`, `pjsip.conf`). A comment in `softphone.ts` says `102.164.35.206` | **To collect** | DC reply, `dns.txt` |
| Private IP behind it | `10.60.10.111` (`rtp.conf`) | **To collect** | `network.txt` |
| Where the DNAT happens | Not in the repository. Probably the DC firewall | **To collect** | DC reply, `firewall-host.txt` |
| Hairpin NAT | Unknown. `rtp.conf` comment says "no hairpin required" for LAN/VPN | **To collect** | `temp-coturn.sh hairpin`, and the two-way row in `network-proof.md` |
| Second public IP for 443 (D-05 stage 2) | — | **To collect** (requested in P0-T4) | DC reply |
| DC lead time for the stage 1 forwards | — | **To collect** | DC reply |
| Bandwidth billing model | — | **To collect** | DC reply |

## 2. nginx: repository vs live

| Item | Repository (`commandcenter.com.ng.conf`) | Live (`nginx -T`) |
|---|---|---|
| SIP WebSocket location | `location /ws/sip` → `127.0.0.1:8088/ws` | **To collect** |
| Path the softphone uses | `wss://<host>/ws` (`softphone.ts` ~line 433) | — |
| Mismatch? | The repository config cannot serve `/ws`. Production must differ (analysis §3 item 9) | **To collect**: paste the live `location` blocks for `/ws` here |
| `/socket.io/` | Proxied to `127.0.0.1:4001`, 24 h timeouts | **To collect** |
| Other server blocks on 443 | `electionssentinel360.com.conf` | **To collect** |

Diff command, after copying the snapshot:
```
diff <(sed -n '/server_name commandcenter.com.ng/,/^}/p' infra-<host>-<date>/nginx-T.txt) commandcenter.com.ng.conf
```

## 3. Hosts

| Host | Role | CPU / RAM / disk | NIC | GPU | Spare CPU over 24 h (from `vmstat-24h.txt`) |
|---|---|---|---|---|---|
| **To collect** | API, Redis, Postgres?, Asterisk, web, engine, OCR (Compose) | | | | |
| **To collect** | Candidate for `stt-service` (P0-T8). Must not be the API/coturn host | | | | |

The source design expects two servers: one (4 vCPU, 8 GB) for gateway, router, Redis and coturn, and a second for PostgreSQL and monitoring. The repository's `docker-compose.yml` runs everything on one host, including Postgres, the OCR sidecar (about 1 GB RAM per worker) and the news engine. Record which is true.

## 4. Port use on the API host

| Range | Used by | Notes |
|---|---|---|
| 443, 80 | nginx | |
| 3001, 4001 | web, API | |
| 5060 UDP/TCP | Asterisk SIP | |
| 8088 (127.0.0.1) | Asterisk HTTP/WS | |
| 10000–10050 UDP published, 10000–10100 configured | Asterisk RTP | Mismatch, analysis §3 item 8 |
| 3478 UDP/TCP, 5349 TCP, 49152–49407 UDP | coturn (planned) | Check nothing else listens there: **To collect** from `listening.txt` |

## 5. Decisions recorded here

| Decision | Answer | Date | By |
|---|---|---|---|
| D-05 stage 2 route: second IP or nginx `ssl_preread` | | | |
| Hairpin fix, if needed (P1-T5) | | | |
| Transcription host (P0-T8) | | | |
| Recording encryption at rest: MinIO SSE or encrypted disk (P7-T10) | | | |
