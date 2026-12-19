# Cherry

Cherry helps Indian government-job aspirants track recruitment notifications,
check eligibility against versioned rules, and plan syllabus preparation.

> **Status: Phase 0 – Foundation.** This repository currently contains the
> monorepo, shared Zod schemas, the API health endpoint and a web readiness
> page. Accounts, recruitment data, eligibility, reminders, the planner and AI
> extraction arrive in later phases — see [`ROADMAP.md`](ROADMAP.md).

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
| `TRUST_PROXY`  | No       | `false`                  | Set to `true` only behind a trusted reverse proxy                       |

### Web (`apps/web/.env.local`)

| Variable              | Required | Default                          | Purpose                     |
| --------------------- | -------- | -------------------------------- | --------------------------- |
| `NEXT_PUBLIC_API_URL` | No       | `http://localhost:5000/api/v1`   | Base URL of the Cherry API  |

No `.env*` file other than `.env.example` may be committed.

## Scripts

| Command                       | Description                                                        |
| ----------------------------- | ------------------------------------------------------------------ |
| `npm run build`               | Build shared package, API and web app                              |
| `npm run lint`                | Run ESLint across the repository                                   |
| `npm run typecheck`           | Run `tsc --noEmit` for every workspace                             |
| `npm test`                    | Run all Vitest suites (no database or `.env` required)             |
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
- Phase 0 defines the generator and PostgreSQL datasource only — **no domain
  models yet**. Phase 1 introduces the first models and migration. See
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

All unit tests run offline and mock the database. The API health check against
a real database is exercised locally and in CI.

## CI

`.github/workflows/ci.yml` runs lint, typecheck, tests and the build on Node 24,
rejects tracked `.env*` files other than `.env.example`, and runs a separate
job against a PostgreSQL 16 service that starts the API and requires
`/api/v1/health` to return `200` with `database: "connected"`.

## Security and privacy

- Secrets live only in untracked `.env*` files. `.gitignore` excludes
  `node_modules`, build output, generated Prisma client and real env files.
- The request logger records method, path without query string, status and
  duration. Request bodies, headers and query strings are never logged.
- Phase 0 stores no personal data. The DPDP Act 2023 rules in
  [`CLAUDE.md`](CLAUDE.md) apply to all later phases.
- Provider keys (Supabase API keys, `GEMINI_API_KEY`, etc.) are not needed in
  Phase 0 and should stay out of the env file until the phase that uses them.

## Documentation

- [`docs/api.md`](docs/api.md) — endpoint contracts and error envelope
- [`docs/models.md`](docs/models.md) — schema status and modelling rules
- [`ROADMAP.md`](ROADMAP.md) — phases and acceptance tests
- [`CLAUDE.md`](CLAUDE.md) — engineering rules
