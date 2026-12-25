# Sweety: blood glucose tracker

Sweety is a full-stack web app for logging blood glucose readings. Users log up to four readings a day (Morning (fasting), After breakfast, After lunch, After dinner). For any selected date, the app shows a **daily**, a **month-to-date** and a **monthly** (whole previous month) report.

![Dashboard](docs/screenshots/dashboard.png)

| Daily report (each reading with its slot) | Monthly report (whole previous month) | Mobile |
| --- | --- | --- |
| ![Daily report](docs/screenshots/reports-daily.png) | ![Monthly report](docs/screenshots/reports-monthly.png) | ![Readings on mobile](docs/screenshots/readings-mobile.png) |

## Features

- **Accounts**: register, sign in and sign out. Passwords are hashed with bcrypt. Sessions are server-side and travel in an httpOnly cookie.
- **Readings**: add, view (by month), edit and delete, with validation on both the client and the server.
- **Dashboard**: today's progress by slot, month-to-date average, time in range, days logged, a 30-day trend chart and recent readings.
- **Reports**:
  - Daily, month-to-date and monthly views, all driven by one selected date (selected 15 Oct 2026: daily 15 Oct, month-to-date 1–15 Oct, monthly 1–30 Sep).
  - Each shows the average, lowest, highest, time in range (70–180 mg/dL), reading count and days logged.
  - A daily-average chart, averages per time of day, and a day-by-day table.
- **Polish**:
  - Responsive layout: sidebar on desktop, bottom tab bar on mobile; tables turn into cards on phones.
  - Loading skeletons, empty states, error states with retry, and success toasts.
  - Accessible modal dialogs, keyboard focus handling and labelled controls. Status is always shown as text, never by color alone.

## Tech stack

| Layer | Technology |
| --- | --- |
| Backend | Node.js 22 (ES modules), Express 5, `pg` |
| Database | PostgreSQL 16 (Docker Compose) |
| Frontend | React 19, React Router 7, Vite |
| Tests | Node's built-in test runner (`node:test`) against a real PostgreSQL test database |

Passwords are hashed with `bcryptjs`, a pure-JavaScript bcrypt that installs on any OS without build tools. Session tokens and the rate limiter use the Node standard library. Charts are hand-written SVG, so there is no chart library.

## Project structure

```
docker-compose.yml        PostgreSQL 16 on localhost:5433
server/
  db/schema.sql           Tables, constraints, indexes (idempotent)
  scripts/initDb.js       Applies schema.sql
  scripts/seed.js         Demo account + sample readings (non-destructive)
  src/index.js            Starts the HTTP server
  src/app.js              Express app: middleware, routes, error handling
  src/auth.js             Password hashing, sessions, auth middleware, login rate limit
  src/dates.js            Date helpers/validation
  src/errors.js           HttpError + JSON error handler
  src/routes/auth.js      /api/auth/*
  src/routes/readings.js  /api/readings CRUD + business rules
  src/routes/reports.js   /api/reports/* calculations
  test/api.test.js        API integration tests
client/
  vite.config.js          Dev server; proxies /api to the backend
  src/api.js              fetch wrapper + useApi hook
  src/auth.jsx            Auth context, protected/guest routes
  src/lib.js              Slots, validation, date & number helpers
  src/components/         Layout, dialogs, chart, stat cards, states, toasts
  src/pages/              Auth (login/register), Dashboard, Readings, Reports, NotFound
  src/styles.css          Design tokens + all styles
```

## Business rules

All rules are enforced on the backend. The frontend repeats them only so forms can give instant feedback.

Error messages use the brief's wording. The API returns them, and the UI shows them next to the field.

| Rule | Error message | Status | Where it is enforced |
| --- | --- | --- | --- |
| Value is required | `Please enter a glucose value.` | 400 | API validation |
| Value is a whole number from 40 to 600 | `Value must be between 40 and 600 mg/dl.` | 400 | API validation and DB `CHECK (value BETWEEN 40 AND 600)` |
| Only one reading per slot per day | `You already have an After lunch reading for this date.` (slot name varies) | 409 | API check and DB `UNIQUE (user_id, reading_date, slot)` |
| Maximum 4 readings per day | `You can add only 4 readings per day.` | 409 | API check. The unique constraint over 4 slots also guarantees it |
| Date cannot be in the future | `Date cannot be in the future.` | 400 | API validation (compared with the server's current date) |
| Slot is one of `fasting`, `after_breakfast`, `after_lunch`, `after_dinner` | `Please choose a valid time slot (...).` | 400 | API validation and DB `CHECK (slot IN (...))` |
| Users only see and change their own readings | `Reading not found` | 404 | Every query is filtered by `user_id` |

The slot is stored as `fasting`, and the UI labels it "Morning (fasting)".

Creating and updating a reading happens in one transaction. The transaction takes a per-user advisory lock (`pg_advisory_xact_lock`), so concurrent requests cannot both pass the duplicate or daily-limit check. A unique-violation error (`23505`) is still caught and returned as `409` as a final backstop. A test fires 5 identical requests at once and checks that exactly one is stored.

## Getting started

### Prerequisites

- Node.js **22+** (the scripts use `node --env-file`)
- Docker Desktop (for PostgreSQL). Alternatively, use any PostgreSQL 14+ and change `DATABASE_URL`.

### 1. Start PostgreSQL

```bash
docker compose up -d
```

This runs PostgreSQL on `localhost:5433` (user `sweety_user`, database `sweety`). These are local development credentials only.

### 2. Backend

```bash
cd server
cp .env.example .env        # then edit if needed (see variables below)
npm ci
npm run db:init             # creates tables; safe to re-run, never drops data
npm run db:seed             # optional: demo account with sample readings
npm run dev                 # API on http://localhost:4000
```

Check that it works: `curl http://localhost:4000/health` should return `{"status":"ok"}`.

#### Environment variables (`server/.env`)

| Variable | Required | Example / default | Purpose |
| --- | --- | --- | --- |
| `DATABASE_URL` | yes | `postgresql://sweety_user:sweety_local_password@localhost:5433/sweety` | PostgreSQL connection |
| `PORT` | no | `4000` | API port |
| `NODE_ENV` | no | `production` | Marks the session cookie `Secure` (HTTPS only) |
| `TRUST_PROXY` | no | `1` | Set when behind a reverse proxy, so the login rate limiter sees real client IPs |
| `TZ` | no | `Asia/Kolkata` | Timezone that decides "today" for the future-date check |
| `DEMO_EMAIL` / `DEMO_PASSWORD` | no | `demo@sweety.local` / `demo-password` | Credentials created by `npm run db:seed` |

No JWT or signing secret is needed. Session tokens are random 256-bit values, and only their SHA-256 hash is stored in the database.

### 3. Frontend

In a second terminal:

```bash
cd client
npm ci
npm run dev                 # http://localhost:5173
```

The Vite dev server proxies `/api` to `http://localhost:4000`, so the browser sees one origin and the session cookie works without any CORS setup. To point it at another backend, set `API_URL=http://host:port` before `npm run dev`. The frontend needs no environment variables and contains no secrets.

Production build: `npm run build` writes to `client/dist`, and `npm run preview` serves it with the same proxy. In a real deployment, serve `client/dist` and the API from the same domain (for example `/` for the app and `/api` for the backend behind one reverse proxy).

### Demo data

```bash
cd server && npm run db:seed
```

This creates **`demo@sweety.local` / `demo-password`** (or `DEMO_EMAIL` / `DEMO_PASSWORD`) with about 190 readings over the previous 59 days, so the monthly (previous month) report has data. Today is left empty so you can try adding readings. The script never deletes anything and skips slots that already have a reading. Re-running it resets the demo password to `DEMO_PASSWORD`. The same data is produced every time.

## Running the tests

The tests empty every table before each test, so they run against a **separate** database. The test helper refuses to start unless the database name ends in `_test`.

```bash
# one-time: create the test database
docker exec sweety-postgres createdb -U sweety_user sweety_test

cd server
cp .env.test.example .env.test
npm test
```

There are 44 tests (all passing) that call the real HTTP API against real PostgreSQL. They cover:

- **Auth**:
  - Registration (bcrypt hash stored, cookie flags, email normalisation), validation and duplicate email.
  - Login success, and the same error message for a wrong password or an unknown email.
  - Rate limiting (429 after 10 failures), missing or forged sessions, server-side logout, malformed JSON.
- **Readings**:
  - Create, list, update, delete; boundary values 40 and 600.
  - Missing value ("Please enter a glucose value."), invalid values 39, 601, 120.5 and `"120"` ("Value must be between 40 and 600 mg/dl."), and invalid slots.
  - Invalid dates, future dates, and today accepted.
  - Duplicates on create and on update ("You already have an After lunch reading for this date."), the 4-per-day limit ("You can add only 4 readings per day."), concurrent duplicate creates.
  - Isolation between users, invalid ids, date-range filtering.
- **Reports**:
  - Exact daily, month-to-date and monthly figures (count, average, min, max, time in range, per-slot, per-day), checked against hand-calculated values.
  - The brief's example: selected 15 Oct 2026 gives daily 15 Oct, month-to-date 1–15 Oct, and monthly 1–30 Sep.
  - Readings from neighbouring months are excluded; February in a leap year is handled.
  - Days with no readings, per-user isolation, invalid or future periods, authentication required.

## API reference

All endpoints are JSON. Every error has the shape `{ "error": "message" }`. For validation errors (400), `error` lists every failed rule, and `details` repeats each message under its field name so forms can show it next to the input. Example: `{ "error": "Value must be between 40 and 600 mg/dl.", "details": { "value": "Value must be between 40 and 600 mg/dl." } }`.

| Method | Path | Body / query | Success |
| --- | --- | --- | --- |
| GET | `/health` | – | `200 {status:"ok"}` |
| POST | `/api/auth/register` | `{name, email, password}` | `201 {user}` and sets the session cookie |
| POST | `/api/auth/login` | `{email, password}` | `200 {user}` and sets the session cookie |
| POST | `/api/auth/logout` | – | `204`; deletes the session |
| GET | `/api/auth/me` | – | `200 {user}`, or `{user:null}` when signed out |
| GET | `/api/readings` | `?from=YYYY-MM-DD&to=YYYY-MM-DD` (optional) | `200 {readings:[...]}`, newest first |
| POST | `/api/readings` | `{date, slot, value}` | `201 {reading}` |
| PUT | `/api/readings/:id` | `{date, slot, value}` | `200 {reading}` |
| DELETE | `/api/readings/:id` | – | `204` |
| GET | `/api/reports/daily` | `?date=YYYY-MM-DD` (default today) | `200 report` |
| GET | `/api/reports/month-to-date` | `?date=YYYY-MM-DD` (default today): from the 1st of that month to the date | `200 report` |
| GET | `/api/reports/monthly` | `?date=YYYY-MM-DD` (default today): the whole month before the date's month | `200 report` |

Every report has the same shape. This example is `GET /api/reports/monthly?date=2025-04-15`:

```json
{
  "type": "monthly", "from": "2025-03-01", "to": "2025-03-31",
  "targetRange": { "low": 70, "high": 180 },
  "summary": { "count": 6, "average": 120, "min": 60, "max": 200, "inRangePercent": 66.7, "daysLogged": 3 },
  "bySlot": { "fasting": { "count": 3, "average": 103.3, "min": 90, "max": 120, "inRangePercent": 100 }, "...": {} },
  "days": [{ "date": "2025-03-01", "count": 2, "average": 150, "min": 100, "max": 200, "inRangePercent": 50 }],
  "readings": [{ "id": 1, "date": "2025-03-01", "slot": "fasting", "value": 100, "createdAt": "..." }]
}
```

Averages and percentages are rounded to one decimal place. When there are no readings, `count` is 0 and the statistics are `null`, and the UI shows an empty state. The daily report's `readings` lists each reading with its slot.

Status codes: `400` validation, `401` not signed in, `404` not found (including another user's reading), `409` duplicate slot or daily limit, `429` too many failed logins, `500` unexpected (details are logged on the server, never sent to the client).

## Security notes

- **Passwords**: bcrypt, cost factor 12, with a random salt per user. Passwords must be 8–72 characters, because bcrypt ignores bytes after the 72nd. When the email is unknown, a dummy hash is still checked, so response timing does not reveal which emails are registered.
- **Sessions**:
  - The token is 32 random bytes in an `HttpOnly`, `SameSite=Strict` cookie, marked `Secure` in production, and expires after 7 days.
  - The database stores only the token's SHA-256 hash.
  - Logout deletes the session row on the server.
- **CSRF**: `SameSite=Strict` plus JSON-only request bodies. CORS sends no credentials, so other origins can never use the cookie.
- **Brute force**: 10 failed logins per email+IP within 15 minutes returns `429`.
- **Other measures**:
  - Parameterised SQL everywhere.
  - Request body limit of 10 kB.
  - `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy` and `Cache-Control: no-store` headers.
  - `x-powered-by` disabled.
  - Generic `500` messages.

## Notes

### Assumptions

- **Monthly report.** It covers the whole month before the selected date's month, as in the brief's table (15 Oct 2026 gives 1 Sep – 30 Sep 2026). All three reports share one selected date, and it defaults to today.
- **"Today".** For the no-future-dates rule, "today" is the server's date (set with `TZ`). The date picker uses the browser's date. If users and the server are in different timezones, the two can disagree for a few hours around midnight.
- **Slot names.** Slots are stored as `fasting`, `after_breakfast`, `after_lunch` and `after_dinner`. The UI shows the brief's labels, with "Morning (fasting)" for the first.
- **"Whole number".** The API requires a JSON integer, so `"120"` (a string) and `120.5` are rejected with the range message.
- **Average rounding.** Rounded half-up to one decimal place, the same result as PostgreSQL `round(avg, 1)`. JSON shows `120` rather than `120.0`.
- **Sessions instead of JWT.** Login uses a server-side session in an httpOnly cookie. Logout then really ends the session, and the browser never holds a token that JavaScript could read.
- **Extras.**
  - Time in range (70–180 mg/dL) is shown as additional context. It is not part of the required statistics.
  - Bonus items done: the chart (hand-written SVG instead of Recharts, to avoid a dependency) and Docker Compose for PostgreSQL.

### What I'd improve with more time

- **Pagination** on `GET /readings` (`?page=&limit=`). Today the UI loads one month at a time.
- **Frontend tests** for the reading form with React Testing Library. The UI was checked by hand, end to end, in a real browser against the running API and database (register, validation messages, add, duplicate, edit, delete, reports, logout, 404) at 1366px and 390px widths.
- **Shared login limits.** Keep the login rate-limit counters in Redis or the database. They are in process memory now, so they reset on restart and aren't shared between instances.
- **User timezone.** Send the user's timezone with each request, so "today" is the user's date, not the server's.
- **Remaining bonus items:** cached report results in Redis, a BullMQ reminder job, a doctor role and a dark theme.
