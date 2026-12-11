# Phase 0 tracker

**Phase:** Approve, prove the network, record the baseline ([plan](../03-implementation-plan.md#phase-0--approve-prove-the-network-record-the-baseline))
**Started:** 7 December 2026
**Rule:** no file under `apps/` changes in this phase.
**Local-first (7 Dec):** development starts locally and nothing goes to production or the DC for now. Tasks that need them are **deferred** to the production readiness gate in the [plan](../03-implementation-plan.md#local-first-development-from-7-december-2026). They don't block local work on Phases 1 to 10.

| Task | Owner | Prepared | Still needed | Status |
|---|---|---|---|---|
| P0-T1 Accept decisions D-01–D-19 | Product owner, call-centre lead, DPO, DC network contact | Decisions v1.1.0, README summary | Review meeting. Record acceptance in the `01-decisions.md` revision table | Not started |
| P0-T2 Live infrastructure | Engineer with server access | `tools/collect-infra.sh`, `baseline/infra.md` pre-filled from the repo | Run the collector. Fill the public IP, NAT, nginx diff and hosts | Deferred (production) |
| P0-T3 Network proof | Engineer + 6 testers | `tools/ice-test/`, `tools/temp-coturn.sh`, `tools/turn-cred.sh`, runbook in `tools/README.md`, `baseline/network-proof.md` | DC test window, test day, clean-up | Deferred (DC) |
| P0-T4 DC request | Engineer | `requests/dc-second-public-ip.md` | Fill placeholders and send. Record answers in `baseline/infra.md` §1 | Ready. Deferred until the team plans a deploy (send about four weeks ahead) |
| P0-T5 DPIA and privacy notice drafts | DPO | `compliance/dpo-brief.md`, `compliance/dpia-draft.md` (inventory covers every D-14 item with purpose, retention and access), `compliance/privacy-notice-draft.md` (measured: at most 1 scroll on a 360×640 screen) | Send to the DPO. The DPO adopts and edits the drafts and answers the brief's decisions 1, 2, 4 and 8 within 2 weeks | Content checks pass (7 Dec). Waiting for the DPO to take ownership |
| P0-T6 Agent baseline | Engineer + call-centre lead | `tools/agents-baseline.sql` (all three queries checked on the dev database, 7 Dec, after fixing a uuid/varchar join), `baseline/agents.md` | Run the queries read-only on **production**. Each agent runs the test page from their desk on test day | SQL ready. Production run deferred |
| P0-T7 Browser matrix | Engineer | `baseline/browsers.md` | Testing happens in P5 and P11 | **Passed 7 Dec**: every listed browser has a status and minimum version, and Opera Mini is unsupported with the message text |
| P0-T8 Transcription host | Engineer with server access | `tools/collect-infra.sh --sample-24h`, `baseline/infra.md` §3 | Run on the candidate host. Choose and record | Deferred (production) |

## Exit checklist

- [ ] P0-T1 to P0-T8 pass their checks in the plan (T7 passed 7 Dec)
- [ ] Decisions accepted (revision table entry with names and date)
- [ ] Relay candidate from all four mobile networks against the DC's public address
- [ ] Hairpin answered yes or no
- [ ] DC has confirmed a date for the stage 1 forwards
- [ ] Temporary relay, forwards and test page removed, and the outside scan is clean
- [ ] `git diff --stat main -- apps/` is empty for this phase's commits

## Order that saves time

1. **Now, while developing locally:** the decisions review (P0-T1) and the DPO pack (P0-T5). Neither touches production.
2. **About four weeks before the first deploy:** send the DC request (P0-T4).
3. **Then:** run `collect-infra.sh` and the agents SQL (P0-T2, T6, T8), then test day (P0-T3) once the DC opens the test window.
