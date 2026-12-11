# In-app calling — decisions

**Document ID:** CC-CALL-PLAN-DEC-001
**Version:** 1.2.0
**Date:** 7 December 2026
**Status:** Proposed. Nothing is built until D-01 to D-20 are accepted (plan P0-T1).
**Source:** `docsplan/In-app calling architecture.docx`, plus the findings in [00-codebase-analysis.md](./00-codebase-analysis.md)

The architecture and the plan follow this file. Changing a decision needs a new version of this file, and the revision table says which plan phases re-run.

Each decision says what was decided, why, and what it costs. Where the source document already settled a question, the decision cites its number (S-1 to S-10 refer to the source's Decisions table).

---

## 1. Settled by the source document

| Source | Question | Decision | Where this file refines it |
|---|---|---|---|
| S-1 | 1:1 or group | 1:1, peer to peer, no SFU | D-03 |
| S-2 | Audio or video | Audio only | D-11 |
| S-3 | Build or buy | Build: WebRTC, own signalling, coturn | D-05, D-06 |
| S-4 | Platforms | Web browser for callers and for agents | D-01, D-08 |
| S-5 | Where are users | Nigeria. Servers in one Abuja data centre | D-05 |
| S-6 | Data rules | NDPA | D-14 |
| S-7 | End-to-end encrypted | Yes | D-03, D-04, D-10 |
| S-8 | Ring timeout, missed, busy, call waiting | All needed | D-09 |
| S-9 | Budget per minute | Open | D-16 |
| S-10 | Quality goal | 20 concurrent 5-minute calls work end to end | D-13, D-15 |

---

## 2. Decisions

### D-01 — Who calls whom

A member of the public, on a web page with no account, calls the command centre's call desk. The server picks the agent. The caller never chooses an agent, never sees an agent's phone number, and never gives a phone number.

Agents do not call the public in this programme. Agent-to-agent calls and supervisor calls are out of scope (D-18).

*Why.* It is the working assumption in the source document, and it is the only direction that needs no identity for the caller.

*Cost.* A caller who loses the connection cannot be called back in-app. They call again and join the queue.

### D-02 — A second media path beside Asterisk

In-app calls do not use Asterisk, JsSIP, the carrier trunk, MixMonitor, ARI or the call webhooks. The PSTN path keeps working as it does today.

Both paths share one thing: the **agent line** (D-08). An agent on a phone call is not offered a web call, and an agent on a web call refuses a PSTN ring.

*Why.* Asterisk terminates DTLS-SRTP and records every call. Routing in-app calls through it would break S-7 at the server. A plain `RTCPeerConnection` between two browsers is all S-1 and S-2 need.

*Cost.* Two call engines run in one agent tab. P7 adds a small arbiter so they never both hold the agent.

### D-03 — Encryption, and what it does and does not cover

Audio is DTLS-SRTP between the two browsers. coturn relays the encrypted packets and holds no keys. No server decodes audio while it travels.

The command centre does keep the audio: the agent's browser records the call after decrypting it, and the recording is stored and transcribed in the data centre (D-10, D-19). So public text never says "end-to-end encrypted" on its own. The claim, in the privacy notice and the agent help text, is:

- **Encrypted in transit:** the network, the ISP, the TURN server, and anyone with a copy of TURN traffic cannot hear the call.
- **Recorded by the command centre:** recorded at the agent's end, stored encrypted in Abuja, transcribed there, and available to the people D-10 names.
- **Not protected against:** someone who controls the signalling server while the call is being set up. The server relays the SDP that carries each browser's DTLS fingerprint, so a compromised server could put itself in the middle.

To make that attack visible, both screens show a four-word **call code** derived from the two DTLS fingerprints (architecture §7.3). A caller who wants assurance reads it aloud, and the agent confirms it matches. It is optional and does not block the call.

*Why.* This is how browser WebRTC works without an identity provider. Recording at an endpoint does not weaken protection in transit, but it does mean the command centre holds the audio, and callers must not be told otherwise.

*Cost.* The marketing claim is weaker than "end-to-end encrypted". Agents need one line of training on the call code.

### D-04 — Relay-only ICE for public calls

Both browsers set `iceTransportPolicy: "relay"` on a public call. All media goes through coturn in Abuja.

A server setting `CALLS_ICE_POLICY` (`relay` | `all`) can switch to normal ICE later without a code change. The default is `relay`.

*Why.*

1. **Privacy.** In direct P2P each side learns the other's IP address. An agent working from home would expose their address to any anonymous caller, and the caller's IP would reach the agent's browser. Under the NDPA, an IP address is personal data we have no need to hand over.
2. **Predictability.** One path to test, instead of host, server-reflexive and relay paths across MTN, Airtel, Glo and 9mobile CGNAT. The source estimates TURN at 10–20% of calls. With relay-only it is 100%, and P12 measures exactly what will run.
3. **Capacity is not the constraint.** 20 relayed calls is about 2.5 Mbit/s each way (architecture §9).
4. **Encryption is unchanged** (D-03).

*Cost.* A small amount of extra delay: both legs go via Abuja instead of directly. For callers in Nigeria this is a few tens of milliseconds. TURN becomes a single point of failure for in-app calls (D-17 covers alerting).

### D-05 — coturn, self-hosted, on a public address

- One coturn instance in the Abuja data centre, published on a public IP through the same firewall DNAT that serves Asterisk today (`41.222.211.188` → `10.60.10.111`, to be confirmed in P0-T2).
- Listeners are added in two stages.

**Stage 1 (required, blocks Phase 1).** Everything runs on the **current** public IP. `turn.commandcenter.com.ng` points at it.

| Listener | Port | Reaches |
|---|---|---|
| UDP | 3478 | Most mobile data and home broadband |
| TCP | 3478 | Networks that block UDP but allow other TCP ports |
| TLS | 5349 | Networks whose filters block plain TURN but allow other TLS ports |
| Relay range | UDP 49152–49407 | All of the above |

Stage 1 is enough to build, to run every test except the web-traffic-only case, and to run the 20-call acceptance test (D-15). It does not reach networks that allow nothing out except port 443. Callers on those networks fail the pre-call check and are told to switch to mobile data. Nobody ends up in a silent call.

**Stage 2 (wanted, does not block).** TLS on **443**, for networks that allow only web traffic. 443 is already taken by nginx on the current IP, so:

- **Preferred:** a second public IP for `turn.commandcenter.com.ng`, where coturn owns 443. DNS moves to the new IP, and the certificate hostname stays the same.
- **Fallback:** move nginx's 443 to the `stream` module with `ssl_preread`, sending SNI `turn.commandcenter.com.ng` to coturn and everything else to the existing HTTP server. This is tried on staging first, because it changes the front door of the whole command centre.

Whether stage 2 is needed before public launch is decided at the end of the pilot (P11-T5):

- Do it if more than **2%** of pre-call checks fail with `kind="turn"`. Before that, check the cause: the caller had network access, but no relay path got through.
- Do it if any network the agents use (P0-T6) allows only port 443 out. Agents unable to connect would block every call, so this case does not wait for the pilot.

Until stage 2 is live, `TURN_URLS` does not list a `:443` URL.
- Authentication is the TURN REST scheme (`use-auth-secret`). The API signs a username `expiry:callId` with HMAC-SHA1 under `TURN_STATIC_AUTH_SECRET`. Credentials last 15 minutes and are issued to the two parties of one call only.
- coturn refuses relays to private and loopback ranges (`denied-peer-ip` for 10/8, 172.16/12, 192.168/16, 127/8, 169.254/16, ::1, fc00::/7). The data centre LAN is `10.60.0.0/16`, and an open TURN would be a door into it.
- A browser is never handed a TURN URL that resolves to a private address. P1-T6 is a check for it.
- No third-party STUN or TURN (no Google, no Twilio) on the in-app path.

*Why.* S-3 and S-5. The git history shows the last TURN attempt failed because the browser was given `10.60.10.111`. The failure was the address, not coturn.

*Cost.* Stage 1 needs only port forwards on the current IP. Stage 2 needs a second IP from the DC, or an nginx change. Until stage 2 is live, callers on web-only networks cannot call. coturn is one more service to patch and watch.

### D-06 — Signalling: a separate Socket.IO namespace, state owned by the server

- A new namespace `/calls` on the existing Socket.IO server, through the existing `/socket.io/` nginx location.
- Agents connect with their normal access token. Callers connect with a caller token (D-07). A socket's role is fixed at handshake, and a caller socket can only send events for its own call.
- `/realtime` is not used by callers in any way. Its handshake auto-joins most roles to the `dashboard` room.
- Call state lives in Redis and the server is the only writer. Every transition is checked against the state machine in architecture §4 with a version number. A late or duplicate event is rejected, not applied.
- The caller's SDP offer and ICE candidates are held in Redis only while the call is ringing, so a re-ring to the next agent can reuse them. They are deleted when the call connects or ends, and are never written to Postgres or to logs. The server does not keep DTLS fingerprints: each browser computes the call code from its own view (D-03).
- If Redis is unreachable, `/calls` refuses new calls and the health check reports it. It never falls back to in-memory state.

*Why.* The existing gateway and Redis adapter already work behind nginx. A separate namespace keeps anonymous sockets away from dashboard rooms. A server-owned state machine is what lets ring timeouts, busy and missed work when a browser crashes.

*Cost.* The Redis adapter has to be made strict (P3-T7). Redis becomes required for calls.

### D-07 — Anonymous caller sessions

- `POST /api/calls/session` is public. It takes a solved proof-of-work challenge and the caller's acceptance of the privacy notice. It returns a caller token (JWT, audience `webrtc-caller`, separate secret `CALLER_TOKEN_SECRET`, 20 minutes) and a random `callerRef`.
- The challenge is self-hosted proof-of-work (an ALTCHA-style puzzle), with difficulty set by config. No third-party CAPTCHA: Turnstile, reCAPTCHA and hCaptcha send caller data abroad (D-14).
- Limits per caller IP, held in Redis: 5 sessions a minute, 30 a day, 2 simultaneous calls. Global limit: queue length `CALLS_MAX_QUEUE` (default 40). A caller over a limit gets a plain refusal, not a silent hang.
- The caller may give a first name and a reason from a short list. Both are optional. No phone number, email, NIN or voter-card number is asked for. A free-text field is not offered, because people type personal data into it.
- One caller token holds at most one live call.

*Why.* The public web page is the attack surface. Without limits, one script can fill the queue and ring every agent.

*Cost.* A few hundred milliseconds of client CPU for the puzzle. A determined attacker with many IPs can still queue calls. P12 measures what `CALLS_MAX_QUEUE` protects.

### D-08 — Agents and the agent line

- Who can take web calls: users with role `Call Centre & Helpline Staff`, and only they (revised 9 December 2026: the `web-calls` grant no longer makes other roles answerers). A call to the command centre rings only Call Centre staff whose line is Available.
- Who sees the live call board (metadata only, no audio): Super Admin, User Administrator, and named supervisors.
- Every agent has one **line** in Redis: `offline`, `ready`, `not_ready`, `reserved`, `ringing`, `in_call`, `wrap_up`, `pstn_busy` (architecture §4.2). It replaces the in-memory `callStates` map and is also written by the PSTN softphone, so one line covers both channels.
- An agent is offered a web call only when the line is `ready`, their presence is Online, and their `/calls` socket is connected.
- The agent sees two states only (9 December 2026): **Available** (`ready`) and **Unavailable** (`not_ready`, no reason asked). The other line states are shown but not chosen.
- An agent who lets a call ring out (D-09) is moved to `not_ready` and must press Ready again. Re-ringing an absent agent wastes the caller's time.
- Wrap-up after a web call is 15 seconds by default (`CALLS_WRAP_UP_SECONDS`), then `ready` again. The agent can end it early or extend it to finish a call report.
- Web push is **not** used to wake an agent for a call. A push to a closed tab cannot set up a call within a 30-second ring. Push is used for one notice only: "a web call was missed while you were Ready".

*Why.* The routing in S-8 needs to know who is really free. "Online" in presence only means a tab is open.

- Call Back on a web call in the call history (9 December 2026) places an in-app web call to the original caller's account. It never opens the SIP dialpad. Web-call rows offer neither Save number nor SMS.

*Cost.* Agents learn one new control, the Available / Unavailable switch.

### D-09 — Routing, ring timeout, missed, busy and call waiting

| Situation | Behaviour |
|---|---|
| Caller presses Call, and every agent line is `offline` (nobody on shift) | Refused at once with "The desk is closed" and the hours. End reason `no_agents` |
| Queue is at `CALLS_MAX_QUEUE` | Refused at once: "All lines are busy, please try again in a few minutes". End reason `queue_full`. This is the **busy** case |
| An agent is `ready` | The longest-idle ready agent is reserved and rung |
| No agent is `ready` but some are on calls | The caller waits in the queue. This is **call waiting** (below) |
| Agent does not answer in 30 s (`CALLS_RING_TIMEOUT_SECONDS`) | The offer is withdrawn, the agent goes `not_ready`, and the call goes back to the **head** of the queue and is offered to the next ready agent |
| Agent presses Decline | Same as a timeout, except the agent stays `ready`. Three declines in 10 minutes moves them to `not_ready` |
| Caller has waited `CALLS_MAX_WAIT_SECONDS` (default 300) without an answer | The call ends as `missed`. The caller sees "No one could take your call", and the missed-call count goes up |
| Caller hangs up while queued or ringing | `abandoned` |

**Call waiting** means the caller waits in a queue and sees their position, updated as it changes. Agents see how many callers are waiting and the longest wait. An agent who is already in a call is **not** offered a second one. There is no hold-and-switch in this version (D-18).

**Missed** is counted per call, not per ring. One call rung to three agents and never answered is one missed call, with three ring attempts on its record.

**Glare** cannot happen. Only callers start calls, and only the server assigns them.

Ring and wait timers are delayed BullMQ jobs keyed by call id and attempt number, so a restarted API instance does not lose them.

*Why.* S-8 requires all four cases. Moving an agent to not-ready after a missed ring is standard call-centre practice, and it is what stops a caller being rung through to an empty chair over and over.

*Cost.* Longest-idle needs the time each agent last went `ready`, which is kept in Redis.

### D-10 — Web calls are recorded in the agent's browser

*Changed in 1.1.0.* The source document assumed no recording. The command centre needs the same record of web calls as it has of phone calls, for incident follow-up and disputes.

- **When.** Recording starts when the call is `connected` and runs until it ends, across ICE restarts. There is no recording while the call is queued or ringing.
- **Where.** The agent's browser records two channels, the caller on the left and the agent on the right, so the transcript can say who spoke. Opus WebM at 48 kbit/s.
- **Upload.** A chunk is uploaded to the API every 10 seconds and kept in MinIO in the Abuja DC, in a separate bucket, encrypted at rest. If the agent's tab crashes, at most the last 10 seconds are lost, and the recording is marked `partial`.
- **No agent control.** The agent cannot pause or stop it. A server setting `CALLS_RECORDING_ENABLED` (default `true`) turns recording off for everyone, and the caller notice and badge change with it.
- **The caller is told.** Before pressing Call, in the privacy notice. During the call, by a "Recorded" badge. Whether a spoken announcement is also needed is for the DPO (D-14).
- **Who can play or read it.** The agent who took the call, supervisors, and the DPO. Every play and download is audited. Playback streams through the API, never through a shareable link.
- **Transcription.** In the data centre only (D-19).
- **Separate from the phone desk.** The phone desk's `CallRecorder` and its upload and transcribe endpoints are unchanged. They refuse web calls, so the two paths cannot mix.
- **Still not allowed.** Live listen-in or barge by a supervisor (D-18). It would need a server that decrypts live audio.

*Why.* The same evidence as the phone desk. Recording at the agent's end keeps audio encrypted on the network and keeps any server in the middle unable to hear the call.

*Cost.* Recordings of people calling a campaign's command centre are the most sensitive data the system keeps. They need a lawful basis, a retention period and DPIA coverage (D-14). Each agent uploads about 48 kbit/s during a call. Storage is about 0.36 MB per minute (architecture §9).

### D-11 — Audio settings

- Opus, mono, 48 kHz, 20 ms frames. `useinbandfec=1`, `usedtx=1`, `stereo=0`, `maxaveragebitrate=32000` in the SDP.
- `getUserMedia` with `echoCancellation`, `noiseSuppression` and `autoGainControl` on.
- Step-down ladder (architecture §8). Start at 32 kbit/s. Drop to 20 kbit/s when loss is above 3% for two 10-second windows, and to 12 kbit/s when it is above 8%. Climb back one step after 30 seconds under 1%. Changes go through `RTCRtpSender.setParameters` (`maxBitrate`), with no renegotiation.
- No video track is ever added. The SDP is offer-only audio.

*Why.* This is steps 3 and 4 of the source's ladder. It is all the browser needs for clear speech on a weak mobile network.

*Cost.* FEC adds about 20–30% to the audio bitrate (the source's figure). It is included in the sizing in architecture §9.

### D-12 — Staying connected

- **Media.** On ICE `failed`, the caller side (the offerer) does an ICE restart with fresh TURN credentials, up to 3 times. `disconnected` for more than 4 seconds also triggers a restart. A shorter `disconnected` is left alone: the existing softphone learned that restarting on every blip makes things worse.
- **Signalling.** If a socket drops during a call, the server keeps the call for 20 seconds (`CALLS_SIGNAL_GRACE_SECONDS`). Audio keeps flowing through TURN meanwhile. If the socket comes back, it rejoins the call. If not, and the other side reports no inbound audio, the call ends as `dropped`.
- **Media watchdog.** If either side receives no audio packets for 15 seconds while connected, the call ends as `media_lost`.
- **Page reload.** A caller who reloads keeps their token and their place in the queue for 20 seconds. A connected call does not survive a reload in this version.

*Why.* Network changes (Wi-Fi to 4G) are normal on phones. The source names ICE restart as the fix.

*Cost.* More states and more tests. Architecture §6 lists them.

### D-13 — Measuring quality

- Each browser sends a `getStats` summary every 10 seconds over the signalling socket: round-trip time, jitter, packets lost and received, inbound and outbound bitrate, the audio level, and the selected candidate pair (relay protocol `udp`, `tcp` or `tls`).
- The server estimates MOS from those numbers with a simplified ITU-T G.107 E-model for Opus (architecture §8.2). The estimate is labelled "estimated MOS" wherever it is shown.
- **Setup time** is two numbers, because "under 3 seconds" means nothing if it includes the time a person takes to pick up:
  - **Ring delay**: caller presses Call, with an agent ready → the agent's screen starts ringing. Target ≤ 1 s.
  - **Connect time**: agent presses Answer → both browsers report inbound audio packets. Target ≤ 3 s.
- A **drop** is a call that ends with `dropped`, `media_lost` or `ice_failed` after it was connected. A hang-up by either person is not a drop.

*Why.* S-10 and the source's pass criteria need numbers that can be checked automatically.

*Cost.* About 1 KB per browser every 10 seconds.

### D-14 — Data and the NDPA

| Data | Stored where | Kept |
|---|---|---|
| Call record: id, times of each state, end reason, ring attempts, agent user id, queue wait, setup times, quality summary, ICE relay protocol, caller's optional first name and reason | Postgres `webrtc_calls` | 12 months, then deleted by a daily job |
| State-change log for each call | Postgres `webrtc_call_events` | 12 months, deleted with the call |
| 10-second quality samples | Postgres `webrtc_call_quality` | 30 days |
| Projection row so the existing call-centre screens list the call | `call_history` with `channel = 'webrtc'` | 12 months, deleted by the same job |
| Call recording (two-channel audio) | MinIO bucket `sentinel360-call-recordings` in the Abuja DC, encrypted at rest | 90 days (`CALLS_RECORDING_RETENTION_DAYS`). If the call is linked to an incident or evidence item, it follows that record's retention. DPO to confirm |
| Transcript (machine-made, labelled Caller and Agent) | `call_history.transcript` | 12 months, with the call record |
| Caller IP | Redis only, for rate limits, with a TTL of 24 hours. The call record keeps an HMAC of the IP, keyed by a secret that rotates every 30 days, for abuse investigation inside that window | Raw IP: 24 h. HMAC: with the call record |
| SDP, ICE candidates | Not stored | — |

- All of it stays in the Abuja data centre. No third-party STUN, TURN, CAPTCHA, analytics or transcription service (D-19).
- The caller sees a short privacy notice before the call (that it is recorded and transcribed, what is kept, for how long, who can access it, who the controller is). Pressing Call is the acknowledgement. The lawful basis is set by the DPO in P10-T1.
- The DPO role can export the records for one call and erase them early.
- A Data Protection Impact Assessment covering the recordings and transcripts is written in P0 and signed before go-live (P10-T6).

*Why.* S-6 and the source's 12-month working assumption. Storing as little as possible about anonymous callers is cheaper than protecting it.

*Cost.* Without a phone number there is no way to find "all calls from one person" for a subject-access request. The privacy notice says so, and the caller can quote their call reference instead.

### D-15 — Acceptance test

The programme is done when this passes three runs in a row on the production stack:

- 20 concurrent calls, each held 5 minutes. 40 real Chromium browsers with a recorded speech file as the microphone. Callers run on a mobile network outside the data centre, agents on the office network.
- Every call: ring delay ≤ 1 s, connect time ≤ 3 s.
- No drops (D-13).
- Every 10-second window on both sides: estimated MOS ≥ 4.0, loss < 1%, jitter < 30 ms.
- Server: API and coturn CPU < 50%, no Redis or BullMQ errors, no call left in a non-terminal state after the run.
- Every call has a complete record with the right end reason and duration within ±2 s.
- Every call has a `complete` recording whose length is within ±2 s of the call, with the caller on the left channel and the agent on the right.
- Every recording is transcribed within 60 minutes of the run, and transcription running at the same time does not push any call over the limits above.

A separate impaired-network run (5% loss, 100 ms added delay, 30 ms jitter, 300 kbit/s cap) has to keep every call connected for 5 minutes with estimated MOS ≥ 3.5. It is reported but does not block go-live.

*Why.* The source's pass rule, made measurable by D-13.

### D-16 — Budget per minute stays open

The design does not depend on the number. P8 records bytes relayed per call from coturn, and P12 reports cost per minute at the DC's bandwidth price. The estimate in architecture §9 is about 0.93 MB in and 0.93 MB out of coturn per call-minute with relay-only ICE, at peak bitrate.

The person who owns the budget sets the figure. If it comes in below the measured cost, D-04 (`CALLS_ICE_POLICY=all`) is the first lever.

### D-17 — Rollout and kill switch

- Server flag `CALLS_ENABLED`. When false, the caller page says calls are unavailable and the agent UI hides the web-call controls. Switching it off ends no live call. It refuses new ones.
- Phased rollout: internal agents calling each other (P7 exit), then a pilot with a small agent group and an unlisted caller URL (P11 exit), then public (P12 exit).
- Alerts: coturn down, `/calls` refusing because Redis is down, connect-time p95 over 3 s, drops over 2% in an hour, queue full.

### D-18 — Out of scope

Each of these would need a new version of this file:

- Video, screen share, group calls, SFU
- Native mobile apps, CallKit, PushKit, Android Telecom, FCM
- A PSTN bridge for in-app callers, or call-back to a phone number
- Supervisor listen-in or barge (D-10). Recording and transcription have been in scope since 1.1.0
- Transfer of a web call between agents, hold, a second call while in a call
- Agents calling the public, agent-to-agent calls
- A standby site. The single DC is a known single point of failure (source document, "Risk")

### D-19 — Transcription runs inside the data centre

- **The service.** A self-hosted speech-to-text service, `apps/stt-service` (faster-whisper on CPU), in Compose on an internal network with no route to the internet. The model weights are built into the image.
- **Where it runs.** Not on the server that runs the API and coturn (P0-T8), and with a CPU limit, so transcription cannot slow live calls.
- **How the API uses it.** Through a `TranscriptionProvider`. Web-call recordings always use the local provider. OpenAI is never used for a web call, whatever the settings say.
- **Speed.** Transcription is in the background. Target: every recording from the 20-call test transcribed within 60 minutes.
- **Languages.** The caller page's language is passed as a hint. Whisper is much weaker on Hausa and Yoruba than on English, and Igbo may not be supported at all. Accuracy is measured per language (P9-T4), and a transcript in a language that falls short says "Low accuracy: listen to the recording".
- **Status of a transcript.** It is machine output and labelled as such. It is a search and reading aid, not evidence on its own. The recording is the evidence.
- **The phone desk.** It currently sends recordings to OpenAI's Whisper API in the United States (`CallCenterService.transcribeRecording`), and robocall script translation also goes to OpenAI. This programme moves phone-desk transcription to the local service (P9-T6) once the owner agrees. Until then, that cross-border transfer is for the DPO to review. Translation of robocall scripts carries no call audio and is outside this programme.

*Why.* D-14 keeps caller data in Abuja, and voice recordings are the most sensitive part of it. One local service for both desks also ends the existing transfer of phone-desk audio abroad.

*Cost.* About 7 engineer-days, plus a host with spare CPU. A GPU is not needed at 20 calls, but would cut transcription time sharply if volume grows. Transcripts in Nigerian languages will be less accurate than OpenAI's hosted model may manage, and much less accurate than English.

### D-20 — Calls run as their own service, sized for up to 10,000 calls at once

*Chosen by the owner, 7 December 2026.*

- **A separate service.** Web-call signalling, the queue and router, timers, caller sessions and the board move out of `apps/api` into their own deployable service, scaled and deployed on its own. The API keeps its other work and does not run calls.
- **Shared data.** The service uses the same Postgres and Redis as the API. It reads `users`, writes its own `webrtc_*` tables and the `call_history` projection, and checks the API's sign-in tokens itself (the same secret). It asks the API only for things the API owns, such as notifications.
- **Scale.** Up to about 10,000 calls at once at peak, connected plus waiting. The reason given: about 300,000 field agents, and other users, will make calls.
- **What this changes.**
  - The service must scale out to many instances. Its state is already in Redis and its timers in BullMQ (Phase 4), so instances can be added. Load figures for 10,000 calls replace the 20-call sizing in architecture §9.
  - coturn: all audio is relayed (D-04), at about 125 kbit/s each way per connected call. 10,000 connected calls is about 1.25 Gbit/s each way, so several coturn hosts and a much larger DC request (P0-T4).
  - Recording and transcription (D-10, D-19) sized for 20 calls must be re-sized.
  - Field agents are refused on `/calls` today (P3-T4). Letting them call needs a signed-in caller type, a change to D-06 to D-08 and the DPIA (the caller is identified).
- **Call types (owner, 7 December 2026).** Two kinds of in-app call, over the internet, not the phone network:
  - **Into the command centre:** a signed-in user (a field agent or another user) presses Call and a free call-centre staff member answers, through the queue that is already built. Connected calls are capped by the number of staff answering; the rest wait.
  - **Between users:** a user calls another named user in the app, for example an agent calling their coordinator. This is a new direct-call model: no queue, the callee's app rings, and users need to see who is online (presence).
  - **Not wanted now:** calls out from the command centre to a user's app. The phone desk keeps dialling phone numbers over the SIP trunk as it does today.
- **Who may call whom between users (owner, 7 December 2026): along the reporting line.** Agents call their own coordinators and coordinators call their own agents; everyone signed in can also call the command centre. Not anyone to anyone.
  - **Where the line comes from.** There is no "reports to" field. The line is derived from geography: a user's assigned unit in `geographic_units` (polling unit → ward → LGA → state, through `parent_id`) and their role. An agent's ward coordinator is a user with the LGA/Ward Coordinator role assigned to the agent's ward; the LGA coordinator, one assigned to the agent's LGA; and so on up.
  - **Data this needs.** Coordinators and state leads must be assigned to a real unit id at the right level. Many senior users today hold a label instead (a state name or zone code; 8 of 11 non-agent users in the local data do not resolve to a unit). Only roster agents with a login (`field_agents.user_id`) can call.
  - **Reach (owner, 7 December 2026): one level each way.** Polling-unit agent ↔ ward coordinator ↔ LGA coordinator ↔ state lead. A ward coordinator calls their agents and their LGA coordinator; an LGA coordinator calls their ward coordinators and their state leads; a state lead calls the LGA coordinators in their state.
  - **State lead:** the State Chairman and the National/State Director assigned to that state.
  - **Ward and LGA coordinators:** the one role LGA/Ward Coordinator; the level of their assigned unit (ward or LGA) decides which post they hold.
  - **Empty post:** when nobody holds the post above, the call goes to the next level up (ward → LGA → state lead). The same rule is used to work out who is above a user.
- **How the code is split (engineering choice, 7 December 2026, for the owner to confirm).** One codebase and two programs: the service's code stays under `apps/api/src/calls/` with its own start file, module tree and deployment. A separate package would mean copying the user, notification, call-history and audit entities and keeping them in step by hand, because the repository has no shared packages. The service loads none of the API's other modules, and a test enforces this (plan P5A-T3).
- **Still open:** what a caller sees when the person they call is offline or already on a call. Working assumption until decided: offline shows "Not available" with a button to call the command centre instead; busy shows "On another call" and does not queue.

*Why.* The owner expects call volume far above the 20 calls this plan was sized for, and calls must not share failures, load and deploys with the rest of the API.

*Cost.* Not yet estimated. Depends on who answers.

---

### D-21 — Internal only: no public caller; everyone can call everyone; every call recorded

**Decided 8 December 2026 (product owner).** Web calls are for signed-in internal users only.

- **The public caller is retired.** The `/call` page and its anonymous machinery go: caller tokens (D-03), proof of work, per-IP limits (D-07), the caller privacy-notice gate, the `/call` CSP and service-worker bypass, the pre-call relay check. Every `/calls` socket is a signed-in user. Tokens with the old caller audience are still refused everywhere.
- **Everyone can call everyone** (replaces D-20's reporting-line rule for direct calls and presence reads). Not in the directory, and so not callable person-to-person: Party Member / Supporter and Support Group Leader accounts (`NOT_IN_DIRECTORY`, one list). They can still call the command centre. To confirm with the product owner.
- **Finding people:** one floating Calls button on every page of the signed-in app. Its panel has search (name, role, email), the reporting line pinned first, favourites (kept on the device, per user), recent calls (`webrtc_calls`), and the command centre. A Call button elsewhere (user management first) asks that panel to place the call.
- **Presence:** pushed live for the reporting line, as before; for anyone else the panel reads it in one batch every 15 s while open.
- **Every call is recorded.** The answering side records: the desk agent for command-centre calls (D-10), the callee for direct calls. **Before production:** a staff notice that calls are recorded, and DPO sign-off on recording person-to-person calls and on who may play them back.
- **Kept:** the command-centre queue and the agent desk.

## 3. Open questions

These are the source's open questions, with the assumption this plan builds on and what would change if the answer is different.

| Question | Working assumption | If the answer differs |
|---|---|---|
| Who calls whom | Public → agents (D-01) | Agent → public needs a caller identity and a way to ring a closed page. New decisions on push, and probably native apps |
| Offline or busy callee in a between-user call (D-20) | Offline: "Not available", with a button to call the command centre. Busy: "On another call", no queue | A missed-call notice, a callback request, or a short queue per coordinator |
| Recording | Settled in 1.1.0: recorded in the agent's browser, transcribed in the DC (D-10, D-19) | — |
| Lawful basis for recording, and whether a spoken announcement is needed | DPO decides in P10-T1. Working assumption: the on-screen notice and badge are enough | Add an announcement played to the caller at `connected` (one P7 task) |
| Recording retention | 90 days, longer if linked to an incident or evidence | Change `CALLS_RECORDING_RETENTION_DAYS` |
| Move phone-desk transcription off OpenAI | Yes, in P9-T6, once the owner agrees | Phone desk keeps sending audio to the US. The DPO must approve that transfer |
| Live listen-in | No | Requires a media server that decrypts, which ends S-7. A new architecture |
| Retention | 12 months for records, 30 days for quality samples (D-14) | Change the two config values. P10-T3 tests read them from config |
| Budget per minute | Open (D-16) | Possibly switch D-04 to `all` |
| Second public IP for TURN on 443 | Requested in P0-T4. Not blocking: stage 1 runs on the current IP (D-05) | Use the nginx `ssl_preread` fallback, or stay on stage 1 if the pilot shows under 2% pre-call relay failures |
| Desk hours | 24 hours on election days, configurable | `CALLS_DESK_HOURS` |

---

## 4. Revision table

| Version | Date | Change |
|---|---|---|
| 1.0.0 | 7 December 2026 | First version, from the source document and the codebase analysis |
| 1.0.1 | 7 December 2026 | D-05 split into stage 1 (current IP, ports 3478 and 5349, required) and stage 2 (443 via a second IP or nginx, wanted, not blocking), with the pilot rule for deciding stage 2. Plan phases P0, P1 and P11 updated to match |
| 1.2.0 | 7 December 2026 | D-20: calls become their own service, sharing Postgres and Redis, sized for up to 10,000 calls at once; calls into the command centre and between users along the reporting line |
| 1.3.1 | 9 December 2026 | D-08 revised: only Call Centre staff answer web calls; the desk shows Available / Unavailable only; Call Back on a web call is a web call to the original caller |
| 1.3.0 | 8 December 2026 | D-21: internal only. Public caller retired (D-03, D-07 and Phase 6 superseded); everyone can call everyone (D-20's line rule superseded for direct calls); every call recorded |
| 1.1.0 | 7 December 2026 | Option C chosen: web calls are recorded in the agent's browser (D-10 rewritten) and transcribed inside the DC (new D-19). D-03 claim reworded, D-14 adds recordings and transcripts, D-15 adds recording and transcription checks, D-18 no longer excludes recording. Plan: new Phase 9, phases renumbered |

When a decision changes, the plan phases that cite it re-run their tasks. Closed phases stay closed unless the revision names them.
