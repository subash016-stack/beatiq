# Architecture Decision Records (ADRs)

## ADR-001: Modular Monolith over Microservices
- **Decision**: Implement a single Next.js App Router application with explicit domain modules under `src/modules/`.
- **Why**: Eight-hour MVP budget, small initial scale (820 outlets, 12 BDMs), zero distributed-tracing/network overhead, and clean upgrade path by extracting modules if ever warranted.

## ADR-002: Relational PostgreSQL Schema + Local JSON Runtime Mode
- **Decision**: Maintain full normalized PostgreSQL migrations, constraints, RLS policies, and private storage bucket config in `supabase/migrations/0001_initial_schema.sql` plus `supabase/seed.sql`. Simultaneously provide a zero-credential file-backed repository (`local-repository.ts`) reading the real imported CSV dataset (`data/processed/dataset.json`).
- **Why**: Evaluators can clone and run the complete working application immediately without paid external accounts, while production deployment targets hosted Supabase PostgreSQL + Auth + Storage.

## ADR-003: Object Storage for Evidence Photos (No Binary Blobs in Postgres)
- **Decision**: Store storefront evidence photos outside relational tables (`visit-evidence/{bdmCode}/{visitId}/storefront.jpg` in private Supabase Storage for production; compressed data URLs only in local eval runtime).
- **Why**: Keeps database backups fast, prevents Postgres bloat, and supports short-lived signed URLs.

## ADR-004: Deterministic Heuristic Scoring instead of LLM-Based Scoring
- **Decision**: Calculate outlet priority with transparent configurable weights (`0.30 / 0.25 / 0.20 / 0.15 / 0.10`) and explicit weight redistribution when factors are unavailable.
- **Why**: Zero paid AI API cost, reproducible results, full factor-level explainability for BDMs and managers, and deterministic unit testing.

## ADR-005: Separate Legacy Historical Visits from New Evidence Visits
- **Decision**: Import `visit-log.csv` into `legacy_visits` tagged `legacy_unverified`, separate from newly captured `visits`.
- **Why**: Historical logs have 38.3% missing remarks, 31 off-hours check-ins, and zero photo/GPS evidence. Mixing them would pollute evidence metrics and manager trust.

## ADR-006: Offline-First Draft Persistence with Client UUID Idempotency
- **Decision**: Persist visit drafts in IndexedDB (Dexie.js) partitioned by `userId` *before* attempting network submission, using a client-generated UUID as the idempotency key.
- **Why**: Field BDMs work in low-connectivity areas. Retries never create duplicate visits, and shared devices stay isolated across logins.

## ADR-007: Deliberately Deferred Features (P2)
- **Tamil-English OCR matching (Tesseract.js)**: Deferred — decorative Tamil/English mixed signage, poor lighting, and transliteration differences make OCR unreliable within an 8-hour MVP; OCR failure must never block visits.
- **Continuous background GPS tracking**: Excluded for privacy and battery reasons; location is captured only on explicit visit check-in.
- **Automated fraud accusation / ML fraud score**: Excluded — duplicate hashes and off-hours logs are signals for human review, not proof of fraud.
- **Complex route optimization / OTP / Voice AI / ERP sync**: Deferred to preserve reliability of the core BDM workflow.
