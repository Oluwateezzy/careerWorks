# Brief for the DPO: web calls to the command centre

**For:** Data Protection Officer
**From:** [Name], CommandCenter engineering
**Date:** [date]
**Decision needed by:** [date]. This is before the caller page is built (Phase 6), and no later than the pilot with real callers (Phase 11)
**Background, if wanted:** [../01-decisions.md](../01-decisions.md), D-10, D-14 and D-19

---

## What we are building

Members of the public will be able to call the command centre's call desk from a web page, using their phone's or computer's browser. They don't need an account or a phone number. A call-centre agent answers in the dashboard.

- **Encrypted on the network.** Our relay server in the Abuja data centre passes the audio along but cannot hear it.
- **Recorded.** The agent's browser records each call once it is answered. The recording is stored encrypted in the Abuja data centre.
- **Transcribed inside the data centre.** A speech-to-text service with no internet access turns the recording into text. No foreign service is involved: no Google, no OpenAI, no CAPTCHA provider, no analytics.
- **No live listening.** No supervisor can listen in while a call is happening.

The callers are told, before they call, that the call is recorded and transcribed.

## Something already happening that needs your review

The **existing phone desk** records every call. When staff transcribe a recording, the audio is sent to **OpenAI in the United States** (its Whisper service). That is a transfer of callers' voices out of Nigeria, and it is happening today.

We propose to move phone-desk transcription to the same in-house service as web calls, so nothing leaves the data centre. The owner's agreement is pending. Until the switch, please review whether the current transfer can continue.

(Robocall scripts are also translated by OpenAI. Those are scripts we wrote, not call audio, so they are not part of this request.)

## What we would keep about web calls

| Data | Why we keep it | How long (proposed) |
|---|---|---|
| **Call recording**: both voices, caller and agent on separate channels | Same record as the phone desk, for incident follow-up, disputes and quality checks | **90 days**. If the call is linked to an incident or evidence item, it follows that item's retention |
| **Transcript**: machine-made text of the recording, labelled Caller and Agent | Searching and reading calls without listening to them all. Marked as machine output, not evidence on its own | 12 months, with the call record |
| Call record: reference number, time of each step, how it ended, wait time, duration, the agent who answered, call-quality figures | Running the desk: missed-call counts, agent workload, quality problems | 12 months |
| Caller's first name, if they choose to give it | So the agent can address them | 12 months, with the call record |
| Reason for calling, chosen from a short fixed list | Routing and reporting | 12 months |
| Browser name and version (for example "Chrome 131") | Fixing technical problems | 12 months |
| A one-way scrambled code (keyed hash) made from the caller's IP address. The key changes every 30 days | Spotting abuse, such as one source flooding the queue | 12 months, with the call record. After 30 days it can no longer be linked to an IP |
| Caller's raw IP address | Rate limits | 24 hours, in memory only, never in the database |
| Quality measurements every 10 seconds | Diagnosing poor calls | 30 days |

**What we would not ask for or keep:** phone numbers, email addresses, NIN, voter-card numbers, free-text messages, location, or the technical connection data exchanged during set-up.

**Who can listen to a recording or read a transcript:** the agent who took the call, named supervisors, and you. Every play and download is logged in the tamper-evident audit trail. Recordings are never shared as links.

Agents' identities and voices are in the recordings too. We assume existing staff arrangements cover agents, with a line added to their notice that web calls are recorded. Please say if you see that differently.

## Decisions we need from you

### 1. Lawful basis for recording and for the call records

**Our suggestion:** legitimate interests for both, with a written legitimate interests assessment. The interests are accountability for how public reports were handled, following up incidents, resolving disputes, and preventing abuse.

The recording is the harder case: it holds a person's voice and what they said. The safeguards we propose are:
- a clear notice before the call
- 90-day retention by default
- access limited to three groups, with every access audited
- no use beyond the desk (decision 4)

**Why not consent:** a caller who refuses would have no way to reach the desk, so consent would not be freely given. And we can't find a caller's data if they later withdraw, unless they quote their call reference.

**Please confirm, or choose another basis.** The privacy notice wording depends on it.

### 2. Sensitive personal data

The NDPA treats political opinions or affiliation as sensitive. A recording of someone calling a political campaign's command centre can reveal their views directly, in their own words. This is more likely than with the call record alone.

**Please tell us:**
- whether you treat the recordings as sensitive data
- if so, which condition applies
- what additional safeguards you need

What we already propose: neutral call reasons, an optional name, no contact details, and short audio retention.

### 3. How callers are told

**Our working assumption:** the notice shown before the call says the call is recorded and transcribed, and a "Recorded" badge stays on screen during the call.

**Please tell us** whether that is enough, or whether you also want a short spoken announcement played to the caller when the agent answers.

### 4. No linking to other data

The platform also holds members, canvassing and voter-contact data. We propose a firm rule: web-call records, recordings and transcripts are not matched or linked to those records, and are not used for campaigning, profiling or training AI models. The only exception is the agent's own call report, using the existing report form.

**Please confirm** this purpose limitation. It will go in the privacy notice and the DPIA.

### 5. Retention periods

We propose:

| Data | Period |
|---|---|
| Recordings | 90 days, or longer if linked to an incident or evidence |
| Transcripts and call records | 12 months |
| Quality measurements | 30 days |
| Raw IP addresses | 24 hours |

Each is a setting and easy to change. **Please confirm**, or give the periods and the reason we should state.

### 6. Privacy notice and controller

The notice must fit on a phone screen. **Please provide or approve:**
- the name of the data controller and how to contact you
- the lawful basis wording
- that the call is recorded and transcribed, who can access it, and for how long
- how a caller makes a request. We propose they quote the call reference shown at the end of the call to [contact route]

It will be available in English, Hausa, Yoruba, Igbo and Nigerian Pidgin.

### 7. DPIA

With recordings of the public in a political context, we believe a DPIA is clearly required. **Please confirm** who owns it. Engineering will supply the data inventory above, the technical safeguards, and the transcription accuracy results per language.

### 8. The phone-desk transfer to OpenAI

**Please decide:**
- whether the current transfer of phone-desk recordings to OpenAI may continue until we switch
- whether we should switch phone-desk transcription to the in-house service as soon as it is ready (our recommendation)

## Safeguards already in the design

- Recording only happens after the call is answered, never while the caller is waiting.
- Agents cannot pause or delete a recording. Only you can erase records early, and that is logged.
- Recordings are in a separate storage area from other evidence, encrypted at rest, with random file names.
- The transcription service has no internet connection and does not log what it transcribes.
- System logs contain no names, IP addresses, transcript text or call set-up data. This is tested automatically.
- A daily job deletes recordings, records and measurements when their retention period ends.
- You can export everything held about one call, including the recording and transcript, and erase it.
- Abuse protection is a small computing puzzle on the caller's device plus per-address limits, so no caller data goes to a CAPTCHA provider.

## Note on transcript accuracy

The transcription service is good in English. It is weaker in Hausa and Yoruba, and may not handle Igbo at all. We will measure accuracy per language with native speakers before launch. Transcripts in a language that falls short will carry a warning to listen to the recording instead. Transcripts are a reading aid. The recording is the record.

## Timeline

| When | What we need |
|---|---|
| [date, about 2 weeks] | Decisions 1, 2, 4 and 8, so the caller page, reason list and transcription switch can be built correctly |
| Before the pilot | Decisions 3, 5 and 6: how callers are told, retention, final notice text |
| Before public launch | Signed DPIA (decision 7) |

We're happy to walk through a demo of the caller page, a recording and the records screen whenever you want.

[Name]
[Role], CommandCenter
[Phone]
