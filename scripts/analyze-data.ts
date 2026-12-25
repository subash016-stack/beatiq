import fs from "fs";
import path from "path";
import { buildDatasetFromRawCsv } from "../src/modules/ingestion/pipeline";

function toMarkdown(q: ReturnType<typeof buildDatasetFromRawCsv>["dataQuality"]): string {
  const lines: string[] = [
    "# BeatIQ Data Quality Report",
    "",
    `> Generated programmatically from the supplied Intersect CSV files on \`${q.generatedAt}\`.`,
    "",
    "## 1. Source Files",
    "",
    "| File | Present | Row Count | Notes |",
    "| --- | --- | ---: | --- |",
    ...q.sourceFiles.map(
      (f) => `| \`${f.name}\` | ${f.present ? "Yes" : "No"} | ${f.rowCount.toLocaleString("en-IN")} | ${f.note ?? "—"} |`
    ),
    "",
    "## 2. BDM Master (`bdms.csv`)",
    "",
    ...(q.bdms
      ? [
          `- Source: **${q.bdms.source === "csv" ? "Authoritative `bdms.csv`" : "Derived from `visit-log.csv`"}**`,
          `- Total BDMs: **${q.bdms.total}** (unique codes: **${q.bdms.uniqueCodes}**)`,
          `- Missing phone: **${q.bdms.missingPhone}**; invalid phone: **${q.bdms.invalidPhone}**`,
          `- Missing joined date: **${q.bdms.missingJoinedDate}**`,
          `- Normalized territory aliases: **${q.bdms.normalizedAliases.length > 0 ? q.bdms.normalizedAliases.join(", ") : "None"}**`,
          `- Historical cross-territory visits flagged (raw rows preserved): **${q.bdms.crossTerritoryVisitsCount}** across **${q.bdms.outletsWithCrossTerritoryVisits}** outlets`,
          `- Unmatched BDM codes in \`visit-log.csv\`: **${q.bdms.unmatchedVisitBdmCodes.length > 0 ? q.bdms.unmatchedVisitBdmCodes.join(", ") : "0"}**`,
        ]
      : ["- BDM master summary unavailable."]),
    "",
    "## 3. Outlets (`outlets.csv`)",
    "",
    `- Total rows: **${q.outlets.total}** (unique codes: **${q.outlets.uniqueCodes}**)`,
    `- Missing outlet name: **${q.outlets.missingName}** (fallback to outlet code)`,
    `- Missing phone: **${q.outlets.missingPhone}**; invalid phone \`"0"\`: **${q.outlets.invalidPhoneZero}**`,
    `- Missing credit days: **${q.outlets.missingCreditDays}**`,
    `- Missing latitude/longitude pairs: **${q.outlets.missingCoordinates}**`,
    `- Blank status: **${q.outlets.blankStatus}**`,
    `- Names with leading/trailing whitespace: **${q.outlets.leadingTrailingSpaceNames}**`,
    `- Shared exact coordinates: **${q.outlets.sharedCoordinateGroups} groups (${q.outlets.sharedCoordinateOutlets} outlets)** — duplicate/branch entries confirming GPS alone is insufficient.`,
    `- Raw town spellings: **${q.outlets.rawTownVariantCount}** variants normalized into **${Object.keys(q.outlets.byTerritoryNormalized).length}** canonical Tamil Nadu territories.`,
    `- Onboarded date formats: \`${JSON.stringify(q.outlets.onboardedDateFormats)}\``,
    "",
    "### Outlet Types",
    "",
    "| Type | Count |",
    "| --- | ---: |",
    ...Object.entries(q.outlets.byType).map(([k, v]) => `| ${k} | ${v} |`),
    "",
    "### Normalized Territories",
    "",
    "| Territory | Outlets |",
    "| --- | ---: |",
    ...Object.entries(q.outlets.byTerritoryNormalized)
      .sort((a, b) => b[1] - a[1])
      .map(([k, v]) => `| ${k} | ${v} |`),
    "",
    "## 4. Monthly Billing (`billing-monthly.csv`)",
    "",
    `- Total rows: **${q.billing.totalRows}**`,
    `- Unique outlets with >=1 billing row: **${q.billing.uniqueOutletsWithBilling}**`,
    `- Outlets with **no billing rows at all**: **${q.billing.outletsWithNoBilling}**`,
    `- Duplicate outlet-month keys: **${q.billing.duplicateOutletMonth}**`,
    `- Invalid outlet FK references: **${q.billing.invalidOutletReferences}**`,
    `- Explicit zero rows (\`Units=0, Value=0\`): **${q.billing.zeroRows}** (preserved separately from missing rows)`,
    `- Negative value/unit rows: **${q.billing.negativeRows}**`,
    "",
    "### Monthly Active Billing Coverage",
    "",
    "| Month | Active Outlets (>₹0) | Total Units | Total Value (INR) |",
    "| --- | ---: | ---: | ---: |",
    ...q.billing.months.map(
      (m) =>
        `| ${m} | ${q.billing.monthlyActiveCounts[m] ?? 0} | ${(q.billing.monthlyUnits[m] ?? 0).toLocaleString("en-IN")} | ₹${(q.billing.monthlyTotalValue[m] ?? 0).toLocaleString("en-IN")} |`
    ),
    "",
    "## 5. Historical Visit Log (`visit-log.csv`)",
    "",
    "> All historical imported visits are tagged `legacy_unverified` and stored separately from newly captured BeatIQ visits.",
    "",
    `- Total rows: **${q.visits.totalRows}** (unique IDs: **${q.visits.uniqueVisitIds}**)`,
    `- Invalid outlet FK references: **${q.visits.invalidOutletReferences}**`,
    `- Unique outlets visited: **${q.visits.uniqueOutletsVisited}** (unvisited outlets: **${q.visits.unvisitedOutlets}**)`,
    `- Missing outlet name: **${q.visits.missingOutletName}**`,
    `- Missing check-in time: **${q.visits.missingCheckIn}**`,
    `- Missing duration: **${q.visits.missingDuration}**`,
    `- Missing purpose: **${q.visits.missingPurpose}**`,
    `- Missing remarks: **${q.visits.missingRemarks}** (${((q.visits.missingRemarks / q.visits.totalRows) * 100).toFixed(1)}%)`,
    `- \`shop closed\` remarks: **${q.visits.shopClosedRemarks}**; \`owner not available\`: **${q.visits.ownerUnavailableRemarks}**`,
    `- Date formats: \`${JSON.stringify(q.visits.dateFormats)}\` (ambiguous DD/MM <= 12: **${q.visits.ambiguousDatesAssumingDmy}**, verified DD/MM by max values day=31, month=7)`,
    `- Off-hours check-ins (<06:00 or >=22:00): **${q.visits.anomalousCheckInHoursCount}**`,
    `- Exact on-the-hour check-ins (\`:00\`): **${q.visits.onTheHourCheckIns}**`,
    `- Duplicate BDM + Date + Check-in timestamps: **${q.visits.duplicateBdmDateTimeCount}**`,
    `- Outlets visited by >1 BDM (territory overlap): **${q.visits.outletsVisitedByMultipleBdms}**`,
    "",
    "## 6. Recommended Real Demo Outlets",
    "",
    "| Scenario | Outlet | Town | Type | Why Chosen |",
    "| --- | --- | --- | --- | --- |",
    ...q.demoCandidates.map(
      (d) => `| ${d.label} | \`${d.outletCode}\` ${d.outletName} | ${d.town} | ${d.type} | ${d.reason} |`
    ),
    "",
    "## 7. Documented Limitations & Assumptions",
    "",
    ...q.limitations.map((l) => `- ${l}`),
    "",
  ];
  return lines.join("\n");
}

const dataset = buildDatasetFromRawCsv();
const jsonOut = path.join(process.cwd(), "data", "data-quality-report.json");
const mdOut = path.join(process.cwd(), "docs", "DATA-QUALITY.md");

fs.mkdirSync(path.dirname(jsonOut), { recursive: true });
fs.mkdirSync(path.dirname(mdOut), { recursive: true });

fs.writeFileSync(jsonOut, JSON.stringify(dataset.dataQuality, null, 2), "utf8");
fs.writeFileSync(mdOut, toMarkdown(dataset.dataQuality), "utf8");

console.log(`Wrote ${jsonOut} and ${mdOut}`);
console.log(`Outlets: ${dataset.outlets.length}, Billing: ${dataset.billing.length}, Legacy visits: ${dataset.legacyVisits.length}, BDMs: ${dataset.bdms.length}`);
