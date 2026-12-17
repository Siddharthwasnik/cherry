# Cherry — Phase 1 End-to-End Checklist

Phase 1 delivers the core foundation: secure auth, DPDP-compliant candidate profile,
opportunity tracker with date provenance, a data-driven versioned eligibility engine,
the eligibility page, the dashboard and a refreshed landing page.

Use this checklist to verify a Phase 1 build manually or during release review. Every
item below was executed against the production builds (`npm run build` → `node apps/api/dist/server.js`
and `next start`) with throwaway accounts that were deleted afterwards.

- **Last full pass:** 17 Dec 2026
- **Automated gates:** `npm run lint` ✓ · `npm test` ✓ (133 tests: shared 10, API 48, web 75) · `npm run build` ✓
- **Live smoke:** API end-to-end checks per slice (Slices 1–7) plus production web route probes; server logs
  captured during each run were scanned for sensitive values and contained none.

---

## 1. Automated gates

| Gate | Command | Pass criteria |
| --- | --- | --- |
| Typecheck all workspaces | `npm run lint` | Exit 0 (shared, api, web `tsc --noEmit`) |
| Unit tests | `npm test` | Exit 0; shared 10, API 48, web 75 |
| Production build | `npm run build` | Shared compiles first; Next.js builds `/`, `/dashboard`, `/eligibility`, `/login`, `/opportunities`, `/opportunities/[id]`, `/profile`, `/register` |
| Shared schema single source | `grep` in `apps/web/src` | No duplicated Zod schemas; all validation imported from `@cherry/shared` |

### Unit test coverage highlights

- **Shared (10):** auth, profile, opportunity, date, rule and eligibility schemas — including invalid dates, string trimming and strict unknown-key rejection.
- **API (48):** eligibility evaluator edge cases — cutoff-day birthdays (eligible and just-over), stacked relaxations (category + PwBD), extended degree duration flagging, unverified rules returning `needs_review`, missing criteria, domicile/experience/backlog checks; auth cookie helper; date/duration helpers.
- **Web (75):** URL builder, schema helpers, profile/skills/opportunity/rule form state helpers, rule display formatting, eligibility verdict copies and tab counts, dashboard counts/breakdowns, date formatting in IST, labels/options completeness, and SSR-rendered badge logic (including `expected` → Estimate badge priority).

---

## 2. Authentication & session security

- [x] Register (`/register`) validates name, email, password and requires explicit DPDP consent checkbox; rejection messages are announced via `role="alert"`/`aria-describedby`.
- [x] Successful registration signs the user in and redirects to `next` or `/dashboard`.
- [x] Login (`/login`) accepts valid credentials, shows a generic invalid-credentials error, and respects `?next=`.
- [x] Session cookie is HTTP-only, `SameSite=Lax`, `Secure` in production, and cannot be read from client JS.
- [x] `GET /api/v1/auth/me` returns the current user; unauthenticated protected routes redirect to `/login?next=…`.
- [x] Logout clears the cookie; visiting a protected route afterwards redirects to `/login`.
- [x] Signing in to an already-authenticated page redirects to the dashboard.
- [x] Auth endpoints are rate-limited (10 requests / 15 minutes per IP) returning `429 RATE_LIMITED` with `Retry-After`.
- [x] State-changing requests from a mismatched `Origin`/`Referer` are rejected with `403 ORIGIN_NOT_ALLOWED`; requests without those headers (e.g. curl) remain allowed.
- [x] `DELETE /api/v1/auth/me` erases the account and all cascaded data, clears the cookie, and returns 204.

## 3. Candidate profile (DPDP Act 2023)

- [x] `/profile` requires DPDP consent before sensitive details can be saved; consent timestamp and version (`2023-08-11`) are recorded and refetched.
- [x] Sensitive fields (DOB, category, PwBD status/percentage, income, domicile, certificates) carry a visible "Sensitive" marker.
- [x] DOB is stored as a date-only value in IST and is used to calculate age exactly as on each notification's cutoff date.
- [x] Education fields cover degree, branch, percentage, completion status, `courseDurationYears`, `standardDurationYears`, backlogs and completion year.
- [x] Skill tags accept Enter/comma, reject duplicates/over-long tags, and allow removal.
- [x] Client-side validation mirrors the shared Zod schema; server field errors are mapped back onto the form and the first invalid field receives focus.
- [x] Saving shows an "Unsaved changes" → "Saved" indicator and a success toast.
- [x] Sensitive values never appear in server logs, error payloads or URLs.

## 4. Opportunity tracker & recruitment dates

- [x] `/opportunities` lists only the signed-in user's opportunities with search (title/organization, debounced), category/status filters, sorting and pagination; filter state is reflected in the URL and survives reload/back.
- [x] Desktop table and mobile card layouts both render; an empty search/filter result offers a clear reset; a brand-new account gets an onboarding empty state that opens the create dialog.
- [x] Create, edit and delete (with confirmation dialog) work from both the list and the detail page; toasts confirm each action; counts refresh everywhere.
- [x] `/opportunities/[id]` shows overview, official link, notes, dates timeline, eligibility preview and rule versions.
- [x] Dates record `dateType`, `label`, optional `dateValue`, `status`, `source`, `verifiedBy`, `fetched_at`; a date with no value renders "Not announced".
- [x] Every `expected` date (or date flagged as an estimate) renders the amber **Estimate** badge next to its status badge; confirmed/announced/revised dates without the estimate flag do not.
- [x] Dates without a value cannot be marked `confirmed` without a value; verifier/source fields are captured.
- [x] Invalid or missing dates are rejected by the shared Zod schema on both client and server.

## 5. Versioned eligibility rules & evaluator

- [x] Rules are stored as immutable `EligibilityRuleVersion` rows per opportunity with version numbers, `verifiedBy`, `source` and notes.
- [x] The rule editor supports age window, cutoff date, age relaxations (category-specific and PwBD), allowed degrees/branches, minimum percentage, final-year allowance, backlog limit, experience, domicile requirement, strict duration flag and notes.
- [x] Publishing a rule creates the next `version` as active and marks earlier versions inactive in one transaction — existing versions are never mutated.
- [x] A rule with `verifiedBy: null` (including seeded rules) produces `needs_review`, never `eligible`.
- [x] Verified rule outcomes: `eligible`, `not_eligible` and `needs_review` each include per-criterion pass/fail/unverified explanations and effective age limits.
- [x] Evaluator edge cases are unit tested: cutoff-day birthday (eligible on the cutoff day, not eligible one day after), stacked relaxations (category + PwBD), extended degree duration flag, missing/unconfirmed criteria.
- [x] A user without a saved profile receives `409 PROFILE_REQUIRED` from eligibility endpoints, and the UI shows a link/CTA to `/profile`.

## 6. Eligibility page

- [x] `/eligibility` loads the eligibility index for the signed-in user.
- [x] Four tabs — All, Eligible, Not eligible, Needs review — show per-tab counts and support keyboard navigation (arrow keys, Home, End); the active tab uses `aria-selected` and a roving tabindex.
- [x] Items are grouped by verdict with reasons linking to the opportunity/rule; `unchecked` items ("Without a rule") are listed in Needs review with a clear hint.
- [x] When every tracked opportunity lacks an active rule, an explanatory banner explains that rules must be added first.
- [x] Publishing a new verified rule version updates the verdict on the next load (e.g. `needs_review` → `eligible`).
- [x] Deleting an opportunity removes it from the eligibility index.
- [x] Results are scoped to the signed-in user; another user's data is never visible.

## 7. Dashboard

- [x] `/dashboard` is protected by `AuthGuard` and renders the sidebar shell on desktop and a modal navigation drawer on mobile.
- [x] Empty account: onboarding `EmptyState` with "Add opportunity" opening the create dialog, plus a profile/opportunities secondary action.
- [x] Summary cards: Total opportunities, Active opportunities (`upcoming` + `open` + `exam_scheduled`), Eligible, Needs review. The Needs review hint calls out `unchecked` items ("without an active rule") when present.
- [x] Upcoming deadlines & exams: next 8 non-archived dates on or after today (IST) in ascending order, each with date chip, label, status/estimate badges, opportunity link, days-away phrasing ("Today", "Tomorrow", "in N days") and tone.
- [x] Past dates and dates belonging to archived opportunities are excluded from Upcoming deadlines.
- [x] Recent updates: 5 most recently updated opportunities (newest first) with category/status badges, organisation, "Updated <IST timestamp>", next deadline and Estimate badge where applicable.
- [x] Eligibility card: stacked bar with accessible `role="img"` summary, four rows (Eligible, Not eligible, Needs review, Without a rule) with counts and percentages, or profile-missing empty state with a CTA to `/profile`.
- [x] By-status card: progress bars for every status present, with `role="progressbar"` values, counts and percentages.
- [x] Loading skeleton and error state with Retry; mutations from the dashboard dialog invalidate and reload dashboard data.

## 8. Landing page & theming

- [x] `/` server-renders the value proposition for Indian B.Tech CSE graduates and government-job aspirants, feature cards and footer.
- [x] Session-aware CTA: while the session loads it shows a skeleton; signed-in visitors get "Open dashboard"; signed-out visitors get "Create free account" and "Sign in".
- [x] Theme toggle works in light and dark mode and persists the choice.
- [x] No placeholder copy from earlier slices remains.

## 9. Accessibility pass

- [x] Every form control is associated with a label or `aria-label`; an AST audit of the web app found 66 controls and 49 `Field` wrappers, all with matching `htmlFor`/`id` and zero missing ids.
- [x] Error messages are wired via `aria-invalid` and `aria-describedby`; the first invalid field receives focus on submit.
- [x] Dialogs use `role="dialog"`, `aria-modal="true"`, `aria-labelledby`/`aria-describedby`, move focus to `[data-dialog-autofocus]` (first field, or **Cancel** in destructive confirmations), trap Tab/Shift+Tab, close on Escape, lock background scroll, and restore focus to the trigger on close.
- [x] Mobile navigation drawer behaves as a modal navigation dialog with initial focus, Tab trap, Escape close, scroll lock and focus restore.
- [x] Toasts render inside `aria-live="polite"`; error toasts use `role="alert"`; dismiss buttons are labelled.
- [x] Decorative icons are `aria-hidden="true"`; icon-only buttons have accessible names.
- [x] Contrast fixes: primary buttons in dark mode use `bg-red-600` with white text (>= 4.5:1), placeholders meet contrast in both themes, icon-only dismiss buttons and outline/status icons use darker slate tokens.
- [x] Charts/breakdowns expose text alternatives (`role="img"` label, `role="progressbar"` values) and never rely on colour alone (labels and counts are always shown).
- [x] Visible `focus-visible` outlines on interactive controls and links.

## 10. Privacy & logging verification

- [x] Request logger records only method, path (without query string), status and duration — no body, email, DOB, category, income, disability, certificates or tokens.
- [x] Error handler returns generic messages for unexpected errors (no stack traces in production) and never echoes secrets.
- [x] Live API smoke runs created throwaway users, loaded sensitive profile fields, rules and opportunities, drove every endpoint, then deleted the users; a log scan for those email addresses, passwords, DOB, category, income, percentage, domicile, rule notes, organisation and opportunity titles found **0** sensitive values in server logs.
- [x] `.env` files remain untracked; `.env.example` contains no secret values.
- [x] Rate limiter state is in-memory and single-instance only (documented in README); multi-instance deployment would need a shared store.

## 11. Responsive & visual checks

- [x] Sidebar navigation on desktop; header with theme toggle, mobile menu button and user menu.
- [x] Opportunities list switches between table and cards; dashboard collapses to a single column on mobile; dialogs fit small viewports (`max-h-[90vh]`, scrollable).
- [x] Both light and dark palettes are defined for every new component.
- [x] `prefers-reduced-motion` respected where transitions/animations are used.

## 12. Deployment dry-run (optional — not executed)

Phase 1 was verified locally against the hosted PostgreSQL database. A full deployment
dry-run (web on Vercel + API on a Node host) was **not** performed in this pass.

When deploying, note that cross-site cookies require `SameSite=None; Secure` plus a strict
allow-list for `CLIENT_URL`; changing cookie/auth settings requires explicit approval per
`AGENTS.md`. Required production env vars:

- **API:** `DATABASE_URL`, `JWT_SECRET` (long random), `CLIENT_URL` (exact web origin), `NODE_ENV=production`, `PORT` (host-provided), `TRUST_PROXY=true` only behind a trusted proxy.
- **Web:** `NEXT_PUBLIC_API_URL` pointing at `https://<api-host>/api/v1`.
- Run `npm run db:deploy` against the production database; do not run the development seed against production.

---

## Phase 2 & 3

Phase 2 (Preparation OS) and Phase 3 (Notification Monitoring) are **not started**. Both
require schema changes and new dependencies that are listed for approval in the development
plan. See `ROADMAP.md` for the acceptance criteria.
