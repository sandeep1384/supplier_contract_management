# Northstar Renewal Management – MVP

The MVP has one contract register with named owners and key dates. It sends notice and expiry
alerts automatically, escalates to the owner's manager, and records a human
**Renew / Renegotiate / Exit** decision with a full audit trail. Nothing renews automatically.

Built from *FDE Build Challenge – Solution Design: Renewal Management MVP*:

- **Frontend** (`frontend/`): React 19, TypeScript, Vite, React Router, TanStack Query, Tailwind CSS.
- **Backend** (`backend/`): Python 3.12, FastAPI, SQLAlchemy 2.0, Alembic and PostgreSQL 16.

All data is synthetic (NFR-02).

## Run it (one command, no cloud — NFR-01)

Requires Docker Desktop.

```bash
docker compose up --build
```

- **Web app: http://localhost:8080** (sign in with one click as any demo persona)
- API docs (Swagger): http://localhost:8000/docs
- Health: http://localhost:8000/health
- PostgreSQL is on host port **5433** (user/password/db: `renewals`), so it does not clash with a local PostgreSQL.

On start the API container runs the migrations, loads the synthetic demo data (only once), and
starts serving. The `web` container serves the production React build with nginx and proxies
`/api` to the API, so the browser only ever talks to one origin. To reset all data, run
`docker compose down -v`.

### Frontend development (hot reload)

With `db` and `api` running in Docker:

```bash
cd frontend
npm install
npm run dev          # http://localhost:5173, proxies /api to http://localhost:8000
```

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

### Frontend tests

```bash
cd frontend
npm run typecheck
npm test             # Vitest + Testing Library + MSW: 42 tests, no backend needed
```

These render the real route tree against a mocked API (MSW) and cover sign-in, role-based
navigation, the dashboard, register filters, contract detail, the decision form and the
contract form, plus the API client, formatting and form rules.

### End-to-end tests (real browser, real stack)

Playwright drives the production build through nginx -> FastAPI -> PostgreSQL. It uses its own
throw-away stack (`docker-compose.e2e.yml`: ports 8081/8001, in-memory database), so it never
touches your dev data:

```bash
cd frontend
npx playwright install chromium      # once
npm run e2e:fresh                    # (re)starts the e2e stack, waits for it, runs all specs
# or, with the e2e stack already fresh:  npm run e2e
```

The specs replay the UAT end-to-end scenario for `NS-IT-0001` through the UI: register and dates
(REG-01, REN-01), early review alert (REN-04, DASH-02), task and email (REN-02), out-of-office
delegate (REN-09), escalation to the manager with nothing auto-renewed (REN-05, REN-06), the
delegate's Renegotiate decision (REN-07), and the audit trail (NFR-05). They also cover access
control (ACC-01, ACC-02), register by form with field-level history (REG-01, REG-05) and CSV
import with flagged rows (REG-04). A run refuses to start on non-fresh data and says how to reset.

## Demo walkthrough – replay the October IT support renewal

**In the web app** (http://localhost:8080):

1. Sign in as **Priya Shah** (Procurement). Search the register for `NS-IT-0001`: the notice
   deadline (1 Sep) is shown next to the end date (31 Oct).
2. Use the **Demo date** control in the header: advance **33 days** to 3 Jun. The early review
   alert is sent; the contract is *Decision pending* and appears on the dashboard.
3. Advance **76 days** to 18 Aug. The task escalates to Grace Liu; the status is *Escalated*.
   Nothing renews automatically.
4. Sign in as **Ravi Menon**, open *My tasks*, open the contract and record **Renegotiate** with
   a reason. (Or set Ravi out of office first and let **Sara Kim** decide as his delegate.)
5. As Priya, open the contract's *Audit history* or the global *Audit log*, and the *Outbox*.

**With curl**, the same flow against the API:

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
docker-compose.yml          db (PostgreSQL 16) + api (FastAPI) + web (React on nginx)
docker-compose.e2e.yml      throw-away stack for the Playwright tests
frontend/
  src/
    api/                    typed client (JWT, error envelope), one function per endpoint,
                            React Query keys and shared lookups
    app/                    providers, query client, lazily loaded routes
    components/ui/          design system: buttons, cards, badges, fields, tables, tabs, feedback
    components/layout/      app shell (sidebar, header, error boundary)
    features/               one folder per screen: auth, dashboard, contracts, tasks, outbox,
                            audit, imports, settings, clock
    lib/                    formatting, domain labels, CSV export, hooks
    test/                   MSW server, fixtures, render helper
  e2e/                      Playwright specs (UAT scenario, access, register)
  Dockerfile, nginx.conf    production build served by nginx, /api proxied to FastAPI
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
the transaction (one commit per use case). `domain/` has no I/O. A different notifier
(SMTP or Outlook) or SSO can be added without touching the rules.

**Frontend.** The React app holds no business rules: it shows what the API computes (renewal
status, severity, deadlines, permissions) and posts user actions. Server state lives in TanStack
Query with all cache keys in `api/queryKeys.ts`; mutations invalidate exactly what they can
change, and moving the demo clock refreshes everything. Register filters live in the URL, so
views can be bookmarked and shared. Each screen is a lazily loaded chunk. Role checks in the UI
only hide what the API would refuse anyway (403/404).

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
- The web app reaches the API through a same-origin proxy (Vite in development, nginx in Docker),
  so no CORS is needed. CORS still allows `http://localhost:5173` for direct calls.
- `REG-06` export to Excel is a CSV download of the current register filter, built in the browser
  from the list endpoint.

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
