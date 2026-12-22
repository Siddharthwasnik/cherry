# Cherry – Roadmap

Rule: finish a phase only when **every** acceptance test below it passes.
Do not start the next phase before that.

## Phase 0 – Foundation
Build: monorepo setup, TypeScript config, lint, test runner, PostgreSQL + Prisma,
shared package, environment config, CI that runs build, lint and tests.

Acceptance tests:
- [ ] `npm run build`, `npm run lint`, `npm run typecheck` and `npm test` all pass on a clean clone.
- [ ] API health endpoint returns 200 and confirms the database connection.
- [ ] A shared Zod schema is imported and used by both web and api.
- [ ] No secrets in the repository; `.env.example` exists.

## Phase 1 – Accounts and personal tracker
Build: sign up and login, user profile (DOB, category, degree, state) with consent,
exam list per user, status, dates, syllabus checklist with progress.

Acceptance tests:
- [ ] A user can register, log in and log out.
- [ ] User A cannot read or change User B's data (tested on every private endpoint).
- [ ] Invalid requests are rejected with clear errors.
- [ ] Sensitive profile fields never appear in logs.
- [ ] Every screen has loading, empty and error states and works at 360px width.
- [ ] Progress and dates persist after refresh and across devices.

## Phase 2 – Recruitment data (manual, verified)
Build: recruitment tables (organisation, exam, notification, dates, rules),
date statuses (expected, announced, confirmed, revised), source documents,
change history, admin entry and review screens, audit log.

Acceptance tests:
- [ ] Every date shows its status, source and verification info.
- [ ] Expected dates are visibly labeled as estimates in UI and API.
- [ ] Editing a verified record creates a new revision; the old one is kept.
- [ ] Source documents are stored and linked to the fields they support.
- [ ] Admin changes appear in the audit log with before and after values.
- [ ] Non-admins cannot access admin endpoints.

## Phase 3 – Eligibility checker
Build: versioned eligibility rules per notification, age calculation as on cutoff date,
category relaxations, "eligible / not eligible / cannot determine" results with reasons.

Acceptance tests:
- [ ] Age is calculated as on each notification's cutoff date.
- [ ] Edge cases pass: birthday on cutoff date, stacked relaxations, missing data.
- [ ] Missing rule data returns "cannot determine", never a guess.
- [ ] Each result explains which rule decided it.
- [ ] Rule changes create a new version without altering past results' history.

## Phase 4 – Extraction
Build: source fetcher (polite, cached), document storage, AI extraction to a strict
schema, review queue, human approval, evidence recording.

Acceptance tests:
- [ ] Every AI response is validated by a schema; invalid output is rejected and logged.
- [ ] Extracted data never becomes an official record without human approval.
- [ ] Each extracted field links to document, page and snippet as evidence.
- [ ] The fetcher respects robots.txt and rate limits.
- [ ] Model and prompt version are stored with each extraction.
- [ ] A test set of real notifications is extracted with accuracy you have measured and recorded.

## Phase 5 – Recommendations
Build: recommended topics and daily tasks generated from exam date and remaining
syllabus topics, with streaks and overlap view for topics shared across exams.

Acceptance tests:
- [ ] The recommendations cover all remaining topics before the exam date.
- [ ] Completing a recommended topic updates the plan and marks it complete across
  linked exams in a single action.
- [ ] A passed exam date produces a clear message, not a broken plan.
- [ ] Shared topics are counted once across exams, with overlap view showing the
  topic once and all linked exams.

## Phase 6 – Alerts
Build: alert system for exam dates, revisions, and eligibility changes; push
notifications; home-screen widget updates.

Acceptance tests:
- [ ] Alerts fire when a notification revision status changes.
- [ ] Alerts fire when an exam date is added, revised, or cancelled.
- [ ] Alerts respect user opt‑out per exam.
- [ ] Alerts are delivered via push notification or in‑app message.
- [ ] The app handles no‑network and expired‑login states gracefully.

## Phase 7 – Study planner
Build: study plan UI with daily task list, streaks, overlap view; sharing the same
API as the web app; home-screen widget (next deadline, today's topics, progress).

Acceptance tests:
- [ ] The plan UI logs in and syncs with the same account as the web app.
- [ ] The daily task list updates when syllabus items are completed.
- [ ] The overlap view shows shared topics once with linked exams.
- [ ] Push notifications arrive for reminders.
- [ ] The app handles no-network and expired-login states gracefully.

## Later ideas (not scheduled)
Hindi language support, mock test log and trend charts, previous-year papers,
cutoff history, document checklist, PWA offline mode.
