# Request to the data centre: firewall rules for a TURN relay, and a second public IP

**For:** Data centre network team, Abuja
**From:** [Name], [role], CommandCenter engineering
**Date:** [date]
**Plan reference:** P0-T2, P0-T3, P0-T4 in [../03-implementation-plan.md](../03-implementation-plan.md). Decision D-05, stages 1 and 2

Fill in the bracketed fields before sending. Everything below the line is the message.

---

**Subject:** Request: firewall rules for a voice relay on our current IP, plus one additional public IPv4 (commandcenter.com.ng)

Hello [DC contact],

We are adding browser-based voice calls to the CommandCenter platform hosted with you. The audio goes through a relay server (coturn, a standard open-source TURN server) on our existing host. We have two requests with different priorities.

### Priority 1 — required now: forward relay ports on our current public IP

This is what our work depends on. Please forward these ports on our **current** public IP to our existing host:

| Protocol | Ports | Purpose |
|---|---|---|
| UDP | 3478 | Relay signalling (TURN/STUN) |
| TCP | 3478 | Relay over TCP, for networks that block UDP |
| TCP | 5349 | Relay over TLS |
| UDP | 49152–49407 (256 ports) | Relay audio |

Allow traffic from any source address, with stateful replies. The relay also sends UDP from 49152–49407 to callers' addresses on any port.

Please also make sure there is no UDP inspection or rate limiting on these ports: no SIP ALG, no UDP flood protection that drops a steady 50 packets per second per flow, and a UDP session timeout of at least 60 seconds.

**Test window first.** Before the permanent rules, could you open UDP and TCP 3478, TCP 5349 and UDP 49152–49215 on the current IP for one day? We will test from the mobile networks, tell you when to remove them, and confirm afterwards that they are closed.

### Priority 2 — wanted, not urgent: one additional public IPv4

Some networks (offices, hotels, guest Wi-Fi) allow nothing out except port 443. To reach callers on those networks, the relay has to listen on TCP 443. Port 443 on our current IP is already used by our website, so this needs a second public IP for `turn.commandcenter.com.ng`.

- **Preferred:** assigned directly to an interface on our server, with no NAT.
- **Otherwise:** a 1:1 static NAT to a second private address on the same host. Please tell us which private address to configure.
- **Inbound:** TCP 443, and the same ports as priority 1 so the relay can move to the new IP completely.

This does not block us. If it can't be done, or will take a long time, please just tell us and we will plan around it.

### Questions

1. **Can you confirm our current public IP and its mapping?** Our configuration says `41.222.211.188` maps to `10.60.10.111`. An older note mentions `102.164.35.206`. Which addresses are assigned to us, and to which host?
2. **Does your firewall support hairpin NAT** (NAT loopback)? If our server sends a packet to its own public IP, does the packet come back in to the server? If you're not sure, we can test it during the test window.
3. **What is the lead time** for priority 1, and separately for priority 2?
4. **How is our bandwidth billed** (per GB, a committed Mbit/s rate, or flat), and what burst capacity is there on election days?

### What to expect on the wire

The relay carries only encrypted voice. At our first target of 20 simultaneous calls, that is about **2.5 Mbit/s in and 2.5 Mbit/s out**, in small UDP packets (about 150 bytes, about 50 per second per call direction). Each call uses 2 relay ports, and the traffic is steady for the length of a call, typically 5 minutes.

If it's easier to discuss, call me on [phone] or reply with a time.

Thank you,
[Name]
[Role], CommandCenter
[Phone]

---

## Notes for us, not for the DC

- **Priority 1 blocks Phase 1. Priority 2 blocks nothing.** D-05 stage 2 is decided after the pilot (P11-T5). It is done earlier only if an agent network allows only port 443 out (P0-T6).
- **If there is no second IP when stage 2 is needed:** use the nginx `ssl_preread` fallback in D-05, tried on staging first.
- **If hairpin is "no":** P1-T5 needs a fix from the list in architecture §9.
- **Port range:** 49152–49407 must match `min-port` and `max-port` in `apps/turn/turnserver.conf.template` (P1-T2 tests this). Don't repeat the Asterisk mismatch, where RTP is configured for 10000–10100 but only 10000–10050 is published.
- **Recording the answers:** put them in `baseline/infra.md` (P0-T2) and the billing answer in the cost report (P8-T7).
