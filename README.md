# Cherry

Cherry helps Indian B.Tech CSE graduates and government-job aspirants track exam notifications and private IT opportunities, check eligibility against versioned criteria, and plan syllabus preparation.

## Repository layout

```
apps/
  api/        Express + TypeScript + Prisma API (port 5000)
  web/        Next.js App Router web app (port 3000)
packages/
  shared/     Zod validation schemas, enums and types used by both apps
```

`packages/shared` is the single source of truth for request validation. The API parses incoming payloads with these schemas and the web app imports the same schemas for client-side validation, so the two can never drift apart.

## Phase 1 features (shipped)

- **Auth** — register/login/logout with JWT in an HTTP-only cookie, Zod validation, per-IP auth rate limiting, origin checks, and DPDP account erasure (`DELETE /api/v1/auth/me`).
- **Profile** (`/profile`) — DPDP consent tracking, DOB, B.Tech CSE details, category, PwBD, domicile, experience and skills; sensitive fields are marked and never logged.
- **Opportunity tracker** (`/opportunities`, `/opportunities/[id]`) — full CRUD, search/filter/sort/pagination, recruitment dates with provenance (`expected` dates are always badged as estimates), and versioned eligibility rules.
- **Eligibility** (`/eligibility`) — verdict tabs (All / Eligible / Not eligible / Needs review) with counts, per-criterion explanations, and a data-driven evaluator for age on the cutoff date, stacked relaxations and extended degree durations.
- **Dashboard** (`/dashboard`) — summary cards, upcoming deadlines and exams in IST, recent updates, eligibility breakdown and status breakdown, in light and dark themes.
- **Landing page** (`/`) — session-aware calls to action.

See [`docs/phase1-checklist.md`](docs/phase1-checklist.md) for the full Phase 1 end-to-end verification checklist.

## Prerequisites

- Node.js 20+ and npm 10+
- PostgreSQL 14+ (local or hosted, e.g. Supabase)

## Setup

1. Install dependencies from the repo root:

   ```bash
   npm install
   ```

   This also links the workspaces and builds `@cherry/shared`.

2. Configure the API environment:

   ```bash
   cp apps/api/.env.example apps/api/.env
   ```

   Fill in `DATABASE_URL`, `JWT_SECRET` and `CLIENT_URL` (see `.env.example` for the expected keys). Use a long random value for `JWT_SECRET`.

   **Connection-string encoding:** if the database password contains special characters such as `@`, `#`, `%` or `/`, percent-encode them in `DATABASE_URL` (for example `@` becomes `%40`).

3. Optionally configure the web environment:

   ```bash
   cp apps/web/.env.example apps/web/.env.local
   ```

4. Apply the database schema and seed development data:

   ```bash
   npm run db:deploy
   npm run db:seed
   ```

   The seed is idempotent and creates the development-only demo account `demo@cherry.local` / `CherryDemo123`, four sample opportunities with rule versions and expected dates (no invented dates — every seeded date has status `expected` and no `dateValue`).

## Development

Run the two servers in separate terminals:

```bash
npm run dev:api    # http://localhost:5000
npm run dev:web    # http://localhost:3000
```

The API health check is `GET http://localhost:5000/api/v1/health`. The web app reads the API base URL from `NEXT_PUBLIC_API_URL` (default `http://localhost:5000/api/v1`).

Both dev scripts build `@cherry/shared` first. If you change a schema in `packages/shared/src`, rebuild it with `npm run build:shared` (or restart the dev script).

## Scripts

| Command | Description |
| --- | --- |
| `npm run build` | Build shared package, API and web app |
| `npm run lint` | Typecheck all workspaces |
| `npm test` | Run shared, API and web unit tests (Vitest) |
| `npm run dev:api` | Start the API with watch mode |
| `npm run dev:web` | Start the Next.js dev server |
| `npm run build:shared` | Compile `@cherry/shared` to `dist/` |
| `npm run db:deploy` | Apply Prisma migrations (`prisma migrate deploy`) |
| `npm run db:seed` | Run the idempotent seed script |

Web unit tests render components (badges, labels) through `react-dom/server`, so
component logic can be tested without a browser.

## Verification

```bash
npm run lint
npm test        # shared 10 · API 48 · Web 75 tests
npm run build
```

The manual end-to-end checklist lives in [`docs/phase1-checklist.md`](docs/phase1-checklist.md).

## Security and privacy notes

- **Never commit `.env` files or secrets.** `.gitignore` excludes `.env`, `.env.*` (except `.env.example`), `node_modules`, build output and coverage. If a database password is ever committed, rotate it immediately.
- Sensitive candidate fields (DOB, category, disability status, income, certificates) require recorded DPDP Act 2023 consent before storage and are never written to logs or error payloads. The request logger intentionally logs only method, path (without query string), status and duration.
- Auth endpoints (`login`, `register`, `password`) are rate-limited per client IP (10 requests / 15 minutes, sliding window, in-memory — single-instance only). State-changing requests are rejected when an `Origin`/`Referer` header is present and does not match `CLIENT_URL`. Set `TRUST_PROXY=true` only when running behind a trusted reverse proxy so per-client IPs are used.
- Users can erase their account and all associated data via `DELETE /api/v1/auth/me` (DPDP erasure; cascades to profile, opportunities, dates and rule versions).
- Uploaded documents (future phases) must be stored privately and served via short-lived signed URLs only.
- Recruitment dates marked `expected` are estimates and are always displayed as such. Only verified data may be marked `confirmed`.
- Rules with `verifiedBy: null` (unverified templates, including seeded ones) can only produce a `needs_review` verdict, never a confident `eligible` result.

## Database & migrations

- Prisma schema lives at `apps/api/prisma/schema.prisma`. Do not change it without agreement.
- Migration SQL files **must stay UTF-8** (no BOM, no UTF-16). On Windows, avoid generating them with PowerShell `>` redirection (which writes UTF-16LE); use the Prisma CLI or a UTF-8 writer. A UTF-16 migration file fails with `P3018 ... string contains embedded null`.
- If a migration attempt fails, resolve it with `npx prisma migrate resolve --rolled-back <migration_name>` from `apps/api` before redeploying.

## Tech stack

- **API:** Express 4, TypeScript, Zod, Prisma, PostgreSQL, JWT in HTTP-only cookies, bcrypt, helmet, Vitest
- **Web:** Next.js 15 (App Router), React 19, Tailwind CSS v4, TanStack React Query, Recharts, Vitest
- **Shared:** `@cherry/shared` — Zod schemas, enums and inferred input types
