# Northstar Renewal Management – MVP backend

The MVP has one contract register with named owners and key dates. It sends notice and expiry
alerts automatically, escalates to the owner's manager, and records a human
**Renew / Renegotiate / Exit** decision with a full audit trail. Nothing renews automatically.

Built from *FDE Build Challenge – Solution Design: Renewal Management MVP*. This repo contains
the **backend only**: Python 3.12, FastAPI, SQLAlchemy 2.0, Alembic and PostgreSQL 16.
All data is synthetic (NFR-02).

## Run it (one command, no cloud — NFR-01)

Requires Docker Desktop.

```bash
docker compose up --build
```

- API docs (Swagger): http://localhost:8000/docs
- Health: http://localhost:8000/health
- PostgreSQL is on host port **5433** (user/password/db: `renewals`), so it does not clash with a local PostgreSQL.

On start the API container runs the migrations, loads the synthetic demo data (only once), and
starts serving. To reset all data, run `docker compose down -v`.

### Run the tests

```bash
docker compose exec api python -m pytest        # inside the container
```

Or locally, with the `db` container running:

```bash
cd backend
python -m venv .venv && .venv/Scripts/activate   # macOS/Linux: source .venv/bin/activate
pip install -r requirements-dev.txt
python -m pytest
```

The unit tests (date rules) need no database. The integration tests use the separate
`renewals_test` database and skip themselves if PostgreSQL is not reachable.

## Demo walkthrough – replay the October IT support renewal

Sign in by email (demo sign-in, no password). Every synthetic user's email is `first.last@northstar.example`:

| Role | User |
|---|---|
| Procurement | `priya.shah@…`, `tom.okafor@…` |
| Contract owner (IT) | `ravi.menon@…` (delegate: Sara Kim), `sara.kim@…` |
| Business manager (IT) | `grace.liu@…` |
| Leadership | `helen.carter@…` |
| Other owners and managers | Operations, Finance, HR and Facilities (see `backend/app/seed.py`) |

The simulated business date starts at **2026-05-01**. Contract `NS-IT-0001` *IT Support Services*
ends on 31 Oct, has 60 days' notice (deadline 1 Sep), auto-renews and is high tier with a 150-day review.

```bash
B=http://localhost:8000/api/v1
TOKEN=$(curl -s -X POST $B/auth/login -H 'content-type: application/json' \
  -d '{"email":"priya.shah@northstar.example"}' | python -c "import sys,json;print(json.load(sys.stdin)['access_token'])")
H="Authorization: Bearer $TOKEN"

curl -s "$B/contracts?q=NS-IT-0001" -H "$H"                     # register entry, notice deadline 2026-09-01
curl -s -X POST $B/admin/clock/advance -H "$H" -H 'content-type: application/json' -d '{"days":33}'
#   -> 2026-06-03: early review alert to the owner and Procurement; decision task created
curl -s -X POST $B/admin/clock/advance -H "$H" -H 'content-type: application/json' -d '{"days":76}'
#   -> 2026-08-18: notice reminders, then escalation to Grace Liu; status "escalated", still active
curl -s "$B/outbox?contract_id=1" -H "$H"                       # the simulated emails
# Sign in as ravi.menon@northstar.example and record the decision:
#   POST $B/contracts/1/decision  {"decision":"renegotiate","reason":"Pricing 12% above market"}
curl -s "$B/contracts/1/audit" -H "$H"                          # the full history
```

`backend/sample_data/tracker_sample.csv` is a sample tracker for `POST /imports`. It has three good
rows and three bad ones: a missing owner, a date in the wrong format, and an unknown ERP supplier.

## Project structure

```
docker-compose.yml          db (PostgreSQL 16) + api (FastAPI)
backend/
  app/
    main.py                 app factory, CORS, error handlers, scheduler start-up
    config.py               settings from environment variables
    db.py                   engine, session, declarative base with naming conventions
    errors.py               one error shape for every endpoint
    security.py             JWT for the demo sign-in
    scheduler.py            APScheduler daily renewal check
    seed.py                 synthetic demo data
    domain/
      renewal_rules.py      PURE date rules: schedule, catch-up, escalation, severity (unit-tested)
    models/                 SQLAlchemy models (10 tables, per the ER diagram)
    schemas/                Pydantic request/response models
    services/               business logic; the only place rules live
      renewal_engine.py       daily check: reminders, tasks, escalation, urgent alerts
      renewal_queries.py      renewal status as SQL (lists and dashboard filter in the database)
      decisions.py            record Renew / Renegotiate / Exit
      contracts.py            register, update (field-level history), detail, list
      access.py               who can view / edit / decide (one SQL visibility clause)
      notifications.py        notifier interface + outbox implementation
      imports.py, dashboard.py, tasks.py, users.py, clock.py, audit.py, app_settings.py
    api/
      deps.py               DB session, current user, role guards, business date
      routes/               thin HTTP layer: auth, contracts, workspace, admin
  alembic/                  migrations (0001 = full schema + append-only audit trigger)
  tests/unit/               date rules, no database
  tests/integration/        API tests against PostgreSQL
```

**Layering.** Routes only parse HTTP and call services. Services hold every business rule and own
the transaction (one commit per use case). `domain/` has no I/O. A web UI, a different notifier
(SMTP or Outlook) or SSO can be added without touching the rules.

## How the renewal rules work

| Rule | Default (stored in `app_settings.renewal_rules`) |
|---|---|
| Notice deadline | `end_date - notice_days`, a PostgreSQL generated column (REN-01) |
| Expiry reminders | 90 / 60 / 30 days before the end date (REN-02) |
| Notice reminders | 30 / 14 days before the notice deadline (REN-03) |
| Early review (high tier) | `review_lead_days` (120–180) before the end date (REN-04) |
| Escalation | the earlier of 7 days after the 30-day alert or 14 days before the notice deadline (REN-05) |
| Missed dates | `NOTICE_MISSED` / `EXPIRED_UNDECIDED` urgent alerts; the status is **never** changed to renewed (REN-06) |

- **Recipients.** Each alert goes to the owner, their delegate while the owner is out of office
  (REN-09), and the Procurement mailbox. Escalations and urgent alerts also go to the manager.
- **Idempotent.** Alerts are unique on (contract, kind, milestone date, term), so the job can
  re-run or catch up after downtime without sending duplicates.
- **Catch-up.** Only the latest due reminder in each series is sent; older ones are recorded as `skipped`.
- **Terms.** Decisions and tasks are keyed by term (`end_date`). When Procurement changes the end
  date, a new term starts with clean reminders, and the history is kept.

**Renewal status** values are `upcoming`, `decision_due`, `escalated`, `notice_missed`,
`expired_undecided`, `decided` and `closed`.

## Access rules (ACC-01, ACC-02)

| Role | Sees | Can edit | Can decide |
|---|---|---|---|
| Procurement | everything, incl. confidential | yes | yes |
| Owner | own contracts, plus contracts of an out-of-office colleague who named them as delegate | no | own / as delegate |
| Manager | own division (non-confidential), plus direct reports' contracts (incl. confidential) | no | direct reports' |
| Leadership | all non-confidential contracts (read-only) | no | no |

A contract the user may not see returns `404` (no hint that it exists), and it is left out of lists and dashboard counts.

## Where this differs from the design document

- `renewal_alerts.kind` is text, not an enum, because the reminder offsets are configurable (for example, `EXPIRY_120`).
- `renewal_decisions.on_behalf_of` was added so the history can show "decided by X as delegate for Y".
- The design's `GET /contracts?status=` filter applies to the **renewal status** (the dashboard chips).
- The React web app is out of scope for this backend repo. CORS already allows `http://localhost:5173`.

## Not in the MVP (per the design)

The approval workflow after the decision, document upload, real email, SSO, ERP or SharePoint
integration, cloud deployment, obligations/SLA tracking and AI clause extraction are not built.
The open questions from the design are configurable as assumptions: reminder timings and the
escalation rule (in `app_settings`), whether the manager may decide (currently allowed, in
`services/access.py`), the high-tier threshold, and the pilot division.

## Configuration

See `backend/.env.example`. In production set a strong `JWT_SECRET` and `DEMO_MODE=false`. With
`DEMO_MODE=false` the business date is the real date and the clock endpoint is disabled. Also enable
`SCHEDULER_ENABLED` on **one** instance only.
