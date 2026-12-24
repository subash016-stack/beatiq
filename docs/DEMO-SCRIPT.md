# BeatIQ — 5-Minute Demonstration Script

> Note: Clearly disclose during the demo that check-ins performed remotely from a laptop are simulated demonstration actions, not genuine physical presence at the Tamil Nadu outlets.

## 0:00–0:40 — The Problem & BDM-First Thesis
- Intersect distributes Apple iPhones across Tamil Nadu (~820 registered outlets in supplied CSV; active billing outlets dropped **457 → 279** from Feb to Jul 2026).
- Manual visit logs aren't trusted (38.3% missing remarks, 20 shared-GPS outlet pairs, status-vs-billing contradictions).
- BeatIQ builds for the **BDM first**: *Right Outlet. Right Conversation. Reliable Evidence.* Management visibility falls out naturally.

## 0:40–1:30 — Real Supplied Data & Pre-Visit Intelligence (`OA0215`)
- Show `data/raw/outlets.csv` row `OA0215` (Sri Krishna Electronics, raw town `Mdu`, normalized to **Madurai**).
- Sign in as **Prakash M (BDM002)** → open **OA0215 Intelligence Card**.
- Show how BeatIQ unifies billing (`₹31.96L Jun → ₹8.16L Jul`, **-74.5% MoM decline**), 10 historical `legacy_unverified` visits, and factor-by-factor priority score explanation.
- Mention **OA0043** (Vellore, marked `Dormant` yet billed `₹25.16L` in Jul 2026, missing master GPS) and **OA0096** (Tirunelveli, marked `ACTIVE`, no billing after Mar 2026).

## 1:30–2:15 — Explainable Prioritization & Bilingual Checklist
- Return to **Today** screen: show top-ranked Madurai outlets, weekly beat plan toggle, and billing freshness (`Jul 2026`).
- Toggle **தமிழ் (Tamil)** in the header and show the focused **≤5-item conversation checklist** adapting automatically to outlet category + declining trend.

## 2:15–3:30 — Complete BDM Visit Capture (`OA0215`)
- Tap **Start Visit**:
  1. **Capture Location** (uncertainty-aware Haversine distance + accuracy). Note how `OA0007` in Tirunelveli shares exact GPS with `OA0806` — proving why GPS alone is insufficient.
  2. **Capture Storefront Photo** (live camera or explicit upload fallback, client-side JPEG compression, SHA-256 hash).
  3. Complete the **5-item checklist** (`YES`/`NO`/`NA`).
  4. Record structured outcome (e.g., *Pricing concern*, *6 units commitment*, *follow-up date*, Tamil/English note).
  5. **Submit Visit** → confirm verification status badge.

## 3:30–4:15 — Offline Reliability, Idempotency & Exceptions
- Disconnect network in DevTools → submit another visit draft → show **"Saved offline — pending sync"** banner & draft listed under **Visits** (stored in Dexie IndexedDB, partitioned by `userId`).
- Reconnect → show automatic sync / **Retry Sync** button.
- Explain client UUID idempotency (identical replay returns `200`, conflicting payload returns `409`) and **exact SHA-256 duplicate photo flagging** for review (without auto-accusing fraud).

## 4:15–4:45 — Manager Review & Data Quality
- Sign in as **Regional Manager** (`manager@beatiq.demo`).
- Show **Overview** (active outlets **457 → 279**, legacy vs new visits separation).
- Open **Visit Review** queue → inspect photo, GPS signals, duplicate hash flag → click **Approve Visit** (or **Approve Master Location** for missing-GPS outlet `OA0043`).
- Show **Data Quality** tab displaying verified metrics from the uploaded CSVs.

## 4:45–5:00 — Deliberate Exclusion
- Explain why **Tamil-English OCR matching** (`Tesseract.js`) was deliberately deferred (P2): decorative Tamil/English signage, lighting, and transliteration differences hurt reliability within an 8-hour MVP, and OCR failure must never block field BDMs.
