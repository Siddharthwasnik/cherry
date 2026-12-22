# Cherry

Cherry helps Indian government-job aspirants track recruitment notifications,
check eligibility against versioned rules, and plan syllabus preparation.

> **Status: Phase 4 — Reminders and calendar (implemented).** Phase 0, Phase 1
> (accounts, DPDP profile/consent, personal tracker and syllabus), Phase 2
> (verified recruitment data, revisions, source documents, audit log and admin
> UI), Phase 3 (versioned eligibility rules, cutoff-date age calculation,
> stacked relaxations, rule-by-rule explanations, API and web eligibility card)
> and Phase 4 (7/3/1-day IST apply-by reminders, email delivery, idempotent
> scheduled job, revision reconciliation, per-exam opt-out, `.ics` calendar
> export and reminder UI) are implemented with passing lint, typecheck, tests
> and build. See [`ROADMAP.md`](ROADMAP.md).

## Repository layout

```
apps/
  api/        Express 5 + TypeScript + Prisma API (port 5000)
  web/        Next.js 16 App Router web app (port 3000)
packages/
  shared/     Zod schemas and types shared by both apps
docs/         API and model documentation
```

`packages/shared` is the single source of truth for shared contracts. The API
validates its responses with the same schemas the web client uses to parse
them.

## Prerequisites

- Node.js 22.12+ (Node 24 LTS recommended)
- npm 11+
- PostgreSQL 14+ (local or hosted)

## Setup

1. Install dependencies from the repository root:

   ```bash
   npm install
   ```

   This links the workspaces and runs `prisma generate` for the API.

2. Configure the API environment:

   ```bash
   cp apps/api/.env.example apps/api/.env
   ```

   Fill in `DATABASE_URL` (runtime connection; a pooled URL such as Supabase
   port `6543` is fine) and `DIRECT_URL` (direct/session connection used by
   Prisma CLI commands; port `5432` on Supabase). Percent-encode special
   characters in the password (for example `@` becomes `%40`).

3. Optionally configure the web environment:

   ```bash
   cp apps/web/.env.example apps/web/.env.local
   ```

4. Start the API and web app in separate terminals:

   ```bash
   npm run dev:api    # http://localhost:5000
   npm run dev:web    # http://localhost:3000
   ```

   The health check is `GET http://localhost:5000/api/v1/health` and the web
   page at `/` displays its result.

## Environment variables

### API (`apps/api/.env`)

| Variable       | Required | Default                  | Purpose                                                                 |
| -------------- | -------- | ------------------------ | ----------------------------------------------------------------------- |
| `NODE_ENV`     | No       | `development`            | `development`, `test` or `production`                                   |
| `PORT`         | No       | `5000`                   | HTTP port                                                                |
| `DATABASE_URL` | Yes      | —                        | PostgreSQL URL used by the API runtime                                  |
| `DIRECT_URL`   | No       | falls back to `DATABASE_URL` | Direct/session PostgreSQL URL used by Prisma CLI (migrations, `db execute`) |
| `CLIENT_URL`   | No       | `http://localhost:3000`  | Allowed CORS origin                                                     |
| `CORS_ORIGINS` | No       | falls back to `CLIENT_URL` | Comma-separated exact allowed origins                                 |
| `TRUST_PROXY`  | No       | `false`                  | Set to `true` only behind a trusted reverse proxy                       |
| `SUPABASE_JWKS_URL` | Yes | —                    | Supabase JWKS endpoint for access-token verification                    |
| `SUPABASE_URL` or `SUPABASE_JWT_ISSUER` | Yes | —       | JWT issuer; derived from `SUPABASE_URL` (`<url>/auth/v1`) when set       |
| `SUPABASE_JWT_AUDIENCE` | No | `authenticated`           | Expected JWT audience                                                   |
| `REMINDER_EMAIL_API_KEY` | No | —                       | Resend API key for deadline reminder emails; set with `REMINDER_EMAIL_FROM` to enable sending |
| `REMINDER_EMAIL_FROM` | No | —                        | Verified sender address for reminder emails (for example `Cherry <reminders@your-domain>`); set with `REMINDER_EMAIL_API_KEY` |
| `REMINDER_SCHEDULER_ENABLED` | No | `true`                  | Runs the in-process reminder scheduler when both email variables are set |
| `REMINDER_SCHEDULER_INTERVAL_MS` | No | `60000`                  | Scheduler polling interval in milliseconds (minimum 1000)                |

### Web (`apps/web/.env.local`)

| Variable              | Required | Default                          | Purpose                     |
| --------------------- | -------- | -------------------------------- | --------------------------- |
| `NEXT_PUBLIC_API_URL` | No       | `http://localhost:5000/api/v1`   | Base URL of the Cherry API  |
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | —                             | Supabase project URL used for auth |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Yes | —                  | Supabase publishable (anon) key |

No `.env*` file other than `.env.example` may be committed.

## Scripts

| Command                       | Description                                                        |
| ----------------------------- | ------------------------------------------------------------------ |
| `npm run build`               | Build shared package, API and web app                              |
| `npm run lint`                | Run ESLint across the repository                                   |
| `npm run typecheck`           | Run `tsc --noEmit` for every workspace                             |
| `npm test`                    | Run all Vitest suites (database integration tests run when `DIRECT_URL`/`DATABASE_URL` is configured, otherwise they are skipped) |
| `npm run dev:api`             | Start the API with watch mode                                      |
| `npm run dev:web`             | Start the Next.js dev server                                       |
| `npm run start:api`           | Start the built API                                                |
| `npm run start:web`           | Start the built web app                                            |
| `npm run build:shared`        | Compile `@cherry/shared` to `dist/`                                |
| `npm run db:generate`         | Generate the Prisma client                                         |
| `npm run db:migrate`          | Create/apply development migrations                                |
| `npm run db:deploy`           | Apply committed migrations                                         |
| `npm run db:seed`             | Run the Prisma seed command                                        |
| `npm run db:studio`           | Open Prisma Studio                                                 |

## Health endpoint

`GET /api/v1/health` runs `SELECT 1` through Prisma and returns:

- `200` with `{ "status": "ok", "database": "connected", "checkedAt": "..." }`
  when the database responds.
- `503` with `{ "status": "degraded", "database": "disconnected", "checkedAt": "..." }`
  when it does not.

Both bodies are validated with the shared `HealthResponseSchema`. See
[`docs/api.md`](docs/api.md) for the full contract.

## Database and Prisma

- Prisma 7 configuration lives in `apps/api/prisma.config.ts`; the schema is
  `apps/api/prisma/schema.prisma`.
- The API runtime connects with `DATABASE_URL` through `@prisma/adapter-pg`.
  Prisma CLI commands use `DIRECT_URL` (falling back to `DATABASE_URL`).
- Phase 1 defines the accounts, profile, consent and personal tracker models;
  Phase 2 adds organisations, exams, notifications, revision history, source
  documents, recruitment dates and audit logs in separate tables. Phase 3 adds
  versioned eligibility rules and user-owned evaluation snapshots. Phase 4 adds
  reminder subscriptions, reminder schedules and delivery records; delivery
  records store only status/provider metadata, never profile data. See
  [`docs/models.md`](docs/models.md).
- The generated client is written to `apps/api/src/generated/prisma` and is
  gitignored. `npm install` regenerates it.
- `apps/api/scripts/reset-dev-db.sql` drops and recreates the `public` schema
  for development only. Run it manually from `apps/api`:

  ```bash
  npx prisma db execute --file scripts/reset-dev-db.sql
  ```

- Migration SQL files must stay UTF-8 (no BOM, no UTF-16).

## Verification

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

Unit tests run offline and mock the database. When `DIRECT_URL`/`DATABASE_URL`
is configured (for example from `apps/api/.env`), the API test suite also runs
database integration tests against that database. They require the committed
migrations to be applied and the `anon` and `authenticated` roles to exist; the
RLS test verifies every table has RLS enabled, no policies, no grants to
`anon`/`authenticated`/`PUBLIC`, no leaked default privileges, and denies direct
role selects. The schema tests verify CHECK constraints and array column rules.

## CI

`.github/workflows/ci.yml` runs lint, typecheck, tests and the build on Node 24,
rejects tracked `.env*` files other than `.env.example`, and has two jobs
against PostgreSQL 16 services:

- `database` creates the `anon`/`authenticated` roles, applies migrations and
  runs the API test suite including the constraint and RLS tests.
- `health` starts the API and requires `/api/v1/health` to return `200` with
  `database: "connected"`.

## Security and privacy

- Secrets live only in untracked `.env*` files. `.gitignore` excludes
  `node_modules`, build output, generated Prisma client and real env files.
- The request logger records method, path without query string, status and
  duration. Request bodies, headers and query strings are never logged.
- Phase 1 stores personal data only after an explicit DPDP consent event is
  recorded in the append-only `dpdp_consents` table. Phase 2 recruitment data
  lives in separate tables. The DPDP Act 2023 rules in [`CLAUDE.md`](CLAUDE.md)
  apply to all phases.
- Provider keys (Supabase API keys, `GEMINI_API_KEY`, etc.) are not needed in
  Phase 0 and should stay out of the env file until the phase that uses them.

## Documentation

- [`docs/api.md`](docs/api.md) — endpoint contracts and error envelope
- [`docs/models.md`](docs/models.md) — schema status and modelling rules
- [`ROADMAP.md`](ROADMAP.md) — phases and acceptance tests
- [`CLAUDE.md`](CLAUDE.md) — engineering rules
