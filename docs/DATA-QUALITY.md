# BeatIQ Data Quality Report

> Generated programmatically from the supplied Intersect CSV files on `2026-12-25T15:53:24.718Z`.

## 1. Source Files

| File | Present | Row Count | Notes |
| --- | --- | ---: | --- |
| `outlets.csv` | Yes | 820 | — |
| `billing-monthly.csv` | Yes | 2,142 | — |
| `visit-log.csv` | Yes | 5,904 | — |
| `bdms.csv` | Yes | 12 | Authoritative BDM master (12 BDMs; normalized Tirupur → Tiruppur, Trichy → Tiruchirappalli). |

## 2. BDM Master (`bdms.csv`)

- Source: **Authoritative `bdms.csv`**
- Total BDMs: **12** (unique codes: **12**)
- Missing phone: **1**; invalid phone: **1**
- Missing joined date: **0**
- Normalized territory aliases: **Tirupur → Tiruppur, Trichy → Tiruchirappalli**
- Historical cross-territory visits flagged (raw rows preserved): **286** across **46** outlets
- Unmatched BDM codes in `visit-log.csv`: **0**

## 3. Outlets (`outlets.csv`)

- Total rows: **820** (unique codes: **820**)
- Missing outlet name: **9** (fallback to outlet code)
- Missing phone: **57**; invalid phone `"0"`: **32**
- Missing credit days: **108**
- Missing latitude/longitude pairs: **108**
- Blank status: **77**
- Names with leading/trailing whitespace: **8**
- Shared exact coordinates: **20 groups (40 outlets)** — duplicate/branch entries confirming GPS alone is insufficient.
- Raw town spellings: **40** variants normalized into **12** canonical Tamil Nadu territories.
- Onboarded date formats: `{"DD/MM/YYYY":423,"YYYY-MM-DD":215,"DD-Mon-YY":182}`

### Outlet Types

| Type | Count |
| --- | ---: |
| Premium Reseller | 111 |
| General Trade | 444 |
| Mobile Specialist | 222 |
| Multi-Yard | 43 |

### Normalized Territories

| Territory | Outlets |
| --- | ---: |
| Coimbatore | 85 |
| Karur | 81 |
| Vellore | 80 |
| Tiruchirappalli | 73 |
| Erode | 70 |
| Salem | 67 |
| Madurai | 67 |
| Tirunelveli | 66 |
| Dindigul | 64 |
| Chennai | 61 |
| Tiruppur | 55 |
| Thanjavur | 51 |

## 4. Monthly Billing (`billing-monthly.csv`)

- Total rows: **2142**
- Unique outlets with >=1 billing row: **492**
- Outlets with **no billing rows at all**: **328**
- Duplicate outlet-month keys: **0**
- Invalid outlet FK references: **0**
- Explicit zero rows (`Units=0, Value=0`): **41** (preserved separately from missing rows)
- Negative value/unit rows: **0**

### Monthly Active Billing Coverage

| Month | Active Outlets (>₹0) | Total Units | Total Value (INR) |
| --- | ---: | ---: | ---: |
| 2026-02 | 457 | 4,171 | ₹35,26,84,000 |
| 2026-03 | 413 | 3,794 | ₹33,49,98,000 |
| 2026-04 | 356 | 4,155 | ₹35,85,77,000 |
| 2026-05 | 314 | 3,605 | ₹30,98,56,000 |
| 2026-06 | 282 | 3,540 | ₹31,15,11,000 |
| 2026-07 | 279 | 3,696 | ₹33,27,43,000 |

## 5. Historical Visit Log (`visit-log.csv`)

> All historical imported visits are tagged `legacy_unverified` and stored separately from newly captured BeatIQ visits.

- Total rows: **5904** (unique IDs: **5904**)
- Invalid outlet FK references: **0**
- Unique outlets visited: **819** (unvisited outlets: **1**)
- Missing outlet name: **231**
- Missing check-in time: **14**
- Missing duration: **811**
- Missing purpose: **534**
- Missing remarks: **2262** (38.3%)
- `shop closed` remarks: **474**; `owner not available`: **436**
- Date formats: `{"DD/MM/YYYY":4155,"YYYY-MM-DD":1749}` (ambiguous DD/MM <= 12: **1508**, verified DD/MM by max values day=31, month=7)
- Off-hours check-ins (<06:00 or >=22:00): **31**
- Exact on-the-hour check-ins (`:00`): **440**
- Duplicate BDM + Date + Check-in timestamps: **15**
- Outlets visited by >1 BDM (territory overlap): **46**

## 6. Recommended Real Demo Outlets

| Scenario | Outlet | Town | Type | Why Chosen |
| --- | --- | --- | --- | --- |
| High-Value Declining Outlet | `OA0215` Sri Krishna Electronics | Madurai (raw: Mdu) | Mobile Specialist | Billed ₹31.96L in Jun 2026, dropped 74.5% to ₹8.16L in Jul 2026. Has valid GPS & 10 legacy visits. |
| Stopped Billing Outlet | `OA0096` New Star Traders | Tirunelveli | Mobile Specialist | Marked ACTIVE in master CSV yet has no billing records after Mar 2026 (May–Jul missing). |
| Missing Master Coordinates | `OA0043` Jeyam Electronics | Vellore | General Trade | Marked Dormant yet billed ₹25.16L in Jul 2026! Missing GPS demonstrates graceful fallback & location proposal. |
| Shared Wall / Duplicate Coords | `OA0007` Modern Communications | Tirunelveli | Mobile Specialist | Shares exact GPS (8.739713, 77.734022) with OA0806 — illustrates why GPS-only verification is insufficient. |

## 7. Documented Limitations & Assumptions

- All 12 BDMs loaded authoritatively from bdms.csv (1 missing phone, 1 invalid phone; territory aliases normalized: Tirupur → Tiruppur, Trichy → Tiruchirappalli). 286 historical visit(s) across 46 outlet(s) involve a BDM outside the outlet's master territory and are flagged without altering raw history.
- 41 explicit zero-billing rows are preserved separately from 328 outlets with no billing rows (unknown/inactive).
- 1,508 visit dates in DD/MM/YYYY format have distinct day and month both <= 12; DD/MM/YYYY is confirmed by dataset max values (day <= 31, month <= 7).
- Legacy visits with off-hours timestamps (31 rows) or short duration are flagged as anomalies for review, NOT accused as fraud.
- Master outlet Status frequently contradicts actual billing (e.g. OA0043 Dormant billing ₹25.16L; OA0096 ACTIVE with no billing since Mar 2026).
- No outstanding payment balances are inferred from Credit Days.
