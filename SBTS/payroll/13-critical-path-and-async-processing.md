# SBTS Payroll: Critical Path Analysis and Asynchronous Processing

How a payroll month moves from inputs to published payslips, where it could fail or stall, and how the module now processes it: a queue with retries and dead letters, an outbox, idempotency at every entry point, optimistic concurrency, keyset pagination, structured logging and a REST API.

Decisions: [ADR-0015 to ADR-0022](adr/README.md). Operations: [11-server-deployment-docker.md](11-server-deployment-docker.md).

---

## 1. The critical path

```
inputs open ─► exceptions resolved ─► Ops + HR sign-off ─► LOCK
   │
   ▼
CALCULATE ─► submit ─► APPROVE (+ ICBM postings) ─► OUTPUTS (6 files)
   │                                                     │
   │                                                     ▼
   │                                         BANK FILE ─► submitted ─► OUTCOMES
   │                                                                    │
   └──────── any input change after approval: SUPERSEDE → recalc ◄──────┘
                                                                        ▼
                                                               PUBLISH PAYSLIPS
```

Every step after LOCK depends on the one before it. A delay or failure anywhere stops pay day.

### Measured cost per step (2,000 employees, before this change)

| Step | Time | Transaction | Notes |
|---|---|---|---|
| Calculate | 4.0 s | One, with the version row locked | Must stay all-or-nothing: results, input hash and reconciliation have to agree |
| Submit | 1.8 s | One | Recomputes the input hash |
| Approve | 1.3 s | One | Posts ICBM collections, notifies |
| Six output files | ~8 s total | One each | Deterministic |
| Bank file | 8.8 s | One | Bank verification per payee |
| Record outcomes | 3.7 s | One | |
| **Publish payslips** | **99 s** | **One for all 2,000** | **One PDF per employee, file writes, e-mails** |

### Risks found

1. **Request time limit.** Publishing ran inside the web request. gunicorn stops requests at 120 s, so at about 2,400 employees publishing would fail, and since it was one transaction, it would fail completely.
2. **All-or-nothing retries.** A failure on payslip 1,999 rolled back all 1,998 before it. The user had to click again, and the work restarted from zero.
3. **Side effects inside transactions.** Payslip e-mails were sent before the transaction committed. A rollback left employees with an e-mail about a payslip that doesn't exist, and a retry sent them a second one.
4. **No protection against repeats.** A double click, a browser re-POST after a timeout, or a future API client retrying would all repeat the action. State checks caught some repeats, but they showed the user a confusing error.
5. **Lost updates.** Two people with the run page open could act on figures that had changed since they loaded the page.
6. **Offset paging.** The results page loaded every result into memory, then sliced it. The cost grew with the page number, and rows could shift between pages.
7. **No trace of background behaviour.** There was no correlation between a click and its effects, and no log of failures.
8. **Guessable ids.** Sequential integer ids in URLs and files revealed volumes and invited enumeration.

---

## 2. What changed

### 2.1 Queue with retries and dead letters (ADR-0016)

| Work | Now | Lock | Idempotency key |
|---|---|---|---|
| Calculate | Job `payroll.calculate` (still one atomic transaction) | `run:<id>` | `calculate:<version>:<revision>` |
| Each output file | Job `outputs.generate`, one per file, can run in parallel | — | `output:<version>:<kind>:<revision>` |
| Bank file | Job `bank.generate_batch` | `run:<id>` | `bank:<version>:<revision>:<choices>` |
| Publish payslips | Coordinator `payslips.publish` → chunks `payslips.publish_chunk` (200 each) | `run:<id>` (coordinator) | `publish:<version>`, `publish-chunk:<version>:<n>` |
| Submit / approve / return / withdraw / outcomes | Synchronous (fast, must give an immediate answer) | Row lock + revision | HTTP key |

**Lifecycle**

```
queued ──claim (SKIP LOCKED)──► running ──► succeeded
   ▲                               │
   │      transient error,         ├──► queued (retry at now + 5s·2^n ± 20%, cap 30 min)
   │      attempts left            │
   │                               ├──► dead  (business refusal: at once, no retry)
   └──── replay (Accounting) ◄─────┴──► dead  (attempts exhausted)
                                   worker vanished → reclaimed → queued
```

- Jobs are inserted **in the same transaction** as the change that needs them.
- Each publish chunk commits one payslip at a time and skips payslips that already exist. A crash loses at most one PDF's work, and a re-run continues where it stopped. The chunk that publishes the last payslip marks the version **published**.
- Each attempt is recorded with worker, start time, duration, outcome, error type and message, plus a traceback for unexpected errors.
- When a job is dead-lettered, the person who queued it gets a notification. Accounting can **Replay** a dead job or **Cancel** a queued one. A replay runs with the original actor's permissions re-checked.
- Workers reclaim jobs locked longer than the kind's timeout (for example after a crash or a deploy). SIGTERM lets the current job finish.

### 2.2 Transactional outbox (ADR-0017)

Notifications (submitted, approved, returned, superseded, inputs locked, exceptions awaiting, job failed) and payslip notices and e-mails are written as `OutboxEvent` rows in the business transaction.

- The worker delivers them after commit and retries them with back-off.
- After 8 failed attempts an event is dead-lettered.
- In-app notifications are exactly-once: the notification and the "dispatched" mark commit together.
- E-mails are at-least-once, and `emailed_at` stops repeats.

### 2.3 Idempotency (ADR-0018)

- **Browser:** every payroll form gets a fresh `idempotency_key`, and the page blocks a second submit.
  - The server stores the outcome per user and key.
  - Repeating the same request replays the stored outcome ("This request was already processed").
  - Reusing the key for a different request is refused.
  - A repeat that arrives while the first is still running gets a 409.
- **API:** the `Idempotency-Key` header is required on every POST, and replays return the identical body.
- **Queue:** enqueueing the same job key returns the existing job.
- **Handlers:** every handler can run twice safely.

### 2.4 Optimistic concurrency (ADR-0019)

`PayrollVersion.revision` goes up on every change of status or results.

- Run-page forms send the revision the user saw. If it's stale, the user gets: "Someone else changed this payroll while you were looking at it … reload".
- The API uses `ETag` / `If-Match`.

### 2.5 Keyset pagination (ADR-0021)

Run results, the jobs list and every API list page on a unique order (name or created time, then id) with a signed cursor. Filters run in SQL. Page 20 costs the same as page 1, and nothing is shown twice or skipped.

### 2.6 Logging and monitoring (ADR-0020)

- One structured line per business event, carrying a correlation id from the request through every job and outbox event it causes.
- JSON in production. The lines hold no names, account numbers or per-employee amounts.
- **Background jobs** page: queued, running and dead-letter counts, the oldest waiting job, notifications pending, and per job kind the attempts, failures and average/maximum duration over 24 h.
- `GET /sbts-payroll/jobs/health/` returns JSON for monitoring. It answers 503 when a job has waited more than 10 minutes, a job is stuck or outbox events are dead.

### 2.7 UUID ids (ADR-0015) and REST API (ADR-0022)

- All payroll records have UUID ids.
- API v1 lives at `/sbts-payroll/api/v1/`. It covers runs, results, actions (202 plus a job for long work) and jobs. It uses JWT or session authentication, one company per request, and the same services and rules as the UI.

---

## 3. Running it

| Where | Command |
|---|---|
| Local | `make run` in one terminal and **`make local-worker`** in another |
| Docker | The `worker` service starts with the stack. Scale with `docker compose … up -d --scale worker=3` |
| One-off / scripts | `manage.py payroll_worker --drain` (run until empty) or `--once` |

Without a worker, nothing breaks, but calculations, files and payslips wait as **Queued** and notifications don't go out. The jobs health endpoint reports this.

**Example API session**

```bash
TOKEN=$(curl -s -X POST http://host/api/auth/login/ -d '{"username":"acct.preparer","password":"…"}' -H 'Content-Type: application/json' | jq -r .access)
H="Authorization: Bearer $TOKEN"
curl -s -H "$H" http://host/sbts-payroll/api/v1/runs/                     # list (cursor in "next")
curl -s -H "$H" -X POST -H "Idempotency-Key: $(uuidgen)" -H 'If-Match: "rev-3"' \
     http://host/sbts-payroll/api/v1/runs/<run-id>/calculate/              # → 202 {"id": job, "status": "queued"}
curl -s -H "$H" http://host/sbts-payroll/api/v1/jobs/<job-id>/            # poll until "succeeded" or "dead"
```

(The login URL depends on the platform's JWT route. Any valid SimpleJWT access token works.)

---

## 4. Verification

| What | Test |
|---|---|
| Enqueue is transactional. Same key gives the same job. One active state-changing job per run | `test_jobs.EnqueueTests` |
| Success, transient retry with back-off, exhausted → dead with owner notified, business refusal → dead at once, reclaim of stuck jobs, replay and cancel, company context | `test_jobs.WorkerTests` |
| Chunked publish is idempotent and e-mails once. Outbox retry and dead letter. Dedupe keys | `test_jobs.PublishFanOutTests` |
| HTTP key replay, key reuse refused, in-progress duplicate, stale revision refused | `test_jobs.HttpIdempotencyAndConcurrencyTests` |
| Stable keyset pages with ties, back links, tampered cursor | `test_jobs.KeysetPaginationTests` |
| Correlation id from request to job to log. JSON events. No personal data | `test_jobs.LoggingTests` |
| API: cursor, ETag, required key and replay, If-Match 409, rule errors 400, company isolation, JWT | `test_jobs.APITests` |
| The whole payroll suite with UUID ids (292 tests), plus security sweeps for the new URLs | `make local-test` |
