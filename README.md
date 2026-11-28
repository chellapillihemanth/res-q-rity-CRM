# Res-Q-Rity Sales CRM (internal)

Internal CRM for prospects → leads → pipeline → revenue → renewals.
**Phase 1** (this code): lead coverage + revenue tracking. **Phase 2** (next): call/activity logging and daily-update reminders. **Phase 3**: AI call recording (needs cost approval first).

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
npm run db:migrate          # creates database + tables (safe to re-run)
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
| `src/database/` | `schema.sql`, migrate and seed scripts | |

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
GET    /reports/dashboard?from=&to=&owner_id=
GET    /reports/sessions  /reports/activity               (admin)
POST   /import/apollo  (multipart: file, dry_run=true|false)
POST   /jobs/renewals/run                                  (admin)
POST   /users/transfer {from_user_id, to_user_id}          (admin)
```

## Before production

- Set a long random `JWT_SECRET`, `NODE_ENV=production` and serve over HTTPS (cookies become `secure`).
- Run the API behind nginx, or serve `frontend/dist` from the same domain, so `/api` stays same-origin.
- **Nightly MySQL backups** (`mysqldump`) to off-server storage, and test a restore once.
