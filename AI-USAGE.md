# AI Usage & Verification Log

Honest log of AI assistance used during BeatIQ development, including genuine mistakes encountered and how they were caught and fixed.

## AI Tools Used
- **Antigravity (AI Coding Assistant)**: Data profiling scripts, modular monolith scaffolding, TypeScript domain engines, SQL migration drafting, React/Next.js UI components, unit/integration tests, and documentation.

## Human & Automated Verification Steps
- Programmatically inspected the actual uploaded CSV files (`outlets.csv`, `billing-monthly.csv`, `visit-log.csv`) instead of trusting planning assumptions; confirmed `bdms.csv` was missing.
- Ran `npm run data:analyze` and `npm run data:import` against the verbatim supplied files.
- Verified with `npm run typecheck`, `npm run lint` (`--max-warnings 0`), `npm test` (Vitest unit + real-dataset integration tests), and `npm run build`.

## Genuine Mistakes Made by AI & How They Were Fixed

### 1. Wrong Relative Import Paths in `src/modules/ingestion/pipeline.ts`
- **Mistake**: Generated `import ... from "../src/modules/ingestion/normalizers"` and `"../src/types/domain"` inside `src/modules/ingestion/pipeline.ts` (as if the file lived in `scripts/`).
- **How caught**: Running `npm run data:analyze` immediately threw `Error: Cannot find module '../src/modules/ingestion/normalizers'`.
- **Fix**: Corrected imports to `"./normalizers"` and `"../../types/domain"`; confirmed both `data:analyze` and `data:import` exited with code `0` (820 outlets, 2,142 billing rows, 5,904 legacy visits).

### 2. Positional Arguments & Wrong Field Name Calling `assessGpsProximity` in Visit Capture UI
- **Mistake**: In `src/app/(bdm)/bdm/outlets/[code]/visit/page.tsx`, called `assessGpsProximity(lat, lng, ...)` positionally and read `.summary` instead of passing the object parameter and reading `.explanation`.
- **How caught**: Reading `src/lib/geo.ts` while writing unit tests revealed the signature mismatch before shipping.
- **Fix**: Updated the call site to pass `{ outletLat, outletLng, capturedLat, capturedLng, accuracyMeters, radiusMeters }` and read `liveProximity.explanation`.

### 3. Mismatched Return Property Names in `tests/unit/normalizers.test.ts`
- **Mistake**: Wrote assertions against guessed field names (`.normalized`, `.type`, `.days`, `.missing`, array return from `parseCsv`) instead of the actual return types of `src/modules/ingestion/normalizers.ts`.
- **How caught**: `npm run typecheck` failed with TS2339/TS2551 and `vitest` failed 4/4 tests in `normalizers.test.ts` (while the other 6 test files passed 14/14).
- **Fix**: Aligned test assertions with actual contract (`.name`, `.isoDate`, `.phone`, `.creditType`, `.creditDays`, `{ latitude, longitude, valid }`, `parsed.rows`).

### 4. Inline PowerShell `node -e` Quoting Failure & Sandboxed `npm install`
- **Mistake**: Attempted an inline `node -e` CSV profiler inside Windows PowerShell 5.1 (quote stripping broke regex `\n`) and ran `npm install` inside the no-network sandbox where it stalled.
- **How caught**: Immediate `SyntaxError` on `node -e` and no output after 60s from `npm install`.
- **Fix**: Moved the profiler into a standalone script file (`scratch/profile.js`) and reran `npm install` outside the network-restricted sandbox.

### 5. `Secure` Session Cookie Broke Local `next start` Over HTTP
- **Mistake**: Set `secure: process.env.NODE_ENV === "production"` on `beatiq_session` in `src/app/api/auth/login/route.ts`, which caused HTTP clients testing `next start` on `http://127.0.0.1:3123` to drop the cookie and receive `401 Unauthorized` right after login.
- **How caught**: End-to-end live API smoke test against the built server.
- **Fix**: Derived `secure` from the actual request protocol (`x-forwarded-proto === "https"` or `req.nextUrl.protocol === "https:"`), keeping cookies `Secure` on HTTPS deployments while working seamlessly on local HTTP `next start`.

### 6. TanStack Query Cache Key Shape Collisions Crashed `/bdm/visits` & `/bdm/follow-ups`
- **Mistake**: Both `src/app/(bdm)/bdm/page.tsx` and the detail pages (`bdm/visits/page.tsx` and `bdm/follow-ups/page.tsx`) shared `queryKey: ["visits"]` and `queryKey: ["follow-ups"]`, but `bdm/page.tsx` cached `{ items: [...] }` while the detail pages returned `json.data.items` directly. Navigating from Today → Visits crashed with `TypeError: submitted.map is not a function`, and Today → Follow-ups hit the same collision.
- **How caught**: Full 12-step headless Google Chrome Playwright E2E test (`tests/e2e/beatiq-workflow.spec.ts`) caught both crashes immediately during real navigation.
- **Fix**: Standardized both `["visits"]` and `["follow-ups"]` to cache `{ items: [...] }` with `Array.isArray` guards. Also fixed `eslint.config.mjs` to ignore `.next/`/`next-env.d.ts`/`test-results/`, fixed mobile 390px badge overlap (`bdm/page.tsx`), Tamil bottom-nav label truncation (`layout.tsx`), Recharts animation delay, and added `src/app/icon.svg` to eliminate the `/favicon.ico` 404.
