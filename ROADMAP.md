# Cherry — Product & Engineering Roadmap

## Phase 1: Core Foundation, Profile, Opportunity Tracker & Eligibility Engine
**Goal:** Establish a clean, type-safe monorepo (`web` + `api`), PostgreSQL/Prisma schema, secure auth, DPDP-compliant candidate profile, editable opportunity tracker with date provenance, and a data-driven versioned eligibility engine.

### Phase 1 Acceptance Criteria
- [ ] Monorepo workspace (`apps/web`, `apps/api`) with working `npm run build`, `npm test`, and `npm run lint`.
- [ ] Auth via Express + JWT in HTTP-only cookies (`httpOnly`, `sameSite`, `secure` in prod) + Zod validation + zero PII in logs.
- [ ] Candidate Profile with DPDP Act 2023 consent tracking, DOB (IST date-only), B.Tech CSE details (percentage, completion status, `courseDurationYears` vs `standardDurationYears`, backlogs), category, PwBD, domicile, and experience.
- [ ] Opportunity Tracker with full CRUD, search/filter/sort, and **RecruitmentDate** provenance (`expected | announced | confirmed | revised`, `source`, `fetched_at`, `verified_by`). `expected` dates visually badged as estimates.
- [ ] Versioned `EligibilityRuleVersion` data model + pure evaluator calculating age on cutoff date, stacked relaxations, extended degree duration flag, and transparent per-rule explanations.
- [ ] Unit tests (`npm test`) passing for eligibility edge cases: cutoff-day birthdays, stacked relaxations, extended degree duration, and unconfirmed criteria.
- [ ] Idempotent seed script for **IBPS SO IT Officer**, **SSC CGL**, **MPESB Technical Recruitment**, and **Full Stack Developer** without inventing confirmed dates or eligibility cutoffs.
- [ ] Responsive Dashboard with dark/light mode, sidebar navigation, summary counts, upcoming deadlines/exams, and recent updates.

---

## Phase 2: Preparation OS (Syllabus, Study Planner, Applications & Analytics)
**Goal:** Turn tracked opportunities into daily execution and measurable exam readiness.

### Phase 2 Acceptance Criteria
- [ ] **Syllabus Manager:** Exam-wise syllabus, subject/topic completion, strong/weak tagging, revision intervals, questions solved, and study resources.
- [ ] **Study Planner:** Daily/weekly tasks, calendar view, study hours logging, revision reminders, and exam-priority sorting.
- [ ] **Application Manager:** Application status pipeline, deadline reminders, private document checklist (signed URLs), fee payment status, and reference numbers.
- [ ] **Performance Analytics:** Mock test logs, accuracy %, time spent, section-wise breakdown, and Recharts progress visualizations.

---

## Phase 3: Notification Monitoring & Assisted Extraction
**Goal:** Periodically check official recruitment portals while respecting `robots.txt`, rate limits, and human-in-the-loop verification.

### Phase 3 Acceptance Criteria
- [ ] `NotificationSource` registry with `robots.txt` check, rate-limited & cached fetcher, and HTML/PDF content hash diffing.
- [ ] Staged extraction queue keeping `fetched` / `expected` dates separate from `confirmed` dates until verified (`verified_by`).
- [ ] Change history log showing `announced` -> `revised` transitions without overwriting historical records.
