# BeatIQ REST API Reference (`/api`)

All protected endpoints return JSON envelopes:

- Success: `{ "ok": true, "data": ..., "requestId": "..." }`
- Error: `{ "ok": false, "error": { "code": "...", "message": "...", "details": ... }, "requestId": "..." }`

## Health & Authentication

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | Application health check and loaded dataset counts. |
| `POST` | `/api/auth/login` | Public | Authenticate demo account; sets HMAC-signed `HttpOnly` cookie. |
| `POST` | `/api/auth/logout` | Cookie | Clears session cookie. |
| `GET` | `/api/auth/me` | Cookie | Returns current authenticated session profile. |

## BDM & Shared Intelligence Endpoints

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/recommendations?limit=12` | BDM / Manager | Top priority outlets in authorized territory scope with explanations. |
| `GET` | `/api/v1/outlets` | BDM / Manager | Search/filter/paginate outlets (`search`, `territoryId`, `outletType`, `priorityTier`, `trend`, `sortBy`, `page`, `pageSize`). |
| `GET` | `/api/v1/outlets/:id/intelligence` | BDM / Manager | Unified outlet profile: billing history (`BILLED`/`CONFIRMED_ZERO`/`MISSING_RECORD`), priority factor breakdown, ≤5-item EN/TA checklist, legacy unverified visits, new app visits, follow-ups, shared-wall outlets. |
| `GET` | `/api/v1/beat-plans?weekStartDate=YYYY-MM-DD` | BDM | Fetch weekly beat plan for the authenticated BDM. |
| `POST` | `/api/v1/beat-plans` | BDM | Save weekly beat plan (validates territory authorization for every outlet code). |
| `GET` | `/api/v1/visits` | BDM / Manager | List BeatIQ submitted visits (`outletCode`, `status`). |
| `GET` | `/api/v1/visits/:id` | BDM / Manager | Fetch single visit by UUID (territory/owner guarded). |
| `POST` | `/api/v1/visits/:id/finalize` | BDM | Idempotent visit submission using client UUID. Enforces `<= 5` checklist items, territory authorization, payload fingerprint conflict check (`409`), SHA-256 duplicate photo detection, multi-signal evidence scoring, and automatic follow-up creation. |
| `GET` | `/api/v1/follow-ups` | BDM / Manager | List follow-up commitments in authorized scope. |
| `PATCH` | `/api/v1/follow-ups/:id` | BDM / Manager | Update follow-up status (`OPEN`, `IN_PROGRESS`, `COMPLETED`, `CANCELLED`) and outcome note. |

## Manager Endpoints

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/manager/overview` | Manager | Cross-territory KPIs, monthly billing trend series, 12-territory breakdown, and live `dataQuality` summary. |
| `GET` | `/api/v1/manager/exceptions` | Manager | Submitted BeatIQ visits sorted by review priority (`NEEDS_REVIEW` first). |
| `POST` | `/api/v1/manager/exceptions/:id/review` | Manager | Record review decision (`APPROVED`, `NEEDS_FOLLOW_UP`, `LOCATION_APPROVED`, `DISMISSED`). `LOCATION_APPROVED` updates master outlet coordinates with audit log. |
