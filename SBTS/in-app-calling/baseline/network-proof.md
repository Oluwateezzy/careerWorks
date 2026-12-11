# Baseline — relay network proof

**Plan task:** P0-T3 (and the agent-network part of P0-T6)
**Status:** Not run. Needs the DC test window (UDP/TCP 3478, UDP 49152–49215, optionally TCP 5349) and the temporary coturn from `tools/temp-coturn.sh`.

## Pass bar (from the plan)

- All four mobile networks and the office network get a **relay** candidate.
- The relay address shown is the DC's **public** IP, never a `10.x` / `172.16–31.x` / `192.168.x` address. This is the failure behind commit `24767e1d`.
- Two-way audio through the relay passes on at least one network. If it fails everywhere while the relay tests pass, hairpin is not working (P1-T5).
- After the test, the temporary coturn is gone, the forwards are removed, and a scan from outside shows the ports closed.

## Results

Paste each tester's JSON report into the appendix, then summarise it here.

| # | Network | Place, device, browser | UDP relay (ms) | TCP relay (ms) | TLS relay (ms) | Relay IP correct | Two-way audio (connect ms, path) | Tester |
|---|---|---|---|---|---|---|---|---|
| 1 | MTN mobile data | | | | | | | |
| 2 | Airtel mobile data | | | | | | | |
| 3 | Glo mobile data | | | | | | | |
| 4 | 9mobile mobile data | | | | | | | |
| 5 | Office network (agents) | | | | | | | |
| 6 | Home broadband | | | | | | | |
| 7 | (extra) | | | | | | | |

Server-side hairpin check (`temp-coturn.sh hairpin`): **not run**

## Clean-up record

| Step | Done | Date | By |
|---|---|---|---|
| `temp-coturn.sh stop` | | | |
| DC removed the test-window forwards | | | |
| `/p0-ice-test/` nginx location removed | | | |
| Outside scan: `nmap -sU -p 3478` and `nmap -p 3478,5349` show closed or filtered | | | |

## Appendix — raw reports

```
(paste JSON reports here)
```
