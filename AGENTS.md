# AGENTS.md — Cherry

## Project Context
Cherry helps Indian B.Tech CSE graduates and government-job aspirants track exam notifications, private IT opportunities, check eligibility, and plan syllabus preparation.

- **Stack:** Next.js (TypeScript, Tailwind CSS, React Query, Recharts), Express         (TypeScript, Zod, JWT HTTP-only cookies), PostgreSQL, Prisma
- **Commands:** `npm run build` · `npm test` · `npm run lint`
- **Roadmap & Phase Acceptance Criteria:** See `ROADMAP.md`

## Recruitment Dates
- Each date record includes: `status` (`expected` | `announced` | `confirmed` | `revised`), `source`, `fetched_at`, and `verified_by`.
- `expected` dates must **always** be labeled as estimates in the UI.
- Store dates in IST (`Asia/Kolkata`); use date-only values (`YYYY-MM-DD` / PostgreSQL `DATE`) where no time is given.

## Eligibility
- Rules are data, versioned per notification (`EligibilityRuleVersion`), never hard-coded.
- Age is calculated strictly as on the notification's cutoff date.
- Unit tests must cover edge cases: cutoff-day birthdays, stacked relaxations (e.g., category + PwBD), extended degree duration flagging, and missing/unconfirmed criteria.

## Sensitive Data & Privacy (DPDP Act 2023)
- **Sensitive fields:** caste category, DOB, disability status/percentage, income, and uploaded certificates.
- **Never** log sensitive fields in server logs, error payloads, or analytics, and never include them in AI prompts unless explicitly required.
- Store uploaded documents privately; serve only via short-lived signed URLs.
- Track explicit user consent in append-only `dpdp_consents` events (`version`, `action`, `occurred_at`) before storing or processing sensitive profile data.

## External Sources
- Respect `robots.txt` and site terms of service.
- Rate-limit and cache all external fetches.
- Never mark extracted notification data as `confirmed` without explicit user verification (`verified_by`).

## Ask Before
- Changing the database schema (`prisma/schema.prisma`)
- Adding new dependencies
- Deleting data or dropping tables
- Modifying authentication or cookie security settings
