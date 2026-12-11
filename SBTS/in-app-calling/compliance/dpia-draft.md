# DPIA — web calls to the command centre call desk

**Status:** DRAFT 0.2 by engineering (0.2: §0 added, checked against the code on 9 December 2026), for the DPO to review, change and own (plan P0-T5). Signed version required before public launch (P10-T6).
**Date:** [date]
**Controller:** [organisation name]
**DPO:** [name, contact]
**Related:** [dpo-brief.md](./dpo-brief.md), [../01-decisions.md](../01-decisions.md) D-03, D-07, D-10, D-14, D-19

Sections marked **[DPO]** are the DPO's judgement. Engineering has filled in the facts.

## 0. Checked against the code, 9 December 2026 (P10-T6)

Engineering compared this draft with what the code on `feat/webrtc-calls-p2-state` stores. **The draft below was written for public callers. Decision D-21 (8 December 2026) made web calls internal only.** Where the draft and this section differ, this section is what the code does. The DPO should fold it into the sections below before signing.

**Who the data is about.** Signed-in staff only: callers and agents, plus both people in a person-to-person call. There are no members of the public and no anonymous callers. The old rows from anonymous test calls exist only in development.

**What is recorded.** Every web call is recorded: calls to the command centre and calls between two people (D-21). Command-centre calls ring only Call Centre & Helpline Staff who are Available (decided 9 December 2026).

**IP address: nothing is kept.**
- The draft lists a keyed IP hash in `webrtc_calls` and the raw IP in Redis for 24 hours. Neither is done.
- `caller_ip_hmac` stays empty for signed-in callers, and no IP is written to Redis.
- A test (`calls-privacy.spec.ts`) makes a full call from a known IP and searches every table in the database for it. It finds nothing.
- The column is still in the schema. Its removal can be a later migration.

**Name.** `caller_name` is the caller's account name, copied from their profile; it is not typed in. The call reason comes from a fixed list.

**Recording.**
- Two channels in one WebM/Opus file: caller on the left, agent on the right.
- Stored through the API only. Playback is audited for the agent who took the call, supervisors and the DPO.
- **Not encrypted at rest unless `CALLS_RECORDING_SSE` is set** on S3/MinIO. This must be on before production; it is item 4 of the readiness gate.
- Retention is `CALLS_RECORDING_RETENTION_DAYS` (default 90). `CallRetentionService` deletes the object and clears its key and hash. The transcript stays with the record.

**Transcript.**
- Made by stt-service inside the data centre, which has no route to the internet.
- Stored on `webrtc_calls.transcript` and, for command-centre calls, on `call_history.transcript`. It is labelled as a machine transcript, with the languages heard (`transcript_language`).
- stt-service logs sizes and timings only, never text (test).
- Accuracy is not yet measured (P9-T4). Until it is, every web-call transcript is shown with "Low accuracy: listen to the recording".
- Whisper has no Igbo and no Nigerian Pidgin. Those transcripts will be poor, and Pidgin is labelled English.

**Retention, enforced by a daily job (P10-T3, tested):**
- Call records and events: 365 days.
- Quality samples: 30 days.
- Recordings: 90 days.
- A call linked to an incident (through its call log) or to an evidence item is kept, recording and record, until that link's own retention applies.

**Transfers.** None for web calls. The phone desk still sends audio to OpenAI (`TRANSCRIPTION_PROVIDER=openai`) until the owner agrees to switch (P9-T6). The switch is built and tested.

**Data subject rights (P10-T4).** The DPO has `GET /api/calls/records/:id/export` and `DELETE /api/calls/records/:id`, plus Export and Erase in the records list.
- Export returns the record, events, samples, transcript and recording.
- Erase removes the rows in `webrtc_calls`, `webrtc_call_events`, `webrtc_call_quality` and `call_history`, and deletes the recording object.
- Both are audited (`calls.record.exported`, `calls.record.erased`). Supervisors see the list but cannot export or erase.

**Logs (P10-T5, tested).** A full call leaves no IP, no caller name, no SDP fingerprint and no ICE candidate in the API's logs.

**Staff notice (P10-T1).** It is in the code as `apps/api/src/calls/notice/recording-notice.ts`, version 1. It is served by `/api/calls/config`, linked from the Calls panel and marked draft until the DPO signs it off. Its text must match §4 and §6 once the DPO has set the lawful basis.

---

## 1. Why a DPIA

- **New technology:** a new public channel. Anyone can contact the command centre without an account.
- **Context:** a political campaign. A recording of a caller can reveal their political views, which the NDPA treats as sensitive.
- **Scale:** high volume is expected around elections.
- **What is kept:** voice recordings and machine transcripts of members of the public.

## 2. Description of the processing

| Item | Detail |
|---|---|
| Purpose | Running a public call desk: taking reports and questions, following up incidents, resolving disputes about what was said, quality and workload management, abuse prevention |
| Data subjects | Members of the public who call. Call-centre agents |
| Data | See §3 |
| Sources | The caller (voice, optional first name, chosen reason). The caller's browser (IP address, browser name, call-quality measurements). The agent's browser (recording) |
| Recipients | Call-centre agents (their own calls), named supervisors, the DPO. No third parties |
| Processors | None outside the controller. All processing is on the controller's servers in the Abuja data centre |
| Transfers outside Nigeria | **None** for web calls. Note: the existing phone desk sends recordings to OpenAI (US) for transcription. The plan removes this transfer (P9-T6) **[DPO: review until then]** |
| Technology | Browser-to-browser audio encrypted in transit (DTLS-SRTP) through a relay in Abuja that cannot decrypt it. Recording made in the agent's browser. Transcription by a self-hosted speech-to-text service with no internet access |

## 3. Data inventory

| Data | Purpose | Kept where | Retention (proposed) | Access |
|---|---|---|---|---|
| Call recording (two channels) | Follow-up of reports and incidents, disputes about what was said, quality checks | MinIO, separate bucket, encrypted at rest | 90 days, or the linked incident or evidence item's retention | Agent who took the call, supervisors, DPO. Every access audited |
| Transcript (machine-made) | Searching and reading calls without listening to all of them | Postgres `call_history` | 12 months | Same |
| Call record (times of each step, outcome, agent, wait, setup times, ring attempts, relay protocol, quality summary) | Running the desk: missed calls, workload, quality, accountability | Postgres `webrtc_calls` | 12 months | Supervisors, DPO. Agents see their own |
| State-change log for each call | Accountability and fault-finding for how a call was routed | Postgres `webrtc_call_events` | 12 months, deleted with the call | Supervisors, engineers, DPO |
| Projection row on the call-centre screens | Showing web calls in the existing history and agent statistics | Postgres `call_history` (`channel = 'webrtc'`) | 12 months | Same as the call record |
| First name (optional), reason (fixed list) | Addressing the caller, routing and reporting | Postgres `webrtc_calls` | 12 months | Same as the call record |
| Browser family and version | Fixing technical problems | Postgres `webrtc_calls` | 12 months | Supervisors, engineers |
| Keyed hash of IP (key rotated every 30 days) | Investigating abuse within a 30-day window | Postgres `webrtc_calls` | 12 months. Unlinkable after 30 days | DPO and security only. Never shown in the UI |
| Raw IP | Rate limits against flooding | Redis (memory) | 24 hours | System only |
| Quality samples every 10 s | Diagnosing poor calls | Postgres `webrtc_call_quality` | 30 days | Supervisors, engineers |
| Audit events (who played or exported what) | Proving access to recordings was proper | Audit chain | Per the audit retention policy **[DPO]** | Auditors, DPO |

**Not collected:** phone number, email, NIN, voter-card number, free text, location, connection set-up data (SDP/ICE).

## 4. Lawful basis **[DPO]**

Proposed: legitimate interests (NDPA), for both records and recordings, with a legitimate interests assessment attached as an annex. Consent was considered and rejected: it is not freely given when the desk is the only route, and withdrawal can't be honoured without an identifier.

If recordings are sensitive personal data (§5, risk R2), the condition relied on: **[DPO]**

## 5. Risks and measures

Likelihood and severity are engineering's first estimate. **[DPO]** to confirm.

| # | Risk to the people concerned | Likelihood | Severity | Measures | Residual |
|---|---|---|---|---|---|
| R1 | A recording is played or copied by someone without a need to | Medium | High | Role-based access. Playback only streamed through the API, never as a shareable link. Every play audited. Separate bucket. Encryption at rest | Low |
| R2 | Political views revealed in recordings are used against the caller, or for profiling or campaigning | Medium | High | Purpose limitation: no linking to member, canvassing or voter data, and no campaign use (a written rule plus a design with no join path). Neutral reason list. Name optional. 90-day audio retention | **[DPO]** |
| R3 | A caller does not realise the call is recorded | Medium | Medium | Notice before the call. "Recorded" badge during it. Optional spoken announcement **[DPO]** | Low |
| R4 | Data is kept longer than needed | Medium | Medium | Automatic daily deletion, tested. Retention periods are settings | Low |
| R5 | Audio leaves Nigeria through a third-party service | Low for web calls. **Happening now** for phone-desk transcription | High | Self-hosted relay, speech-to-text and abuse protection. Transcription service has no internet route. Phone desk switched in P9-T6 | Low after P9-T6 |
| R6 | Transcript errors (weak Hausa, Yoruba, Igbo accuracy) lead to wrong conclusions about what a caller said | High | Medium | Transcripts labelled machine-made. Low-accuracy warning per language. The recording is the record | Medium **[DPO]** |
| R7 | A caller's IP address is exposed to an agent, or an agent's to a caller | Low | Medium | All media relayed (D-04). IPs never shown | Low |
| R8 | Someone floods the desk or harvests agents' time | Medium | Low | Proof-of-work, per-IP limits, queue cap | Low |
| R9 | Breach of the server | Low | High | Encryption at rest for recordings, hashed IPs, minimal data, existing security monitoring (SOC) | Medium **[DPO]** |
| R10 | Agents' own voices and performance data are used unfairly | Low | Medium | Staff notice updated. Access limited to supervisors **[DPO]** | Low |

## 6. Data subject rights

- **Information:** a short notice before every call (see `privacy-notice-draft.md`).
- **Access, erasure and objection:** the caller quotes the call reference shown at the end of the call. The DPO can export or erase one call's data. Without a reference, a request can only be matched by date, time and first name, if one was given. The notice says so.
- **Rectification:** call records are factual logs. A transcript error is handled by a note from the DPO, since the recording is the record.

## 7. Consultation and sign-off

| Who | View | Date |
|---|---|---|
| Call-centre lead | | |
| Engineering lead | | |
| Security / SOC | | |
| DPO: conclusion and sign-off **[DPO]** | | |

## Annexes

- A. Legitimate interests assessment **[DPO]**
- B. Transcription accuracy per language (from P9-T4)
- C. Retention job test evidence (from P10-T3)
