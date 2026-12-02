# SBTS Payroll: Server Deployment with Docker

> **Updated 2026-11-24:** seeding uses the four SBTS roles and the single SBTS company (§5, §9). Roles and pages: [14-pages-roles-and-access.md](14-pages-roles-and-access.md).

This guide puts NexusHR with the SBTS Payroll module on a Linux server using Docker, then loads the **test users and the October 2026 test month** so QA can follow [12-qa-test-guide.md](12-qa-test-guide.md).

It uses the production Docker setup that ships with the project:

- `docker-compose.yml` + `docker-compose.prod.yml`
- gunicorn, PostgreSQL 16, Redis and nginx
- `DEBUG` switched off

The only difference from a real production server is the test data, and section 9 explains how to remove it.

> **Never load test users on the real production database.** They have known passwords.

---

## 1. What you need

- A Linux server (Ubuntu 22.04/24.04 or similar) with **2 CPU, 4 GB RAM and 20 GB disk** as a minimum for QA.
- **Docker 24+** and **Docker Compose v2.24+**. Check with `docker --version` and `docker compose version`.
- **Git**, or another way to copy the project folder to the server.
- A host name or IP address that testers will use, e.g. `payroll-qa.sbts.local` or `10.60.110.50`.
- A free port for nginx: **80**, or **8088** by default (set with `NGINX_PORT` in `.env`). PostgreSQL and Redis are **not** exposed.
- Check the port is free first: `ss -ltnp | grep -E ':(80|8088|8000) '`. **Asterisk / FreePBX servers already use 8088** for their own web interface, so on those pick another port, e.g. `NGINX_PORT=8090`.

What runs:

| Container | Purpose |
|---|---|
| `web` | The application (gunicorn on port 8000 inside the network). Runs database migrations and collects static files on every start |
| `db` | PostgreSQL 16, data in the `postgres_data` volume |
| `redis` | Cache and sessions, data in the `redis_data` volume |
| `worker` | The SBTS payroll **background worker**. It runs calculations, report files, bank files, payslip publishing and notifications, retries failures and keeps a dead-letter list. It doesn't run migrations; it waits for `web` to be healthy |
| `nginx` | Public entry point. Serves static files. Everything else, including `/media/`, goes to the app so permission checks always apply |

---

## 2. Get the code onto the server

```bash
sudo mkdir -p /opt/nexushr && sudo chown $USER /opt/nexushr
git clone <your repository URL> /opt/nexushr
cd /opt/nexushr
git checkout main          # or the release tag being tested
```

---

## 3. Create the `.env` file

The production overlay reads its settings from `/opt/nexushr/.env`. Create it as follows, replacing every `CHANGE-ME` value.

```bash
cd /opt/nexushr
cat > .env <<'EOF'
# --- core ---
DEBUG=False
SECRET_KEY=CHANGE-ME-long-random-string
ALLOWED_HOSTS=payroll-qa.sbts.local,10.60.110.50
CSRF_TRUSTED_ORIGINS=http://payroll-qa.sbts.local,http://10.60.110.50,http://10.60.110.50:8088
TIME_ZONE=Africa/Lagos
SECURE_SSL_REDIRECT=0

# --- database (the "db" container) ---
POSTGRES_DB=nexushr
POSTGRES_USER=nexushr
POSTGRES_PASSWORD=CHANGE-ME-db-password
DATABASE_URL=postgresql://nexushr:CHANGE-ME-db-password@db:5432/nexushr
DB_INIT_PASSWORD=CHANGE-ME-another-random-string

# --- redis (the "redis" container) ---
REDIS_PASSWORD=CHANGE-ME-redis-password
REDIS_URL=redis://:CHANGE-ME-redis-password@redis:6379/0

# --- SBTS payroll ---
SBTS_PAYROLL_ENABLED=True
COMPANY_SCOPED_PERMISSIONS=True

# --- web server ---
GUNICORN_WORKERS=3
NGINX_PORT=8088            # host port testers use; pick a free one (8088 clashes with Asterisk)
EOF
chmod 600 .env
```

Generate the random values with:

```bash
python3 -c "import secrets; print(secrets.token_urlsafe(50))"
```

Rules that cause most first-day problems:

- The password in `DATABASE_URL` must be **the same** as `POSTGRES_PASSWORD`. The same goes for `REDIS_URL` and `REDIS_PASSWORD`. If a password contains `@`, `:` or `/`, generate another one: those characters break the URL.
- `ALLOWED_HOSTS` holds host names or IPs only, **without** `http://`.
- `CSRF_TRUSTED_ORIGINS` holds **full** addresses **with** `http://` or `https://`, and the port if it isn't 80/443. Every address testers type in their browser must be listed, or logins fail with "CSRF verification failed".
- `SBTS_PAYROLL_ENABLED=True` is required. Without it the payroll menu is hidden and every payroll page returns 404.

**Port.** nginx listens on the host port in `NGINX_PORT` (default **8088**). To use port 80, set `NGINX_PORT=80` and remove `:8088` from `CSRF_TRUSTED_ORIGINS`. Whatever port you choose, `CSRF_TRUSTED_ORIGINS` must contain the exact address testers type, port included.

**Database user.** PostgreSQL creates `POSTGRES_USER` and `POSTGRES_DB` only the **first** time the `postgres_data` volume starts. Changing them later has no effect on an existing volume. The commands in this guide therefore read the user and database from the container (`$POSTGRES_USER`, `$POSTGRES_DB`) instead of assuming `nexushr`.

---

## 4. Build and start

```bash
cd /opt/nexushr
make prod
# same as: docker compose -f docker-compose.yml -f docker-compose.prod.yml up --build -d
```

> Always start with **both** files (or `make prod`). `docker compose up` on its own uses only `docker-compose.yml`: it starts in development mode, puts the app on port 8005 and does **not** start nginx (you will see 4 containers instead of 5).

The first build takes 5–10 minutes. Then check:

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml ps
```

All five containers (`web`, `worker`, `db`, `redis`, `nginx`) should show `running`, and `web` should show `(healthy)` after about a minute. To watch the start-up:

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml logs -f web
```

You should see `PostgreSQL is ready!`, the migrations, `collectstatic`, then gunicorn `Booting worker`. Press Ctrl+C to stop following the log; the containers keep running.

To save typing, the rest of this guide uses an alias:

```bash
alias dc='docker compose -f docker-compose.yml -f docker-compose.prod.yml'
```

Health check:

```bash
curl -s http://localhost:8000/health/      # the app directly → {"status": "ok"} or similar
curl -s http://localhost:${NGINX_PORT:-8088}/health/   # through nginx (same answer)
dc logs --tail=20 worker                   # → "worker.started", then job lines
```

### The background worker

Calculations, report files, bank files and payslip publishing are queued and run by the `worker` container. Notifications and payslip e-mails go out through it too. It is described in [13-critical-path-and-async-processing.md](13-critical-path-and-async-processing.md).

- **More throughput:** `dc up -d --scale worker=3`. Workers never pick up the same job twice.
- **Monitoring:** log in as a payroll user and open `http://<server>:8088/sbts-payroll/jobs/health/`. It returns JSON with queue counts, the oldest waiting job and per-kind timings. HTTP 503 means unhealthy: a job has waited more than 10 minutes, a job is stuck, or notifications are failing. The same figures are on the **Background jobs** page.
- **Failed jobs:** they appear as "Failed (dead letter)" on the Background jobs page, and the person who started the job gets a notification. After fixing the cause, Accounting can click **Replay**.
- **Logs:** one JSON line per event (`job.enqueued`, `job.succeeded`, `job.retry`, `job.dead`, …) on stdout, each with a `correlation_id` that matches the web request's `X-Request-ID` response header. `PAYROLL_LOG_LEVEL=DEBUG` gives more detail, and `PAYROLL_LOG_FORMAT=text` gives readable lines.
- **Stopping:** `dc stop worker` lets the current job finish (up to 2 minutes). Jobs started meanwhile wait as Queued and run when the worker is back. A worker that crashes mid-job is detected, and the job is retried.

---

## 5. Load the test users and the test month

Both commands refuse to run when `DEBUG=False` unless `--force` is given, which protects real databases. `--force` is correct here because this is a QA server.

**5.1 SBTS and the four logins:**

```bash
dc exec web python manage.py seed_sbts --force --password 'CHANGE-ME-password'
```

This creates the SBTS company (the only one) and one login per role: `test.superadmin` (Super admin), `test.admin` (Admin), `test.hr` (HR), `test.employee` (Employee). All test data carries the `test` prefix; see [17-production-test-data.md](17-production-test-data.md).

**5.2 The October 2026 test month:**

```bash
dc exec web python manage.py load_payroll_demo --stage inputs --force --password 'Test@1234'
```

This runs 5.1 for you (the four logins get the password you pass) and adds:

- **Test employees D01–D11:** monthly and hourly staff, a joiner, a leaver, maternity, PAYE support, missing bank details and loan cases. Employees log in with their e-mail (e.g. `test.d01@sbts.test` for TEST Ada Okafor, `test.d03@sbts.test` for TEST Chidi Nwosu) and the same password.
- **Test PAYE and pension tables and a payroll policy.** These are TEST figures, not Accounting's approved ones.
- **October 2026 inputs:** attendance with exceptions to resolve, joiner/leaver events and adjustments.
- **Five ICBM loans** in different states.

`--stage inputs` is what QA needs: nothing has been processed yet, so testers do every step themselves. The other stages are for demos:

| Stage | State after loading |
|---|---|
| `inputs` | Month open. Exceptions, events and adjustments waiting (QA starts here) |
| `ready` | Inputs resolved, signed off and locked. Payroll not yet calculated |
| `approved` | Monthly and hourly payroll calculated and approved |
| `published` | Outputs, bank file, payment results and payslips all done |

**5.3 Check it worked:**

Open `http://<server>:<NGINX_PORT>` (default 8088), log in as `acct.preparer` / `Test@1234` and check:

- the sidebar has **SBTS Payroll**
- **Monthly Inputs** lists **October 2026**

Log out, log in as `test.d01@sbts.test` / `Test@1234` and check:

- **SBTS Payroll › My Payslips** opens and says there are no payslips yet

### Start QA again from a clean month

```bash
dc exec web python manage.py load_payroll_demo --stage inputs --reset --force --password 'Test@1234'
```

`--reset` deletes **only** the test data the seed created (test employees, users, rate tables, the October period, loans, runs and outputs) and loads it fresh. Do this before each full QA cycle.

---

## 6. Optional settings

**HTTPS.** Put the server behind your TLS terminator (company load balancer, or certbot with a host nginx). Then:

1. Set `SECURE_SSL_REDIRECT=1`.
2. Change `CSRF_TRUSTED_ORIGINS` to the `https://` address.
3. Run `dc up -d`.

**E-mail for payslips.** When payslips are published, employees get an in-app notification and, if mail is set up, an e-mail. Mail is configured in the application (*Settings › Mail server*, as `admin`). Without it, publishing still works and the e-mail is simply skipped.

**Big payrolls.** Publishing creates one PDF per employee, about 0.05 s each, which is about 100 s for 2,000 employees. gunicorn stops a request after 120 s (`timeout` in `docker/gunicorn.conf.py`). For more than about 1,500 employees, raise that timeout before go-live. For QA (12 employees) nothing is needed.

---

## 7. Updating the server to a new version

```bash
cd /opt/nexushr
git pull                       # or check out the new release tag
dc up --build -d               # rebuilds, then migrations run automatically on start
dc logs --tail=50 web          # confirm "Booting worker" and no errors
```

Users stay logged in, and data, uploads and generated files stay in their Docker volumes.

---

## 8. Backups and restore

**Back up** (run daily on QA, and before every update):

```bash
mkdir -p ~/backups
dc exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -Fc "$POSTGRES_DB"' > ~/backups/nexushr-$(date +%F).dump
docker run --rm -v nexushr_media:/m -v ~/backups:/b alpine \
  tar -czf /b/media-$(date +%F).tgz -C /m .
```

The media volume's name starts with the folder name, here `nexushr_media`. Check it with `docker volume ls`.

**Restore** (this replaces the current data):

```bash
dc stop web nginx
dc exec -T db sh -c 'dropdb -U "$POSTGRES_USER" "$POSTGRES_DB" && createdb -U "$POSTGRES_USER" "$POSTGRES_DB"'
dc exec -T db sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner' < ~/backups/nexushr-2026-11-16.dump
docker run --rm -v nexushr_media:/m -v ~/backups:/b alpine \
  sh -c "rm -rf /m/* && tar -xzf /b/media-2026-11-16.tgz -C /m"
dc start web nginx
```

**Prove the restore is good.** Every payroll file is checked against the fingerprint saved when it was created:

```bash
dc exec web python manage.py payroll_verify_artifacts
# OK: N file(s) checked, 0 problem(s)
```

---

## 9. Turning a QA server into production

Don't reuse a QA database for production. Start from a **new, empty** database (new `postgres_data` volume) and:

1. Create SBTS and the first logins. Test data may be loaded for QA (it carries the `test` prefix and stays out of real payroll), but remove it with `remove_test_data --apply` before go-live.
2. Add real people in *Employee › Employees* (they start as Employee) and give HR and Admin roles in *Settings › Users & Roles*.
3. Load Accounting's **approved** PAYE and pension tables and policy (Statutory Config, maker and checker).
4. Run the go-live check and fix every FAIL:

   ```bash
   dc exec web python manage.py payroll_go_live_check --company "SBTS" --date 2027-01-31
   ```

   On a QA server this check **fails on purpose**, because of the test logins and test rate tables.
5. Follow the signed checklist in [10-go-live-and-hypercare.md](10-go-live-and-hypercare.md).

---

## 10. Problems and fixes

| What you see | Cause | Fix |
|---|---|---|
| "Bad Request (400)" in the browser | The address isn't in `ALLOWED_HOSTS` | Add the host or IP to `ALLOWED_HOSTS` in `.env`, then `dc up -d` |
| "CSRF verification failed" on login | The exact address (scheme, host and port) isn't in `CSRF_TRUSTED_ORIGINS` | Add it, e.g. `http://10.60.110.50:8088`, then `dc up -d` |
| `web` keeps restarting, log says `PostgreSQL not available` | Wrong `DATABASE_URL` host or password | Host must be `db`. Password must equal `POSTGRES_PASSWORD` |
| `web` log: `password authentication failed` after changing `POSTGRES_PASSWORD` | PostgreSQL keeps the password from its **first** start | Put the old password back, or (QA only) `dc down -v` to delete all data and start again |
| 502 Bad Gateway from nginx | `web` not healthy yet, or crashed | `dc logs --tail=100 web` |
| No **SBTS Payroll** in the sidebar | `SBTS_PAYROLL_ENABLED` isn't `True` | Fix `.env`, then `dc up -d` |
| Payroll page says "Select one company" | The user picked "All my companies" in the company switcher | Choose a single company. Payroll roles are per company (by design) |
| `Refusing to seed with DEBUG=False` | Missing `--force` | Add `--force` (QA servers only) |
| Reminder notifications arrive more than once | Each gunicorn worker runs its own background scheduler | Harmless on QA. `GUNICORN_WORKERS=1` avoids it on small servers |
| Calculations, files or payslips stay **Queued** | The `worker` container isn't running | `dc ps worker`, `dc logs --tail=50 worker`, `dc up -d worker` |
| A job shows **Failed (dead letter)** | A business rule refused it (message shown), or it failed 3–5 times | Read the message on the job page. Fix the cause (e.g. bank details), then **Replay** |
| Port 8088 already in use, or `curl :8088` answers with another product (e.g. "Asterisk") | Another service owns that port | Set `NGINX_PORT` to a free port in `.env`, add it to `CSRF_TRUSTED_ORIGINS`, then `dc up -d` |
| Only 4 containers, no `nginx`; app on port 8005 | Started with `docker compose up` (development file only) | `dc down`, then `make prod` (or the `dc` alias with both files) |
| `pg_dump: role "nexushr" does not exist` | The database volume was created with a different `POSTGRES_USER` (default `horilla_user`) | Use the commands in section 8, which read `$POSTGRES_USER`. Check with `dc exec db env \| grep POSTGRES` |

Useful commands:

```bash
dc ps                                     # container status
dc logs -f web                            # follow the app log
dc exec web python manage.py shell        # Django shell
dc exec db sh -c 'psql -U "$POSTGRES_USER" "$POSTGRES_DB"'   # database shell
dc restart web                            # restart the app only
dc restart worker                         # restart the background worker
dc exec web python manage.py payroll_worker --drain   # run all queued jobs now (one-off)
dc down                                   # stop everything (data is kept)
dc down -v                                # stop and DELETE all data (QA only!)
```
