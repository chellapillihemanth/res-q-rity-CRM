# Res-Q-Rity Sales CRM (internal)

Internal CRM for prospects → leads → pipeline → revenue → renewals.

| Phase | Status | What |
|---|---|---|
| 1 | ✅ done | Prospects/leads, Apollo import, pipeline, revenue dashboard, renewals |
| 2a | ✅ done | Activity logging (calls/meetings/notes), My Day, 7 PM "no updates" email, admin daily report |
| 2a+ | ✅ done | Call screen with script + lead qualification (6 questions, score), guided call result, Calls log with admin review, prospect status tabs (nothing deleted) |
| 2b | built, needs a Plivo account | Calling from the browser through Plivo: call bar, recordings, do-not-call, "needs a result" reminders |
| 3 | planned | AI transcripts, summaries and intents (needs cost approval) |

```
backend/   Node.js + Express 5 + MySQL   (MVC: models / controllers / routes)
frontend/  React (JSX) + Vite
```

## Run it locally

Prerequisites: Node 18+, MySQL 8.

```bash
# 1. Backend
cd backend
cp .env.example .env        # then set DB_PASSWORD and JWT_SECRET
npm install
npm run db:migrate          # creates database + tables + applies new migrations (safe to re-run)
npm run db:seed             # creates the first admin + KnowBe4/CrowdStrike products
npm run dev                 # API on http://localhost:5000

# 2. Frontend (new terminal)
cd frontend
npm install
npm run dev                 # app on http://localhost:5173
```

Log in with `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` from `.env`, then go to **Users** and create the salesperson login. Change the admin password after the first login.

## How the backend is organised (MVC)

| Folder | What lives there | Rule |
|---|---|---|
| `src/routes/` | URL → controller function, plus which role may call it | No logic |
| `src/controllers/` | Validation, permissions, business rules, transactions | No SQL |
| `src/models/` | All SQL queries | No `req`/`res` |
| `src/middlewares/` | Login check (`requireAuth`), role check (`requireAdmin`), error handler | |
| `src/jobs/` | Scheduled work (renewal reminders, daily 09:00 IST) | Idempotent |
| `src/services/` | Outside services (email) | |
| `src/database/` | `schema.sql` (v1, frozen), `migrations/NNN_*.sql`, migrate and seed scripts | Never edit `schema.sql`; add a migration |

The "view" layer is the React app; the API only returns JSON.

A request flows: `routes/dealRoutes.js` → `controllers/dealController.changeStage` → `models/dealModel.setStage` → MySQL.

## Key business rules

- **One `accounts` table** for prospects, leads and customers. `lifecycle_stage` says which. Moving prospect → lead sets `became_lead_at` once, and that drives the **prospect → lead conversion %**.
- Creating a deal for a prospect makes it a lead automatically. Winning a deal or adding a subscription makes the account a customer.
- **Deal stages:** First Call → Lead Qualified → Negotiation → Key Negotiation → Won / Lost. *Won* requires the final value, *Lost* requires a reason. Only an admin can reopen a closed deal.
- **Revenue** = sum of final value of deals won in the period (Indian FY, April–March), split into new / renewal / upsell.
- **Money** is stored as whole rupees (`*_inr` BIGINT columns). Forms take values in lakhs.
- **Subscriptions** (tools sold) hold the renewal date plus the client POC and OEM POC. At 60 / 30 / 7 days before renewal (and when overdue), the owner and all admins get an email, and a renewal deal is added to the pipeline. Winning that renewal deal pushes the renewal date forward by one term.
- **Nothing is hard-deleted.** Deletes set `deleted_at`, and every change is written to `audit_log` with who did it, before and after.
- **Handover:** Users → "Hand over a salesperson's accounts" moves all accounts and open deals. Won/lost deals keep the original owner so revenue stays credited correctly. Then deactivate the old user.
- **Clock-in / clock-out:** every login creates a `user_sessions` row with a heartbeat. See Admin → Team activity.

## Activity logging rules (Phase 2a)

- Every call, meeting, email, WhatsApp or note is an **activity** on an account (optionally linked to a contact and a deal).
- **"What was discussed" is mandatory.** Calls and meetings also need an **outcome** (Interested, No answer, Call back, …).
- **Every activity sets the next follow-up date**, or explicitly ticks "No follow-up needed". The date is saved on the deal (if an open deal is linked) or on the account.
- Outcome **Interested** or **Meeting scheduled** on a prospect → it becomes a **lead** automatically.
- The first call on a deal fills in the deal's **first call date**. Accounts track **first contacted**, **last contact** and **next follow-up**.
- Activities can't be in the future. The author can fix their own entry the same day; only an admin can delete one.
- **My Day** shows overdue and today's follow-ups, never-contacted prospects, renewals in the next 30 days, and everything logged today.
- **7 PM IST, Mon–Sat** (`DAILY_REPORT_CRON`): any salesperson with zero activities that day gets a reminder email (admins in copy), and admins get the daily per-person report. Each email is sent once per day.
- The `calls` table is already in place for Plivo (Phase 2b): provider call ID, numbers, status, duration, recording and AI columns.

## Calling flow & qualification

1. **Call** button (prospect list, company page, My Day) → dials the number and opens the **call screen**: timer, contact, "last time" notes, a first-call script, the 6 **qualification** questions (need, current setup, size, decision maker, budget, timeline) and notes.
2. **End call** → **Call result**: did you get through? → interested? → product → next step + date. A preview shows what will happen (becomes lead, deal created, next follow-up).
3. **Prospects** has status tabs: *New – never called · Trying to reach · Spoke – not yet · Not interested · Became lead*. "Not interested" keeps the reason, who marked it and when; it can be reopened.
4. **Calls** page: every call with result, notes, length, recording and AI summary (Phase 3). Admin marks calls *Good call* / *Needs coaching* with feedback the salesperson sees.
5. **Qualification score** (0–6) shows on leads and companies, so lead quality is visible, not just lead count.

## Browser calling (Plivo)

Off until `PLIVO_AUTH_ID`, `PLIVO_AUTH_TOKEN` and `PLIVO_CALLER_ID` are set in the server settings. While it is off, the Call button opens the phone app.

1. The salesperson clicks **Call**. The browser gets a login token (`POST /calls/token`) and the server creates a `calls` row with a one-time code (`POST /calls`).
2. The browser dials through Plivo. Plivo asks `POST /api/plivo/answer` what to do; the server finds the row by its code and replies with the number to ring. The number always comes from the database.
3. Plivo reports answered / busy / ended / recording to `/api/plivo/calls/:ref/...`. Every request must carry a valid Plivo signature.
4. Saving the result links it to the call. Calls without a result are listed on the **Calls** page.

Code: `frontend/src/services/phoneLine.js` (the line), `frontend/src/context/CallContext.jsx` (the call screen), `backend/src/services/plivoService.js`, `backend/src/controllers/callController.js` and `plivoController.js`.

- The Plivo account must use the **India** data region. `CLIENT_URL` must be the public https address (or set `PLIVO_WEBHOOK_URL`).
- Only Indian numbers can be called. Contacts marked **Do not call** are refused by the server.
- `PLIVO_RECORD=false` turns recording off. `PLIVO_TRANSCRIBE=true` adds an English transcript (charged per minute).
- Plivo's pages disagree on how long recordings are kept (30 or 90 days). To keep them, set `RECORDINGS_DIR` to a folder on a permanent disk. On Railway: add a volume, use its mount path, and set `RAILWAY_RUN_UID=0` so the app may write to it.

## Permissions

| | Admin | Sales |
|---|---|---|
| See all accounts / deals | ✓ | ✓ (so handovers are seamless) |
| Edit an account / deal | ✓ | only ones they own |
| Delete, reassign, manage users, team activity | ✓ | ✗ |
| Dashboard | team or per person | own numbers only |

## Email

Leave `SMTP_HOST` empty in development: emails are printed in the backend console. For production, set the SMTP settings (Gmail/Workspace SMTP, AWS SES, Resend, etc.).

## API quick reference

All routes are under `/api` and need the login cookie, except `POST /auth/login`.

```
POST   /auth/login | /auth/logout      GET /auth/me
GET    /accounts?stage=prospect|lead|customer&search=&owner_id=&page=
POST   /accounts                        GET/PATCH/DELETE /accounts/:id
PATCH  /accounts/:id/stage {stage}      PATCH /accounts/:id/owner {owner_id}  (admin)
GET    /accounts/:id/contacts           POST /accounts/:id/contacts
GET    /deals?status=open|won|lost&follow_up=due
POST   /deals                           PATCH /deals/:id/stage {stage, final_value_inr | lost_reason}
GET    /subscriptions?due_within=60     POST /subscriptions
GET    /oems  /products  /oem-contacts
GET    /activities?account_id=&deal_id=&user_id=me&from=&to=
POST   /activities {account_id, type, outcome, notes, next_follow_up_at | no_follow_up, deal_id?, contact_id?, duration_minutes?}
GET    /calls/config  /calls/without-result  /calls/:id  /calls/:id/recording
POST   /calls/token   POST /calls {account_id, contact_id, deal_id?}
GET    /my-day                         (admin: ?owner_id=<id>|all)
GET    /reports/dashboard?from=&to=&owner_id=
GET    /reports/daily-activity?from=&to=                  (admin)
GET    /reports/sessions  /reports/activity               (admin)
POST   /jobs/daily-report/run {date?}  (admin - sends that day's emails now)
POST   /import/apollo  (multipart: file, dry_run=true|false)
POST   /jobs/renewals/run                                  (admin)
POST   /users/transfer {from_user_id, to_user_id}          (admin)
```

## Hosting on Railway

One Railway project with two services: **MySQL**, and **this repo** (no root directory; the `Dockerfile` builds the screens and the backend together). Keep one replica, or the scheduled jobs run twice. Migrations and the first admin are applied on every start. Variables for the repo service:

```
CLIENT_URL=https://${{RAILWAY_PUBLIC_DOMAIN}}
DB_HOST=${{MySQL.MYSQLHOST}}
DB_PORT=${{MySQL.MYSQLPORT}}
DB_USER=${{MySQL.MYSQLUSER}}
DB_PASSWORD=${{MySQL.MYSQLPASSWORD}}
DB_NAME=${{MySQL.MYSQLDATABASE}}
JWT_SECRET=<long random string>
SEED_ADMIN_EMAIL=<admin email>
SEED_ADMIN_PASSWORD=<at least 12 characters>
```

## Hosting on one server (Oracle Cloud or a VPS)

On a fresh Ubuntu 24.04 server: `sudo bash setup.sh` (from `deploy/`), or `sudo DOMAIN=crm.res-q-rity.com bash setup.sh` with your own address. It installs everything, creates passwords, turns on HTTPS and backs up the database nightly. Ports 80 and 443 must also be open in the cloud console.

- Update: `sudo bash /opt/resqrity-crm/deploy/update.sh`
- Logs: `sudo journalctl -u resqrity-crm -n 100`
- Backup now: `sudo resqrity-backup` (files in `/var/backups/resqrity-crm`; copy them off the server too)
- Restore: `sudo systemctl stop resqrity-crm`, then `zcat FILE | sudo mysql resqrity_crm`, then `sudo systemctl start resqrity-crm`
- Settings (email etc.): `/opt/resqrity-crm/backend/.env`, then `sudo systemctl restart resqrity-crm`

## Before production

- Set a long random `JWT_SECRET`, `NODE_ENV=production` and serve over HTTPS (cookies become `secure`).
- Run the API behind nginx, or serve `frontend/dist` from the same domain, so `/api` stays same-origin.
- **Nightly MySQL backups** (`mysqldump`) to off-server storage, and test a restore once.
