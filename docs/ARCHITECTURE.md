# BeatIQ System Architecture

## 1. High-Level System Context

```mermaid
flowchart LR
  BDM["BDM Mobile PWA (Android/iOS/Web)"] -->|HTTPS| Next["Next.js App Router (Modular Monolith)"]
  MGR["Manager Web Dashboard"] -->|HTTPS| Next
  Next --> Auth["Session / RBAC / Territory Guard"]
  Auth --> Modules["Domain Modules"]
  Modules --> Repo["Repository Layer"]
  Repo --> Local["Local JSON Store (Dev/Eval Mode)"]
  Repo -.-> Supa["Supabase PostgreSQL + RLS + Private Storage (Hosted Prod Path)"]
  BDM -.-> IDB["IndexedDB (Dexie.js Offline Drafts)"]
```

## 2. Modular Monolith Boundaries

All business logic is isolated in pure TypeScript modules under `src/modules/`, independent of React and HTTP handlers:

- **`ingestion/`**: RFC-style CSV parser, explicit date/territory/phone/credit/coordinate normalizers, and idempotent batch pipeline.
- **`billing/`**: Computes MoM trends and strictly differentiates `BILLED`, `CONFIRMED_ZERO`, and `MISSING_RECORD`.
- **`prioritization/`**: Deterministic heuristic scoring engine (`0.30` Decline + `0.25` Inactivity + `0.20` Visit Overdue + `0.15` Value + `0.10` Follow-up) with weight redistribution.
- **`checklists/`**: Context-aware EN/TA conversation checklist generator, hard-capped at `<= 5` items.
- **`visits/`**: Separate business state machine, client sync state machine, and bounded exponential backoff retry policy.
- **`verification/`**: Multi-signal evidence evaluator (uncertainty-aware Haversine GPS, camera vs file-upload source, SHA-256 exact duplicate check, timestamp drift, checklist/outcome completeness).

## 3. Visit Submission & Idempotency Sequence

```mermaid
sequenceDiagram
  participant BDM as BDM Mobile PWA
  participant IDB as IndexedDB (Dexie)
  participant API as POST /api/v1/visits/:id/finalize
  participant Store as Repository / DB

  BDM->>BDM: Generate client UUID idempotency key
  BDM->>BDM: Capture GPS + compress photo + SHA-256 hash
  BDM->>IDB: Save complete draft locally (PENDING_SYNC)
  alt Device Online
    BDM->>API: Submit draft with visit UUID
    API->>API: Verify auth cookie, role, territory & <=5 checklist limit
    API->>Store: Check UUID & payload fingerprint
    alt Already finalized with same payload
      Store-->>API: Return existing visit (idempotentReplay: true)
      API-->>BDM: 200 OK
    else Already finalized with different payload
      Store-->>API: Conflict error
      API-->>BDM: 409 Conflict
    else New visit UUID
      Store->>Store: Evaluate evidence signals & SHA-256 duplicates
      Store->>Store: Persist visit + follow-up + audit event
      API-->>BDM: 201 Created
      BDM->>IDB: Mark SYNCED & drop heavy local photo blob
    end
  else Device Offline / Retryable Error
    BDM->>IDB: Queue FAILED_RETRYABLE with exponential backoff + jitter
  end
```

## 4. Database ER Diagram (`supabase/migrations/0001_initial_schema.sql`)

```mermaid
erDiagram
  territories ||--o{ territory_aliases : has
  territories ||--o{ bdms : covers
  territories ||--o{ outlets : contains
  bdms ||--o{ profiles : maps_to
  outlets ||--o{ outlet_assignments : assigned
  outlets ||--o{ monthly_billing : billed
  outlets ||--o{ legacy_visits : historical
  outlets ||--o{ visits : receives
  visits ||--o{ visit_evidence : supported_by
  visits ||--o{ visit_responses : records
  visits ||--o{ follow_ups : creates
  outlets ||--o{ outlet_priority_snapshots : scored
  import_batches ||--o{ monthly_billing : imports
  import_batches ||--o{ legacy_visits : imports
```

## 5. Authentication & Authorization Model

- **BDM Role**: Scoped strictly to their assigned territory (`canAccessOutlet` server check + Supabase RLS policies). Cannot access other territories, resolve exceptions, or modify master billing/coordinates.
- **Manager Role**: Cross-territory visibility across permitted territories, exception review decisions, master coordinate approval (`LOCATION_APPROVED`), and live data quality diagnostics.
- **Session Security**: HMAC-SHA256 signed `HttpOnly`, `SameSite=Lax` cookie (`beatiq_session`) with 12-hour TTL; demo passwords verified via `scrypt` + `timingSafeEqual`.

## 6. Offline Synchronization & Shared-Device Safety

- Offline drafts are stored in Dexie.js (`beatiq_offline_v1`) indexed and **partitioned by `userId`**.
- Logging out with unsynced drafts shows an explicit warning while keeping drafts invisible to subsequent users on the same device.
- Permanent HTTP 4xx validation/conflict errors transition to `FAILED_PERMANENT` instead of looping infinitely.
- Transient network/5xx errors use bounded exponential backoff with jitter (`computeRetryDelayMs`, max 6 attempts).

## 7. Scalability Strategy (1,000 BDMs / 100,000 Outlets / 10,000 Visits/Day Path)

- Stateless route handlers behind CDN/HTTPS.
- PostgreSQL indexes on territory, billing month, visit status, BDM, and open follow-ups (already declared in migration SQL).
- Client-side JPEG compression keeps evidence payloads compact before private object storage upload.
- Move to managed Supabase PgBouncer connection pooling, materialized billing aggregates, and background priority snapshot refresh only when measured traffic justifies it.
