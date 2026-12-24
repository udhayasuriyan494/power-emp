# Ledger — Employee Management System

Employees, daily attendance, advances and monthly payroll in one installable, mobile-first web app.

| Layer | Stack |
|---|---|
| Client | React 18 · Vite · TypeScript · Tailwind CSS · React Router · TanStack Query |
| Server | Node.js · Express · TypeScript |
| Database | SQLite via Prisma (switch to PostgreSQL by changing one line — see below) |
| Auth | JWT in an `httpOnly` cookie · bcrypt |
| Validation | Zod schemas in `/shared`, used by both client and server |
| Tests | Vitest + supertest (unit + API) |

```
/client   React app (also an installable PWA)
/server   Express API, Prisma schema, migrations, seed, tests
/shared   Zod schemas, constants, money/date helpers, API types
```

## Requirements

- Node.js **16.13 or newer** (works on 18 / 20 / 22 too) and npm 8+

## Setup

```bash
npm install                      # installs all three workspaces
cp server/.env.example server/.env   # Windows: copy server\.env.example server\.env
npm run db:migrate               # creates server/prisma/dev.db and applies migrations
npm run db:seed                  # admin user + 5 employees, 2 months of attendance, a few advances
npm run dev                      # API on :3001, client on :5173
```

Open <http://localhost:5173> and sign in.

| Role | Email | Password |
|---|---|---|
| Admin | `admin@company.com` | `Admin@123` |
| Employee (demo) | `ravi@company.com` | `Employee@123` |
| SuperNova (demo, local seed only) | `supernova@company.com` | `SuperNova@123` |

> Change `JWT_SECRET` in `server/.env` before deploying. The server refuses to start in production without it.

### Other commands

| Command | What it does |
|---|---|
| `npm test` | Runs the backend unit + API tests (uses a throw-away `test.db`) |
| `npm run typecheck` | Type-checks shared, server and client |
| `npm run build` | Production build of the client into `client/dist` |
| `npm start` | Starts the API; if `client/dist` exists it also serves the app (single process, port 3001) |
| `npm run db:reset` | Drops, re-migrates and re-seeds the dev database |

## Use it on your phone (mobile + install)

1. Run `npm run dev` and find your computer's LAN IP (e.g. `192.168.1.20`).
2. On a phone on the same Wi-Fi open `http://192.168.1.20:5173`.
3. The layout switches to a bottom tab bar, stacked cards and bottom-sheet dialogs.

**Installing as an app** requires HTTPS (or `localhost`), so for a real install:

- Deploy behind HTTPS (set `COOKIE_SECURE="true"`), build the client (`npm run build`) and run `npm start`; or tunnel it with a tool such as `ngrok`/`cloudflared`.
- **Android / Chrome / Edge:** a dismissible **Install Ledger** banner (also on the login page) and an **Install** button open the browser's install prompt; if the browser doesn't offer one, a short dialog shows the menu steps.
- **iPhone / Safari:** the same banner/button opens step-by-step instructions (Share → **Add to Home Screen**).

The install prompts are hidden when the app is already installed (running in standalone mode, or the browser reported `appinstalled`) and on desktop browsers that can't install it. New deployments reach installed copies automatically: the service worker is versioned and the app reloads once when a new one takes over.

The app ships a web manifest (with Mark Attendance / Add Advance shortcuts), maskable icons and a small service worker that caches only the app shell — API data is never cached.

## Features

- **Employees** — auto codes (`EMP001`…), search, status filter, edit, deactivate/reactivate, optional employee login. SuperNova can permanently delete employees and their associated records.
- **Attendance** — pick a date, mark everyone Present / Half day / Absent, *Mark all Present*, bulk upsert. Future dates are blocked; locked months are blocked for admins. Monthly grid with colour codes and per-employee totals.
- **Advances** — add/edit/delete (blocked for admins once that month is locked), filter by employee and date range with a running total, per-employee ledger with a running balance. Advances cannot be dated in the future (enforced in the date pickers, the shared validation and the API).
- **Payroll** — generate for any past/current month, regenerate drafts, lock → pay, totals row, printable payslip (browser *Print → Save as PDF*), CSV export.
- **Pay cycles** — each employee can be paid monthly (default) or every 10, 15 or 20 days. Payroll is generated per period (e.g. every 15 days gives 1–15 and 16–end of month), with attendance, advances and carry-forward calculated for that period; a trailing single day merges into the previous period.
- **Machinery Rental** — Admin tab to record rentals (machine, customer, date, quantity × rate per hour/day/trip/month), auto bill numbers (`MR-0001`), part payments with a running balance, filters and a printable bill on the same tab.
- **Mobile Refresh** — screens narrower than 413px (below Samsung S24+) show a Refresh button in the header.
- **Dashboard** — active employees, present today, advances this month, payroll status, quick actions.
- **Organizations and roles** — admins share records with other admins in the same organization. They cannot see or change another organization's employees, attendance, advances, payroll, sites or expenses. Employees are read-only and see only their own attendance, advances and finalised (locked/paid) payslips.
- **SuperNova** — sees business records across all organizations and can create, edit and delete records, including locked attendance, advances and payroll. Choose an organization when creating an employee or site. SuperNova can also manage organizations and admin and employee logins. Deleting an organization permanently deletes its admins, employee logins, employees, attendance, advances, payroll, sites and expenses. Changing an admin's organization ends their session, and their previous records stay where they were created. The old global wipe is not available.
- **Company expense** — Admin tab to log expenses (category, description, amount, date) against an organization **site**. The current site (last used on this device, else the first) is the default and any other site can be picked; add a site from the tab if the organization does not have one yet. Filter by site, category, date range and description search; the server calculates the total for the active filters. The seed adds a `Main Site` to Default Organization.
- **Subscriptions** — SuperNova sets each organization's plan (Trial, Basic, Pro, Business), end date and active-employee limit from the SuperNova page; there is no online payment. New organizations get a 14-day trial (a blank end date never expires, a blank limit is unlimited). After the end date, admins and employees can still sign in and view records but cannot change them.
- **Session security** — signing out happens automatically after **10 minutes of inactivity** (mouse, keyboard, touch, scroll or API calls; shared across tabs). The auth cookie is a session cookie (dropped when the browser closes) whose token slides forward on use and expires server-side after `IDLE_TIMEOUT_MINUTES` without requests, with a hard cap of `SESSION_MAX_HOURS`. Closing a tab sends a beacon to `POST /auth/closing`, which cuts the cookie to a 30-second grace period (a reload renews it; a closed tab lets it lapse). Signing out clears the cookie, session/local storage and redirects to the login page.

### Payroll rules

```
present_days  = PRESENT + 0.5 × HALF_DAY          (for that month)
gross         = present_days × daily_rate_snapshot
advance_total = advances with paid_on inside the month
carry_forward = deficit (negative net) from the previous month, if any
net           = gross − advance_total − carry_forward
payable       = max(net, 0)                       (a negative net is stored and carried forward)
```

- All money is stored as **integer paise**; display uses `en-IN` grouping (`₹12,34,567.89`). Half a paisa rounds up.
- The employee's rate at generation time is saved on the payroll row (`dailyRateSnapshotPaise`), so later rate changes never touch past payrolls.
- `DRAFT` payrolls can be regenerated. `LOCKED` and `PAID` rows freeze that employee's attendance and advances for admins. SuperNova can change or delete locked records and recalculate individual payrolls without changing their status; existing payroll snapshots and later carry-forwards are **not** automatically recalculated.
- Carry-forward reads the previous month's row whatever its status — regenerate a later draft month after changing an earlier one.
- Payroll is generated for all `ACTIVE` employees in the admin's organization, or across all organizations for SuperNova; a month in the future cannot be generated.
- The pure calculation lives in [`server/src/lib/payroll.ts`](server/src/lib/payroll.ts) (`calculatePayroll`).

## API

All routes are under `/api`. Errors return `{ "error": string, "details"?: … }` (validation errors list `path`/`message`). Business routes require an authenticated organization member or SuperNova; business writes require `ADMIN` or `SUPERNOVA`. SuperNova must supply `organizationId` when creating employees or sites.

| Area | Routes |
|---|---|
| Auth | `POST /auth/login` · `POST /auth/logout` · `POST /auth/closing` (sendBeacon on page close) · `GET /auth/me` |
| Employees | `GET/POST /employees` · `GET/PUT /employees/:id` · `PATCH /employees/:id/status` · `PUT /employees/:id/account` (create/reset login) |
| Attendance | `GET /attendance?date=` or `?month=&year=` · `POST /attendance/bulk` |
| Advances | `GET /advances?employeeId=&from=&to=` · `POST /advances` · `PUT/DELETE /advances/:id` · `GET /advances/ledger/:employeeId` |
| Payroll | `POST /payroll/generate` · `GET /payroll?month=&year=` · `PATCH /payroll/:id/lock` · `PATCH /payroll/:id/pay` · `GET /payroll/:id/payslip` · `GET /payroll/export?month=&year=` (CSV) |
| Machinery (Admin) | `GET/POST /machinery` · `PUT/DELETE /machinery/:id` · `POST /machinery/:id/payments` |
| Dashboard | `GET /dashboard` |
| Expenses (Admin) | `GET /sites` · `POST /sites` · `GET /expenses?siteId=&category=&from=&to=&search=` (returns `items` + `totalPaise`) · `POST /expenses` · `PUT/DELETE /expenses/:id` |
| SuperNova only | `GET/POST /organizations` · `PUT/DELETE /organizations/:id` · `PUT /organizations/:id/subscription` · `GET/POST /admins` · `PUT/DELETE /admins/:id` · `DELETE /employees/:id` · `DELETE /employees/:id/account` · `DELETE /attendance/:employeeId/:date` · `DELETE /payroll/:id` · `POST /payroll/:id/recalculate` · `PUT/DELETE /sites/:id` |

### Upgrading an existing database

Back up the database and stop the old app before migrating. Existing admins, employee accounts, employees and sites are moved into **Default Organization**; attendance, advances, payroll and expenses stay linked to those employees or sites. The app does not infer previous organization assignments. To separate an admin from the legacy data, create a new organization and reassign that admin. This does not move employee records.

- **SQLite:** run `npm run db:migrate` (`npm run db:deploy -w server` for a non-development SQLite installation).
- **PostgreSQL:** test on a non-production branch first, then run `npm run db:prod:push` with the direct `DATABASE_URL` before deploying the new app. The command backfills existing data before Prisma applies the schema. Pay cycles and Machinery Rental also need [`upgrade-postgres-pay-cycles-machinery.sql`](server/prisma/upgrade-postgres-pay-cycles-machinery.sql) (idempotent) run on the database.
- **Subscriptions:** the upgrade gives every existing organization a 14-day trial. After that it is read-only until SuperNova changes or clears its end date.

## Deploy to Netlify

Netlify has no persistent disk, so in production the API runs as a **Netlify Function** (the same Express app, see [`netlify/functions/api.ts`](netlify/functions/api.ts)) and the data lives in **hosted PostgreSQL**. [`netlify.toml`](netlify.toml) already wires up the build, the `/api/*` → function rewrite, the SPA fallback and cache headers. Because the API is served from the same domain, the `httpOnly` login cookie just works.

**1. Create a PostgreSQL database** (free tiers: [Neon](https://neon.tech), [Supabase](https://supabase.com)). Copy two connection strings:

- *direct* — used once to create the tables, e.g. `postgresql://user:pass@host/db?sslmode=require`
- *pooled* — used by Netlify, add `&pgbouncer=true&connection_limit=1` (Neon: use the `-pooler` host)

**2. Create the tables and your admin user** (run once, from the repo root, with the *direct* URL):

```powershell
$env:DATABASE_URL = "postgresql://...direct..."
$env:SEED_ADMIN_ONLY = "true"            # no demo data
$env:ADMIN_EMAIL = "you@yourcompany.com"
$env:ADMIN_PASSWORD = "a-strong-password"
npm run db:prod:setup
```

(macOS/Linux: `DATABASE_URL=... SEED_ADMIN_ONLY=true ADMIN_EMAIL=... ADMIN_PASSWORD=... npm run db:prod:setup`.) This derives `server/prisma/schema.postgres.prisma` from the SQLite schema, runs `prisma db push`, seeds the admin, and restores your local SQLite client afterwards.

To create or reset the **SuperNova** login, also set `SUPERNOVA_EMAIL` and `SUPERNOVA_PASSWORD` before running the same command (an existing account's password is replaced). Without them, no SuperNova is created in production. Always pass `ADMIN_EMAIL`/`ADMIN_PASSWORD` too: there is no default admin password for a real database, so the seed stops without one.

**3. Deploy.** Push the repo to GitHub and use *Add new site → Import from Git* on Netlify (build settings come from `netlify.toml`), or use the CLI (needs Node 18+): `npx netlify-cli deploy --build --prod`.

**4. Set environment variables** in *Site settings → Environment variables*:

| Variable | Value |
|---|---|
| `DATABASE_URL` | the **pooled** PostgreSQL URL |
| `JWT_SECRET` | a long random string (the function refuses to start without it) |
| `COMPANY_NAME` | shown on Default Organization payslips; other organizations use their own name |

Then trigger a redeploy. Cookies are automatically `Secure` on Netlify, and the installable-PWA features work because the site is served over HTTPS.

Notes: the first request after idle can take a second or two (cold start); schema changes later are applied with `npm run db:prod:setup` again (`db push`, no data loss for additive changes).

## Deploy to Vercel

The same setup works on Vercel as one project with two [services](https://vercel.com/docs/services) (see [`vercel.json`](vercel.json)): `client` (the Vite app, public at `/`) and `server` (the Express API, entrypoint [`server/src/vercel.ts`](server/src/vercel.ts), public at `/api/*`). The browser calls the API on the same domain, so no service bindings are needed. The database is the same hosted PostgreSQL as above.

1. Create the tables and admin once with the steps 1–2 of the Netlify guide (`npm run db:prod:setup`, or `npm run db:prod:push` for tables only).
2. *Add New → Project* on [vercel.com](https://vercel.com), import the repo and keep the root directory (settings come from `vercel.json`). Use Node.js 18.x or newer in *Settings → General*.
3. Add the environment variables `DATABASE_URL` (pooled URL), `JWT_SECRET` and `COMPANY_NAME` under *Settings → Environment Variables*, then redeploy. Locally, `vercel dev` runs both services.

Cookies are automatically `Secure` on Vercel (HTTPS). Check `https://<your-app>.vercel.app/api/health` after the first deploy.

## Self-hosting with PostgreSQL

Not using Netlify? The PostgreSQL setup commands above also work with another host. Use the direct URL for schema updates and generate the PostgreSQL client with `npm run db:pg:generate -w server` before starting the server against PostgreSQL. Do not delete the SQLite migrations. The schema avoids provider-specific features (enums are validated strings, dates are `YYYY-MM-DD` strings, money is `Int` paise), and employee search is made case-insensitive automatically on Postgres.

## Notes

- Dates and "today" use the `Asia/Kolkata` timezone (`APP_TIMEZONE` in `shared/src/constants.ts`).
- Login is rate-limited per IP, and 10 failed passwords for one email block that email for 15 minutes (stored in the database, so it works across serverless instances). helmet sets security headers, [`vercel.json`](vercel.json) and [`netlify.toml`](netlify.toml) set a Content-Security-Policy for the static pages, and CSV export neutralises spreadsheet formulas.
- In production the login cookie is `Secure` by default. To self-host a production build over plain HTTP (not recommended), set `COOKIE_SECURE="false"`.
- Versions are pinned for Node 16 compatibility (Prisma 4.16, Vite 4, Vitest 0.34). On a newer Node you can upgrade them.
