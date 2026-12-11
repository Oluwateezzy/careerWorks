# Caller privacy notice — draft

**Status:** DRAFT 0.1 by engineering, for the DPO (plan P0-T5). Final text and lawful basis in P10-T1. Translated into Hausa, Yoruba, Igbo and Nigerian Pidgin in P6-T7.
**Version label for the API:** `pn-0.1-draft` (the caller page sends this back when the caller presses Call)

Constraint: the short notice must fit on a phone screen with at most two scrolls, at the caller page's text size.

---

## Short notice (shown before the Call button)

> **Before you call**
>
> - **This call is recorded and transcribed.** We use the recording to follow up what you report and to check how your call was handled.
> - We keep the recording for **90 days**, and a record of the call (time, length, how it ended, your first name if you give it) for **12 months**.
> - Only the call-desk team and our data protection officer can listen to it. It stays on our servers in Nigeria and is never shared or used for campaigning.
> - We do not ask for your phone number. Giving your name is optional.
> - At the end of the call you'll see a **call reference**. Quote it if you want a copy of your data or want it deleted.
>
> [Full privacy information] · Pressing **Call** means you have read this.

Word count: about 110.

**Measured 7 December 2026** (headless Chrome, 16 px text, with a heading, name and reason fields and the Call button, as the caller page will show it):

| Screen | Content height | Scrolls needed |
|---|---|---|
| Small Android, 360×640 | 811 px | 1 |
| Common Android, 360×780 | 811 px | 1 |
| iPhone, 390×844 | 844 px | 0 |

It passes the two-scroll limit in English. Hausa, Yoruba, Igbo and Pidgin can run longer, so re-measure after translation (P6-T7).

## Full privacy information (linked page)

**Who we are.** [Controller name and address]. Data protection officer: [name, contact].

**What we collect when you call:**
- the recording of the call and a computer-made transcript of it
- the time, length and outcome of the call, and the agent who answered
- your first name, if you choose to give it, and the reason you choose from the list
- your browser type, call-quality measurements, and a scrambled code made from your internet address, used only to stop abuse

**What we don't collect:** your phone number, email, NIN or voter-card number.

**Why.** To deal with what you report, follow up incidents, settle disputes about what was said, run the call desk properly, and prevent abuse. Our legal basis is [DPO to complete].

**How long:**

| Data | Kept for |
|---|---|
| Recordings | 90 days, unless linked to an incident we are following up |
| Call records and transcripts | 12 months |
| Call-quality measurements | 30 days |
| Your internet address | No more than 24 hours |

**Who can see it.** The agent who took your call, named supervisors and our data protection officer. Every time someone listens, it is logged.

**Where it is kept.** On our own servers in Abuja. Your call is encrypted on its way through the internet, and it is not sent to any other company, in Nigeria or abroad.

**Not used for campaigning.** We do not link your call to any membership, canvassing or voter list, and we do not use it for campaign messages or to train AI.

**Your rights.** You can ask for a copy of your data, ask us to delete it, or object, by contacting [route] with your call reference. Without the reference we may not be able to find your call, because we don't know your phone number. You can also complain to the Nigeria Data Protection Commission.

---

## Notes for the DPO

- Decide whether the on-screen notice and badge are enough, or whether a short spoken line should play when the agent answers: "This call is recorded."
- The "not used to train AI" line reflects the plan. Remove it if the organisation will not commit to it.
- If a recording is kept longer because it is linked to an incident, the notice says so in general terms. Decide whether that is enough.
