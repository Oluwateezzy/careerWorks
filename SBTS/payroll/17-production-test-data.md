# Production: deploy, test with marked test data, remove it

For whoever runs the Docker server. Commands assume you are in `/opt/nexushr` and use the aliases below.

```bash
alias dc='docker compose -f docker-compose.yml -f docker-compose.prod.yml'
```

---

## 1. Before deploying the new `main`

The new version runs these migrations automatically when the web container starts. **They can't be undone:**

| Migration | What it does |
|---|---|
| `base 0014` | Deletes the old roles (HR Manager, Payroll Manager, Recruiter, Payroll: … roles). Everyone becomes **Employee**; superusers stay **Super admin**. |
| `base 0015` | Drops the Recruitment, Onboarding, Project and Helpdesk tables, and the WhatsApp, LDAP, Meet, Outlook, face-detection and geofencing data. |
| `sbts_payroll 0006, 0007` | Adds work notes and employee loan requests (new tables only). |

1. **Back up first** (database and files):

   ```bash
   mkdir -p ~/backups
   dc exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -Fc "$POSTGRES_DB"' > ~/backups/prod-$(date +%F).dump
   docker run --rm -v nexushr_media:/m -v ~/backups:/b alpine tar -czf /b/media-$(date +%F).tgz -C /m .
   ```

2. If anyone still needs recruitment, onboarding, project or helpdesk records, export them now.
3. Deploy: `git pull && dc up --build -d && dc logs --tail=50 web`.
4. **Give roles back.** As Super admin, go to *Settings › Users & Roles* and make your HR people **HR** and your managers **Admin**. Everyone else is already Employee.

The old version is kept on the branch `main-backup-2026-11-24`. To go back, restore the backup from step 1. Checking out the old code alone doesn't bring back the dropped tables.

---

## 2. Remove the old test data from production

`remove_test_data` removes only test data. It recognises it in two ways:
- the `test` prefix: logins `test.*`, badges `TEST-…`, names starting "TEST", and test months;
- the older, unprefixed seed data: e-mails ending `@sbts.test`.

`superadmin` and `admin` are kept.

It removes:
- those people and everything they own: attendance, leave, payroll profiles, loans, runs and payslips;
- the test month;
- the `[TEST]` holidays, leave types and shifts, and the TEST tax/pension tables and policy.

Real people and records stay:
- If a test login appears on a real record (for example "approved by hr"), that mention is cleared.
- If a real record can't exist without the test login, the login is **deactivated** instead of deleted.

The command refuses to run if an approved payroll contains a real person, or if it would leave no Super admin.

```bash
dc exec web python manage.py remove_test_data            # what would go; nothing changes
dc exec web python manage.py remove_test_data --apply    # remove it
```

Afterwards, change the e-mail and password of `superadmin` and `admin`. They still have the seeded `@sbts.test` e-mail and the test password. Running the command again should say **No test data found**.

---

## 3. Test on production with marked test data

Test data carries the `test` prefix (setting `SBTS_TEST_PREFIX`, default `test`):

| What | Looks like |
|---|---|
| Logins | `test.superadmin`, `test.admin`, `test.hr`, `test.employee`, `test.d01@sbts.test` … |
| Employees | badge `TEST-D01`, name "TEST Ada Okafor" |
| The month | October 2026, marked **TEST MONTH** on the Monthly Review |
| Tax tables and policy | "(TEST)", in force only up to 31 October 2026 |

Payroll keeps test and real apart:
- the test month contains only test people;
- every real month leaves test people out (time, events, pay, bank file);
- the TEST rates stop at October 2026, so Accounting's real rates can start from November.

**Load it** (back up first, section 1). On a server with real staff, the test logins need a strong password; the default `Test@1234` is refused:

```bash
dc exec web python manage.py remove_test_data --apply     # the old unprefixed test data, once
dc exec web python manage.py load_payroll_demo --stage inputs --force --password '<a strong QA password>'
```

**Start a QA cycle again** (removes only test data, then reloads it):

```bash
dc exec web python manage.py load_payroll_demo --stage inputs --reset --force --password '<the QA password>'
```

**When QA is finished, remove it** (section 2) before the first real payroll.

Things to know while test data is on production:
- Test Admin and HR logins have full Admin and HR rights, so they can see real staff's records. Give the password only to the QA testers, and remove the test data when QA is done.
- Real Admins and HR get notifications about test loans and test payroll steps.
- Test people appear in employee lists and attendance, clearly marked "TEST".
- The loader refuses to start if October 2026 already exists as a real pay month.
