# Cherry API

Base path: `/api/v1`
Default local base URL: `http://localhost:5000/api/v1`
Authentication: none in Phase 1 yet; accounts endpoints are added in a later
slice.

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

## Phase 1 shared contracts

The Phase 1 request/response contracts are defined in `@cherry/shared` and have
no HTTP endpoints wired yet:

- Consent: `ConsentEventSchema`, `ConsentCreateSchema`, `ConsentStateSchema`,
  `MeResponseSchema`, `WithdrawConsentResponseSchema`. The API contract keeps the
  `Consent*` naming and `/api/v1/me/consents` paths; the backing database table
  is `dpdp_consents` (see [`docs/models.md`](models.md)).
- Profile: `CandidateProfileSchema`, `CandidateProfileCreateSchema`,
  `CandidateProfilePatchSchema`, `ProfileResponseSchema`.
- Tracker: tracked exam, date and syllabus item create/update/response schemas,
  plus `ListExamsQuerySchema` with UUIDv7 `id` cursors.
- Account: `DeleteAccountSchema` and `DataExportSchema`.

## Future endpoints

Accounts, profile/consent, tracked exams, recruitment data and eligibility
endpoints are added in later phases and will be documented here as they are
implemented.
