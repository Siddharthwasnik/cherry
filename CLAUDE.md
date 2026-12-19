# Cherry – Project Development Rules

## Project context
Cherry helps Indian government-job aspirants track recruitment notifications,
check eligibility, and plan syllabus preparation.

Stack (edit if you choose differently):
- Frontend: Next.js 16 (App Router) + TypeScript, React Query, Tailwind CSS, Zod
- Backend: Node.js + Express + TypeScript
- Database: PostgreSQL with Prisma (migrations required)
- Shared: `/packages/shared` for types and Zod schemas
- Tests: Vitest (unit/integration), Playwright (end-to-end)

Commands:
- Install: `npm install`
- Build: `npm run build`
- Test: `npm test`
- Lint and typecheck: `npm run lint` and `npm run typecheck`

Folder layout:
```
/apps/web            React frontend
/apps/api            Node backend
  /src/controllers   HTTP handling only
  /src/services      business logic
  /src/repositories  database access only
  /src/models        domain models
/packages/shared     shared types and validation schemas
/docs                endpoint and model documentation
ROADMAP.md           phases and acceptance tests
```

Read `ROADMAP.md` at the start of every session. Work only on the current phase.

## Architecture
- Keep the backend modular. Controllers call services, services call repositories.
  Controllers never touch the database directly.
- Use TypeScript throughout. No `any` without a written reason.
- Share types and Zod schemas between frontend and backend from `/packages/shared`.
- Keep recruitment intelligence (exams, notifications, dates, rules) in separate
  tables and modules from personal user data (profiles, progress, documents).

## Development workflow
- Inspect existing code before making changes.
- Never rewrite working modules unnecessarily.
- Implement one feature at a time, with its tests.
- Run build, lint, typecheck and tests after every change. Fix failures before moving on.
- Do not leave incomplete placeholder functionality. Finish it or do not add it.
- Make small, focused commits with clear messages.
- Every schema change needs a Prisma migration.
- Do not move to the next phase until the current phase passes its acceptance tests.

## Ask before
Stop and ask the owner before you:
- change the database schema,
- add or remove a dependency,
- delete data or files,
- touch authentication or authorization,
- change how a verified recruitment record is stored.

## Data integrity
- Never invent recruitment dates, vacancies, fees, age limits or eligibility rules.
  If the source does not state it, store it as unknown.
- Every date has a status: `expected` (estimated from past pattern),
  `announced`, `confirmed`, or `revised`.
- Expected dates are always labeled as estimates in the UI and API responses.
  Never show an expected date as if it were official.
- Every date records: source document or URL, `fetched_at`, and `verified_by`.
- Store dates in IST. Use date-only values where the source gives no time.
- Preserve original source documents (PDFs, pages) and a full change history.
- Record supporting evidence (document, page, quoted snippet) for each extracted field.
- Never silently overwrite verified recruitment data. Changes create a new revision
  and must be reviewed.

## Eligibility rules
- Eligibility rules are data, versioned per notification. Never hard-code them.
- Calculate age as on the cutoff date stated in that notification.
- Category relaxations (SC, ST, OBC, EWS, PwD, ex-servicemen) come from the
  notification's data, not from assumptions.
- Required tests: birthday exactly on the cutoff date, stacked relaxations,
  missing data (result must be "cannot determine", never a guess).

## Security and privacy
- Never expose secrets in frontend code. Use environment variables; never commit `.env`.
- Enforce user ownership on every private record, on the server side.
- Validate every API request body, query and parameter with a Zod schema.
- Sensitive attributes: caste category, date of birth, disability status, income,
  uploaded certificates. Protect them:
  - never write them to logs,
  - never send them to AI prompts unless strictly required,
  - store uploaded documents privately and serve them with short-lived signed URLs,
  - collect them only with clear user consent (DPDP Act 2023).
- Audit every administrative change (who, what, when, before and after).
- Rate-limit authentication and public endpoints.

## AI usage
- Use AI for extraction and recommendations only.
- Validate every AI response against a Zod schema. Reject and log anything invalid.
- AI never creates or changes official records on its own. Extracted data goes to a
  review queue and a human approves it.
- Keep source evidence with every extracted field.
- Record the model and prompt version used for each extraction.

## External sources
- Respect `robots.txt` and each site's terms of use.
- Rate-limit and cache requests. Do not overload government servers.
- Store the exact source URL and fetch time with every collected document.

## Quality
- Every screen has loading, empty and error states.
- Build responsive interfaces that work on small phones.
- Avoid duplicate API calls. Use query caching.
- Paginate every list endpoint.
- Meet basic accessibility: keyboard focus, labels, sufficient contrast.
- Document every new endpoint and model in `/docs`.
- Write tests with each feature: unit tests for services, integration tests for endpoints.
