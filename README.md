# BeatIQ — Intelligent Retail Field Sales & Visit Intelligence Platform

> **Right Outlet. Right Conversation. Reliable Evidence.**

Built for the **Intersect** internship hiring assignment (PSG). BeatIQ turns real Intersect retail distribution data across Tamil Nadu into a BDM-first mobile field workflow:

`PLAN → PREPARE → CHECK IN → ENGAGE → CAPTURE → SUBMIT → FOLLOW UP → REVIEW`

---

## Business Problem & Key Data Findings

From programmatic analysis of the supplied CSVs (`docs/DATA-QUALITY.md`):
- **820 registered outlets** (`outlets.csv`) across **40 raw town spellings** normalized into **12 Tamil Nadu territories**.
- **Active billing outlets declined 39%** from **457 (Feb 2026)** to **279 (Jul 2026)** (`billing-monthly.csv`, 2,142 rows; 328 outlets have no billing rows at all).
- **41 explicit zero-billing rows (`0, 0`)** are distinguished strictly from **missing CSV records**.
- **20 shared-GPS coordinate groups (40 outlets)** (e.g., `OA0007` & `OA0806`), confirming GPS alone cannot distinguish adjacent retail shops.
- **108 outlets are missing master GPS coordinates** (e.g., `OA0043`).
- **Master status contradicts billing** (e.g., `OA0043` marked `Dormant` yet billed ₹25.16L in Jul 2026; `OA0096` marked `ACTIVE` with no billing after Mar 2026).
- **5,904 historical visit logs** (`visit-log.csv`): 38.3% missing remarks, 31 off-hours check-ins, 474 `shop closed`, 436 `owner not available`, tagged strictly as **`legacy_unverified`**.
- **Authoritative BDM master (`bdms.csv`)**: All **12 BDMs (`BDM001`–`BDM012`)** loaded directly from `bdms.csv` (1 missing phone `BDM005`, 1 invalid phone `"0"` `BDM004`; territory aliases normalized: `Tirupur → Tiruppur`, `Trichy → Tiruchirappalli`; **286 historical cross-territory visits** across **46 outlets** flagged without altering raw `visit-log.csv` history).

---

## Implemented Features

### P0 — Complete End-to-End Workflow
- Programmatic CSV profiling & idempotent ingestion (`npm run data:analyze`, `npm run data:import`).
- Normalized PostgreSQL schema, constraints, RLS policies, private `visit-evidence` bucket, and atomic idempotent RPCs (`supabase/migrations/0001_initial_schema.sql`, `0002_production_hardening.sql`, `0003_bdm_master_fields.sql`, `supabase/seed.sql`).
- Typed repository layer (`BeatIqRepository` → `LocalRepository` / `SupabaseRepository` / `RepositoryFactory`) selected strictly via `BEATIQ_DATA_MODE=local|supabase` with fail-fast env validation and zero silent fallback to local storage.
- Server-side image magic-byte validation (JPEG/PNG/WebP), authoritative SHA-256 hashing, stable private bucket paths (`{bdmCode}/{visitId}/storefront.{ext}`), no overwrite policy, and short-lived signed URLs (`300s`).
- Dual-mode auth: Supabase Auth + DB `profiles` mapping in `supabase` mode (public signups without a `profiles` row get zero access); HMAC-signed `HttpOnly` cookie + `scrypt` verification in `local` mode (refuses insecure default secrets in production).
- Deterministic explainable Priority Engine (`0.30` Decline, `0.25` Inactivity, `0.20` Visit Overdue, `0.15` Value, `0.10` Follow-up) with weight redistribution.
- Pre-Visit Intelligence Card unifying outlets, monthly billing chart (`BILLED` vs `CONFIRMED_ZERO` vs `MISSING_RECORD`), legacy visits, follow-ups, and shared-wall warnings.
- Context-aware conversation checklists hard-capped at **≤5 items** on both client and server.
- Multi-signal visit capture: uncertainty-aware Haversine GPS, camera stream with explicit file-upload fallback, client-side JPEG compression, SHA-256 hashing, missing-GPS coordinate proposal, and structured business outcomes.
- Idempotent visit submission (`POST /api/v1/visits/:id/finalize`) using client UUID keys with conflict detection (`409`).
- Manager Overview, Territories, Cross-Territory Outlets, Visit Evidence Review Queue (with `LOCATION_APPROVED`), Follow-ups, and live Data Quality diagnostics.

### P1 — Field Reliability & Localization
- Offline-first IndexedDB draft persistence (Dexie.js) partitioned by `userId` with bounded exponential backoff + jitter and manual retry.
- Exact duplicate photograph detection via SHA-256 hashes (flagged for review — never auto-accused as fraud).
- Follow-up commitment lifecycle (`OPEN → COMPLETED/CANCELLED`) auto-created from visits.
- Bilingual **English / தமிழ் (Tamil)** essential BDM UI and checklist prompts.
- Weekly Beat Planner with add/remove, **up/down reorder controls**, and **optional priority override reasons**.
- Service worker app-shell caching (`public/sw.js`), PWA manifest (`public/manifest.json`), and **192×192 / 512×512 PNG icons** (`public/icons/`).

### P2 — Deliberately Deferred
- Tamil-English OCR (`Tesseract.js`) — decorative signage and lighting make it unreliable inside an 8-hour MVP.
- Transliteration / visual storefront similarity / voice-to-report AI.
- Complex vehicle-routing optimization, owner OTP confirmation, ML fraud scoring, microservices, continuous GPS tracking, ERP sync.

---

## Technology Stack

- **App & API**: Next.js 15 (App Router), React 19, TypeScript (strict), Tailwind CSS v4, Recharts, Zod, Lucide React
- **Offline & Client State**: TanStack Query, Dexie.js (IndexedDB), Service Worker + Web App Manifest
- **Database & Prod Path**: PostgreSQL / Supabase migrations + RLS + Private Storage (`supabase/`), plus zero-credential local runtime repository backed by imported real CSV data
- **Testing & CI**: Vitest (unit + integration), ESLint (`--max-warnings 0`), GitHub Actions (`.github/workflows/ci.yml`)

---

## Local Setup

```bash
# 1. Install dependencies
npm install

# 2. Configure environment (optional for local eval mode; defaults provided)
cp .env.example .env.local

# 3. Analyze supplied CSVs & generate docs/DATA-QUALITY.md + dataset.json + seed.sql
npm run data:analyze
npm run data:import

# 4. Run development server
npm run dev
```

Open `http://localhost:3000`.

### Evaluation Demo Accounts
Default password for all demo evaluation accounts: **`BeatIQ@2026`**

| Role | Email | Territory / Demo Spotlight |
| --- | --- | --- |
| Regional Manager | `manager@beatiq.demo` | All 12 territories, reviews & data quality |
| BDM (`BDM002`) | `prakash.mdu@beatiq.demo` | Madurai — `OA0215` (-74.5% MoM decline) |
| BDM (`BDM010`) | `praveen.nellai@beatiq.demo` | Tirunelveli — `OA0096` (stopped billing), `OA0007` (shared GPS) |
| BDM (`BDM005`) | `dhanush.vellore@beatiq.demo` | Vellore — `OA0043` (Dormant status vs billing, missing GPS) |
| BDM (`BDM001`) | `sundar.chennai@beatiq.demo` | Chennai territory |

---

## Verification Scripts

```bash
npm run typecheck   # TypeScript strict check
npm run lint        # ESLint (--max-warnings 0)
npm test            # Vitest unit & real-dataset integration tests
npm run build       # Production Next.js build
npm run data:analyze
npm run data:import
```

---

## Known Limitations & Honest Notes

1. **Local vs Hosted Supabase Mode**: `LocalRepository` supports immediate zero-credential evaluation. `SupabaseRepository` (`BEATIQ_DATA_MODE=supabase`), migrations `0001`–`0003`, atomic Postgres RPCs, and `scripts/create-demo-users.ts --provision` are **implemented and typechecked**, but **hosted Supabase integration tests have not yet been executed** because no Supabase project credentials are configured here.
2. **Browser Evidence Limits**: Browser GPS and uploaded photos cannot mathematically prove physical presence or prevent all client-level spoofing. Signals are intentionally labeled as heuristic indicators for human review.
3. **All Four Original CSVs Ingested**: `outlets.csv` (820), `billing-monthly.csv` (2,142), `visit-log.csv` (5,904), and `bdms.csv` (12) are all ingested verbatim from `data/raw/`. Historical cross-territory visits (286 rows) are flagged rather than altered.
4. **Public Repository Notice**: Review Intersect policy before publishing raw supplied CSV files (`data/raw/`) in a public repository.
5. **Live HTTPS Deployment**: Requires Vercel + Supabase account credentials to publish a public HTTPS URL.

---

## Documentation Index
- [Architecture & Mermaid Diagrams](docs/ARCHITECTURE.md)
- [Verified Data Quality Report](docs/DATA-QUALITY.md)
- [REST API Reference](docs/API.md)
- [Architecture Decisions](docs/DECISIONS.md)
- [5-Minute Demo Script](docs/DEMO-SCRIPT.md)
- [AI Usage Log](AI-USAGE.md)
