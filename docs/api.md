# Cherry API

Base path: `/api/v1`
Default local base URL: `http://localhost:5000/api/v1`
Authentication: Supabase Bearer JWT for private endpoints; recruitment read
endpoints and published eligibility rules are public.

## Conventions

- All request and response bodies are JSON.
- Error responses use the shared `ApiErrorSchema` from `@cherry/shared`:

  ```json
  {
    "error": {
      "code": "NOT_FOUND",
      "message": "Route not found",
      "details": { "field": ["Optional field-level messages"] }
    }
  }
  ```

  Error codes: `BAD_REQUEST`, `UNAUTHORIZED`, `FORBIDDEN`, `CONSENT_REQUIRED`,
  `NOT_FOUND`, `CONFLICT`, `RATE_LIMITED`, `INTERNAL_ERROR`,
  `SERVICE_UNAVAILABLE`.
  `details` is optional.
- CORS allows the configured `CLIENT_URL` origin with credentials.
- The request logger records method, path without query string, status code
  and duration. Request bodies, headers and query strings are never logged.

## `GET /api/v1/health`

Checks that the API is running and can execute `SELECT 1` against PostgreSQL.

### Response

Both success and failure bodies conform to `HealthResponseSchema` from
`@cherry/shared`.

| Status | `status`   | `database`     | Meaning                              |
| ------ | ---------- | -------------- | ------------------------------------ |
| `200`  | `ok`       | `connected`    | API and database are reachable       |
| `503`  | `degraded` | `disconnected` | API is running, database check failed |

### Example: connected

```http
HTTP/1.1 200 OK
Content-Type: application/json

{
  "status": "ok",
  "database": "connected",
  "checkedAt": "2026-12-19T05:57:30.058Z"
}
```

### Example: database unreachable

```http
HTTP/1.1 503 Service Unavailable
Content-Type: application/json

{
  "status": "degraded",
  "database": "disconnected",
  "checkedAt": "2026-12-19T05:57:30.058Z"
}
```

The endpoint never returns database error messages, connection strings or
credentials.

## Phase 1 Endpoints

All `/api/v1/me/*` endpoints require a valid Supabase Bearer JWT and a permanent account. Profile, tracker, export, and account-deletion endpoints also require `email_verified: true`.

- `GET /api/v1/me` — Get current user record and DPDP consent state (`MeResponseSchema`).
- `POST /api/v1/me/consents` — Grant DPDP consent (`ConsentCreateSchema` -> `MeResponseSchema`). Rate-limited.
- `POST /api/v1/me/consents/withdraw` — Withdraw DPDP consent and erase sensitive profile fields (`WithdrawConsentResponseSchema`). Rate-limited.
- `GET /api/v1/me/profile` — Get candidate profile (`ProfileResponseSchema`).
- `PUT /api/v1/me/profile` & `PATCH /api/v1/me/profile` — Create or update candidate profile (`403 CONSENT_REQUIRED` if DPDP consent is not active).
- `GET /api/v1/me/exams` — List tracked exams with cursor pagination and optional `status` filter (`TrackedExamListResponseSchema`).
- `POST /api/v1/me/exams` — Create a tracked exam (`CreateTrackedExamSchema` -> `201 TrackedExamResponseSchema`).
- `GET /api/v1/me/exams/:examId` — Get tracked exam detail, dates, and syllabus items (`TrackedExamResponseSchema`).
- `PATCH /api/v1/me/exams/:examId` — Update tracked exam (`UpdateTrackedExamSchema` -> `TrackedExamResponseSchema`).
- `DELETE /api/v1/me/exams/:examId` — Delete tracked exam (`204`).
- `POST /api/v1/me/exams/:examId/dates` — Add key date (`CreateTrackedExamDateSchema` -> `201 TrackedExamDateResponseSchema`).
- `PATCH /api/v1/me/exams/:examId/dates/:dateId` — Update key date (`UpdateTrackedExamDateSchema` -> `TrackedExamDateResponseSchema`).
- `DELETE /api/v1/me/exams/:examId/dates/:dateId` — Delete key date (`204`).
- `POST /api/v1/me/exams/:examId/syllabus` — Add syllabus topic (`CreateSyllabusItemSchema` -> `201 SyllabusMutationResponseSchema`).
- `PATCH /api/v1/me/exams/:examId/syllabus/:itemId` — Update or toggle syllabus topic (`UpdateSyllabusItemSchema` -> `SyllabusMutationResponseSchema`).
- `DELETE /api/v1/me/exams/:examId/syllabus/:itemId` — Delete syllabus topic (`{ progress }`).
- `GET /api/v1/me/export` — Export all personal data (`DataExportSchema`). Rate-limited.
- `DELETE /api/v1/me` — Permanently delete account and cascade personal data (`DeleteAccountSchema` -> `204`). Rate-limited.

## Phase 2 Endpoints (Recruitment Data)

Shared contracts live in `packages/shared/src/recruitment.ts` and are validated
by both `apps/api` and `apps/web`.

### Public read endpoints

All list endpoints accept `limit` (1–100, default 20) and optional opaque UUID
`cursor`, and return `{ items, nextCursor }` validated by
`OrganisationListResponseSchema`, `ExamListResponseSchema`, or
`NotificationListResponseSchema`.

- `GET /api/v1/recruitment/organisations` — paginated organisations.
- `GET /api/v1/recruitment/exams` — paginated exams, each with its `organisation`.
- `GET /api/v1/recruitment/notifications` — paginated notification summaries:
  `currentRevisionNumber`, `isVerified`, `verifiedBy`, `verifiedAt`, and
  `nextDate` (the next relevant date for the current revision).
- `GET /api/v1/recruitment/notifications/:notificationId` — `NotificationDetailSchema`
  wrapped as `{ notification }`: summary fields plus `revisions`,
  `sourceDocuments`, and `dates`. Unknown IDs return `404`.

Every date object (`RecruitmentDateSchema`) includes `status`, `source`,
`sourceDocumentId`, `fetchedAt`, `verifiedBy`, `verifiedAt`, `dateValue`
(`YYYY-MM-DD`), and the derived fields:

- `isEstimate` — `true` exactly when `status === "expected"`.
- `displayLabel` — human-readable label that marks expected dates as
  `Expected (Estimate)`.

Example expected date:

```json
{
  "id": "0193d1a0-0000-7000-8000-000000000001",
  "notificationId": "0193d1a0-0000-7000-8000-000000000002",
  "revisionNumber": 1,
  "label": "Last date to apply",
  "dateType": "application_end",
  "dateValue": "2026-03-31",
  "status": "expected",
  "isEstimate": true,
  "displayLabel": "Expected (Estimate)",
  "source": null,
  "sourceDocumentId": null,
  "fetchedAt": "2026-12-20T10:00:00.000Z",
  "verifiedBy": null,
  "verifiedAt": null,
  "createdAt": "2026-12-20T10:00:00.000Z",
  "updatedAt": "2026-12-20T10:00:00.000Z"
}
```

### Admin-only endpoints

Require `app_metadata.role === "admin"`, confirmed email, and a permanent
account. Non-admins receive `403`. Every mutation writes an `audit_logs` row
with `beforeJson`/`afterJson` inside the same database transaction as the
change.

- `POST /api/v1/admin/organisations` — create organisation (`CreateOrganisationSchema`).
- `POST /api/v1/admin/exams` — create exam (`CreateExamSchema`).
- `POST /api/v1/admin/notifications` — create notification and revision 1
  (`CreateNotificationSchema`).
- `POST /api/v1/admin/notifications/:notificationId/revisions` — create a new
  revision (`ReviseNotificationSchema`), preserving all prior revisions.
- `POST /api/v1/admin/notifications/:notificationId/verify` — verify the
  current revision, recording `verifiedBy`/`verifiedAt`.
- `POST /api/v1/admin/notifications/:notificationId/documents` — attach a source
  document (`CreateSourceDocumentSchema`).
- `POST /api/v1/admin/notifications/:notificationId/dates` — add a date to the
  current revision (`CreateRecruitmentDateSchema`). Non-expected dates require a
  source URL/note or linked source document; confirmed/revised dates require a
  date value.
- `POST /api/v1/admin/notifications/:notificationId/dates/:dateId/verify` —
  verify a date, recording `verifiedBy`/`verifiedAt`.
- `GET /api/v1/admin/audit-logs` — paginated audit log entries
  (`AuditLogListResponseSchema`), newest first.

## Phase 3 Endpoints (Eligibility Checker)

Shared contracts live in `packages/shared/src/eligibility.ts`. Eligibility rules
are versioned data per notification and are never hard-coded. Each published
rule version is immutable (database trigger `eligibility_rule_versions_immutable`)
and stores a nullable `cutoffDate`, `minAgeYears`, `maxAgeYears`,
`ageRelaxations`, and `education`, so incomplete rule data yields
`cannot_determine` instead of a guess.

Age is calculated deterministically in completed years as on the notification's
`cutoffDate` using calendar date-only values (IST `YYYY-MM-DD`); a birthday on
the cutoff date counts as completed. Category and PwBD age relaxations are
applied cumulatively from rule data when the profile provides the required
fields. Missing profile or rule criteria — including ex-servicemen relaxation
when ex-servicemen status is unavailable — produce `cannot_determine`.

### Eligibility checking

The checking endpoints require a valid Supabase Bearer JWT, confirmed email, a
permanent account, and active DPDP consent (`403 CONSENT_REQUIRED` otherwise).
They process sensitive profile fields server-side; those values are never logged
or included in error payloads.

- `POST /api/v1/notifications/:notificationId/check-eligibility` — check the
  caller's eligibility against the latest published rule version
  (`-> EligibilityCheckResponseSchema`). The result includes `status`
  (`eligible | not_eligible | cannot_determine`), `ruleVersionId`,
  `ruleVersionNumber`, `cutoffDate`, `decidingRule`, and rule-by-rule `reasons`
  (`criterion`, `status`, `message`). When a rule version and profile exist, the
  evaluation snapshot is persisted in `eligibility_evaluations` bound to that
  rule version, so publishing a newer version never alters historical results.
  Notifications without a published rule version return `cannot_determine` with
  `decidingRule: "rule_version"`; unknown notification IDs return `404`.
- `POST /api/v1/notifications/check-eligibility` — batch check
  (`BatchEligibilityCheckRequestSchema`: `{ notificationIds }` up to 50 unique
  IDs -> `EligibilityBatchCheckResponseSchema`: `{ results }`). Each result uses
  the same snapshot logic as the single check; unknown notification IDs return
  `404`.
- `GET /api/v1/notifications/:notificationId/eligibility-rules` — list published
  rule versions newest-first (`EligibilityRuleVersionListResponseSchema`).
  Unknown notification IDs return `404`.

### Admin eligibility rule endpoints

Require `app_metadata.role === "admin"`, confirmed email, and a permanent
account. Creating a rule version writes an `audit_logs` row
(`entity_type: "eligibility_rule_version"`) in the same transaction.

- `POST /api/v1/admin/notifications/:notificationId/eligibility-rules` — publish
  a new immutable rule version (`CreateEligibilityRuleVersionSchema` ->
  `201 EligibilityRuleVersionResponseSchema`). The repository assigns the next
  sequential `versionNumber` for the notification. `minAgeYears` must be less
  than or equal to `maxAgeYears` when both are set, and duplicate category
  relaxations are rejected.

## Phase 4 Endpoints (Reminders and Calendar)

Shared contracts live in `packages/shared/src/reminders.ts`
(`ReminderSchema`, `ReminderSubscriptionSchema`,
`ReminderSubscriptionResponseSchema`, `ReminderSubscriptionStateResponseSchema`,
`ReminderSubscriptionListResponseSchema`, `UpdateReminderSubscriptionSchema`).
All date-only fields (`deadlineDate`, `scheduledFor`) are `YYYY-MM-DD` values in
IST (`Asia/Kolkata`); timestamps are ISO-8601 UTC. Reminder schedules are
derived from the notification's current revision `application_end` date for
the subscribed exam: 7, 3, and 1 day before the deadline, skipping schedule
dates that are already in the past (IST). Each reminder snapshots
`dateStatus`; `expected` dates are always labeled `Expected (Estimate)`.

Delivery is exactly once per `(user, notification, deadlineDate, intervalDays)`
using the `reminders` uniqueness key and `reminder_deliveries` unique
`(reminderId, channel)` row. Sent and failed reminders are never resent. The
API process runs an in-process scheduler when `REMINDER_SCHEDULER_ENABLED` is
`true` and both `REMINDER_EMAIL_API_KEY` and `REMINDER_EMAIL_FROM` are set; it
claims due reminders (`status = 'pending'`, `scheduledFor <= today`) and sends
through the Resend HTTP API. Provider failures are recorded with a sanitized
error message (never containing the recipient email or credentials) and are
not automatically retried. Logs do not include recipient emails, profile
fields, or message bodies.

### Public calendar endpoint

- `GET /api/v1/recruitment/notifications/:notificationId/calendar.ics` —
  public, unauthenticated RFC 5545 `.ics` download
  (`Content-Type: text/calendar; charset=utf-8`,
  `Content-Disposition: attachment`). Includes all dates with values from the
  notification's current revision as all-day `VALUE=DATE` events with
  deterministic `UID`s, CRLF line endings and 75-octet line folding. Expected
  dates are labeled `Expected (Estimate)` in the summary/description. Returns
  a valid empty calendar when no dates exist and `404` for an unknown or
  malformed notification ID.

### Authenticated reminder endpoints

All `/api/v1/reminders/*` endpoints require a valid Supabase Bearer JWT, a
permanent account, and `email_verified: true`. Responses are validated with the
shared reminder schemas.

- `GET /api/v1/reminders/subscriptions` — list the caller's reminder
  subscriptions with their reminders (`ReminderSubscriptionListResponseSchema`).
- `GET /api/v1/reminders/subscriptions/:examId` — get the caller's subscription
  state for an exam (`ReminderSubscriptionStateResponseSchema`; `subscription`
  is `null` when never configured). Unknown exam IDs return `404`.
- `PUT /api/v1/reminders/subscriptions/:examId` — create or update a
  per-exam subscription (`UpdateReminderSubscriptionSchema`: `{ enabled,
  recipientEmail }`; email is trimmed/lowercased and validated) and immediately
  reconcile reminders for that exam (`ReminderSubscriptionResponseSchema`).
  Disabling cancels pending reminders; re-enabling schedules future reminders.
  Unknown exam IDs return `404`.
- `GET /api/v1/reminders/calendar.ics` — RFC 5545 `.ics` download of future
  deduplicated application deadlines across the caller's enabled
  subscriptions (`Content-Type: text/calendar; charset=utf-8`,
  `Cache-Control: private, no-store`). Expected deadlines are labeled as
  estimates. Returns a valid empty calendar when no future deadlines exist.

Admin mutations that change notification revisions or recruitment dates
(`POST /api/v1/admin/notifications/:notificationId/revisions`,
`POST .../dates`, and `POST .../dates/:dateId/verify`) trigger reconciliation
for all subscriptions to the notification's exam: stale pending reminders for
superseded revisions/dates are cancelled and new reminders are created for the
current revision's application-end date. Re-enabling a subscription also
revives future cancelled reminders for current dates without resending already
sent or failed ones.

## Future endpoints

Study planner and extraction endpoints will be added and documented here as
each later phase is implemented.
