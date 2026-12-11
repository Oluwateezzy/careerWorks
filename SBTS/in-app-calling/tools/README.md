# Phase 0 tools

Tools for Phase 0 of the in-app calling plan. Nothing here is product code, and none of it is deployed by CI. Each tool is either read-only or removes itself afterwards.

| Tool | Task | What it does | Where it runs |
|---|---|---|---|
| `ice-test/index.html` | P0-T3, P0-T6 | Relay network test page. It tests UDP, TCP and TLS relay paths, checks the relay address is public, and runs a 10-second two-way tone call through the relay, which also tests hairpin NAT. It produces a JSON report. No microphone, no external resources | Served temporarily from the web host. Opened on phones and agent PCs |
| `temp-coturn.sh` | P0-T3 | Starts, checks and removes a temporary coturn with a throwaway secret. It also has a server-side hairpin check | DC host, with Docker |
| `turn-cred.sh` | P0-T3, P1-T6 | Makes TURN REST credentials. `--self-test` checks a fixed vector (computed separately with Python), which the API's `TurnCredentialsService` must also match | Anywhere with `openssl` |
| `collect-infra.sh` | P0-T2, P0-T8 | Read-only snapshot of a host: CPU, RAM, GPU, NICs, listening ports, containers, DNS, `nginx -T`, and an optional 24 h CPU sample | Each DC host |
| `local-install.sh` | Local-first development | Builds coturn, MinIO and mc into `~/.sentinel-calls-local/bin` and fetches a static ffmpeg, without Homebrew packages | Developer Mac |
| `local-stack.sh` | Local-first development | Brings up the local web-call stack on a Mac with no Docker: coturn (dev config from architecture §14), MinIO with the private recordings bucket, and a Python 3.11 venv with a faster-whisper model downloaded once. `smoke` proves it works. `env` prints the settings for `apps/api/.env` | Developer Mac |
| `agents-baseline.sql` | P0-T6 | Read-only queries: call-centre staff, their browsers from presence sessions, and who holds PSTN softphone slots | Production Postgres, read-only role |

What has been checked on a development machine (7 December 2026):
- Shell syntax of all three scripts.
- `turn-cred.sh --self-test` against the Python vector.
- The test page in headless Chrome:
  - the settings warning appears and hides correctly
  - a full run against an unreachable relay fails cleanly and still produces a report
  - `#selftest=1` runs the two-way audio code with no relay: connected in 249 ms, 189 packets each way in 4 s

**Not yet checked:** a run against a real coturn. That happens on test day, starting with the engineer's own check at step 5.

---

## Test day runbook (P0-T3)

**Before the day**
1. The DC has confirmed the test window: UDP and TCP 3478 and UDP 49152–49215 forwarded to the API host's private IP, plus TCP 5349 if TLS is being tested.
2. Line up a tester for each network: MTN, Airtel, Glo, 9mobile (an Android phone with that SIM and **Wi-Fi off**), the office network, and a home broadband line. Ideally use one low-cost Android phone (Tecno, Infinix or itel) and one iPhone.
3. Copy this `tools/` folder to the DC host: `scp -r docsplan/in-app-calling/tools <host>:~/p0-tools`

**On the DC host**
4. Run the infrastructure snapshot (read-only) and start the 24 h sample:
   ```
   cd ~/p0-tools && ./collect-infra.sh --sample-24h
   ```
5. Serve the test page. Add this inside the `commandcenter.com.ng` `server { … }` block, **above** `location /`:
   ```
   location ^~ /p0-ice-test/ {
       alias /var/www/p0-ice-test/;
       add_header Cache-Control "no-store" always;
       add_header X-Robots-Tag "noindex" always;
   }
   ```
   ```
   sudo mkdir -p /var/www/p0-ice-test && sudo cp ice-test/index.html /var/www/p0-ice-test/
   sudo nginx -t && sudo systemctl reload nginx
   ```
6. Start the temporary relay and check hairpin:
   ```
   PUBLIC_IP=<public ip> PRIVATE_IP=<private ip> TLS=1 ./temp-coturn.sh start
   ./temp-coturn.sh hairpin
   ./temp-coturn.sh link https://commandcenter.com.ng/p0-ice-test/ 12
   ```
   Leave out `TLS=1` if 5349 is not in the test window.
7. **Engineer's own check:** open the link on a laptop on the office network. If the UDP relay fails here, stop and check the forwards with the DC before involving anyone else.

**Testers**
8. Send each tester the link by direct message, with the text below. Settings are in the part after `#`, which is not sent to the server, but the link still contains a 12-hour credential, so don't post it in groups.
9. Paste each JSON report into `baseline/network-proof.md` and fill the summary row.

**Afterwards, the same day**
10. `./temp-coturn.sh stop`
11. Remove the `/p0-ice-test/` location, then `sudo nginx -t && sudo systemctl reload nginx`
12. Ask the DC to remove the test-window forwards. Confirm from outside the DC: `nmap -sU -p 3478 <public ip>` and `nmap -p 3478,5349 <public ip>` show closed or filtered.
13. Fill the clean-up table in `baseline/network-proof.md`.
14. Next day: collect `vmstat-24h.txt` and fill `baseline/infra.md` §3.

### Message to testers

> Hi, could you help us test a network for 2 minutes?
> 1. Turn **Wi-Fi off** so the phone uses your **[MTN/Airtel/Glo/9mobile]** data (skip this if you're testing office Wi-Fi).
> 2. Open this link in **Chrome** (Safari on iPhone): [link]
> 3. Choose your network, tap **Run the test**, and keep the page open for about 40 seconds.
> 4. Tap **Copy results** and paste them back to me here.
>
> It doesn't use your microphone and uses well under 1 MB of data. Thank you!

---

## Local stack (local-first development)

Needs Xcode command line tools, Go, Homebrew `openssl@3`, Python 3.11 or newer, and local Redis and Postgres 16 (already used by `apps/api`). `brew install coturn ffmpeg` is avoided on purpose: on macOS 13 Ventura and older, Homebrew has no ready-made packages and compiles every dependency, which takes hours. MinIO no longer publishes binaries, so `local-install.sh` builds it with Go.

```
cd docsplan/in-app-calling/tools
./local-install.sh            # once: builds coturn, MinIO and mc, fetches ffmpeg (10–20 min on an Intel Mac)
./local-stack.sh check        # tools and services present
./local-stack.sh up           # coturn on 127.0.0.1:3478, MinIO on 127.0.0.1:9002 (console :9003), bucket created
./local-stack.sh smoke        # TURN auth, wrong password refused, private peer refused, bucket private, Redis, Postgres
./local-stack.sh stt-setup    # once: venv + model download, then a transcription with the hub offline
./local-stack.sh env          # paste the output into apps/api/.env (never commit it)
./local-stack.sh down         # stop; data and secrets are kept in ~/.sentinel-calls-local
```

Secrets, recordings and the model live in `~/.sentinel-calls-local`, outside the repo. `reset` deletes them.

**How the local relay differs from production.** It listens on loopback only, with no TLS. It allows `127.0.0.1` as a peer, because both browsers relay through the same machine; every other private range stays denied. The production start-up guard (P1-T6) refuses a TURN URL that resolves to a private address, so this config can't be carried over by mistake.

**Calling from a phone on the same Wi-Fi.** Run `LAN=1 ./local-stack.sh up` and `LAN=1 ./local-stack.sh env`. The phone also needs the web app over HTTPS, because browsers only allow the microphone on `localhost` or HTTPS: `brew install mkcert`, `mkcert -install`, make a certificate for the Mac's LAN address, serve the web app with it, and install mkcert's root certificate on the phone (`mkcert -CAROOT` shows where it is).

**Audio with one microphone.** Use headphones when both sides are on one Mac. For automated runs, give each Chrome profile its own voice file: `--use-fake-device-for-media-stream --use-file-for-fake-audio-capture=caller.wav`.
