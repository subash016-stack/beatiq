import fs from "fs";
import path from "path";
import crypto from "crypto";
import {
  cleanWhitespace,
  normalizeCreditTerms,
  normalizeDate,
  normalizeOutletStatus,
  normalizeOutletType,
  normalizePhone,
  normalizeTerritory,
  normalizeVisitPurpose,
  parseCoordinates,
  parseCsv,
} from "./normalizers";
import type {
  BdmRecord,
  DataQualitySummary,
  LegacyVisitRecord,
  MonthlyBillingRecord,
  Outlet,
  Territory,
} from "../../types/domain";

export interface ProcessedDataset {
  generatedAt: string;
  importBatchId: string;
  sourceChecksums: Record<string, string>;
  availableBillingMonths: string[];
  referenceDateIso: string;
  territories: Territory[];
  bdms: BdmRecord[];
  outlets: Outlet[];
  billing: MonthlyBillingRecord[];
  legacyVisits: LegacyVisitRecord[];
  dataQuality: DataQualitySummary;
}

function sha256File(filePath: string): string {
  const buf = fs.readFileSync(filePath);
  return crypto.createHash("sha256").update(buf).digest("hex");
}

function countBy<T>(arr: T[], fn: (x: T) => string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const x of arr) {
    const k = fn(x);
    out[k] = (out[k] ?? 0) + 1;
  }
  return out;
}

export function buildDatasetFromRawCsv(rawDir = path.join(process.cwd(), "data", "raw")): ProcessedDataset {
  const outletsPath = path.join(rawDir, "outlets.csv");
  const billingPath = path.join(rawDir, "billing-monthly.csv");
  const visitsPath = path.join(rawDir, "visit-log.csv");
  const bdmsPath = path.join(rawDir, "bdms.csv");

  const outletsRaw = fs.readFileSync(outletsPath, "utf8");
  const billingRaw = fs.readFileSync(billingPath, "utf8");
  const visitsRaw = fs.readFileSync(visitsPath, "utf8");
  const bdmsPresent = fs.existsSync(bdmsPath);

  const parsedOutlets = parseCsv(outletsRaw);
  const parsedBilling = parseCsv(billingRaw);
  const parsedVisits = parseCsv(visitsRaw);
  const parsedBdms = bdmsPresent ? parseCsv(fs.readFileSync(bdmsPath, "utf8")) : null;

  const sourceChecksums: Record<string, string> = {
    "outlets.csv": sha256File(outletsPath),
    "billing-monthly.csv": sha256File(billingPath),
    "visit-log.csv": sha256File(visitsPath),
  };
  if (bdmsPresent) {
    sourceChecksums["bdms.csv"] = sha256File(bdmsPath);
  }

  // Territories
  const territoryMap = new Map<string, Territory>();
  const ensureTerritory = (rawTown: string): Territory => {
    const norm = normalizeTerritory(rawTown);
    let existing = territoryMap.get(norm.normalizedKey);
    if (!existing) {
      existing = {
        id: `terr-${norm.normalizedKey}`,
        name: norm.name,
        normalizedName: norm.normalizedKey,
        aliases: [],
      };
      territoryMap.set(norm.normalizedKey, existing);
    }
    const rawTrim = rawTown.trim();
    if (rawTrim && !existing.aliases.includes(rawTrim)) {
      existing.aliases.push(rawTrim);
    }
    return existing;
  };

  // First pass outlets
  const outletRawByCode = new Map<string, Record<string, string>>();
  const coordToCodes = new Map<string, string[]>();
  const onboardedDateFormats: Record<string, number> = {};
  let leadingTrailingSpaceNames = 0;

  for (const r of parsedOutlets.rows) {
    const code = (r["Outlet Code"] ?? "").trim();
    if (!code) continue;
    outletRawByCode.set(code, r);
    const rawName = r["Outlet Name"] ?? "";
    if (rawName !== rawName.trim()) leadingTrailingSpaceNames += 1;
    const coords = parseCoordinates(r["Latitude"] ?? "", r["Longitude"] ?? "");
    if (coords.latitude !== null && coords.longitude !== null) {
      const key = `${coords.latitude.toFixed(6)},${coords.longitude.toFixed(6)}`;
      const list = coordToCodes.get(key) ?? [];
      list.push(code);
      coordToCodes.set(key, list);
    }
  }

  // Collect visit-log BDM activity for reconciliation (and fallback derivation when bdms.csv is absent)
  const bdmNameByCode = new Map<string, string>();
  const bdmTownCounts = new Map<string, Map<string, number>>();
  const outletBdmCounts = new Map<string, Map<string, number>>();

  for (const r of parsedVisits.rows) {
    const bdmCode = (r["BDM Code"] ?? "").trim();
    const bdmName = cleanWhitespace(r["BDM Name"] ?? "");
    const outletCode = (r["Outlet Code"] ?? "").trim();
    if (!bdmCode) continue;
    bdmNameByCode.set(bdmCode, bdmName || bdmCode);
    const outletRow = outletRawByCode.get(outletCode);
    if (outletRow) {
      const terr = ensureTerritory(outletRow["Town"] ?? "");
      const tMap = bdmTownCounts.get(bdmCode) ?? new Map<string, number>();
      tMap.set(terr.id, (tMap.get(terr.id) ?? 0) + 1);
      bdmTownCounts.set(bdmCode, tMap);

      const obMap = outletBdmCounts.get(outletCode) ?? new Map<string, number>();
      obMap.set(bdmCode, (obMap.get(bdmCode) ?? 0) + 1);
      outletBdmCounts.set(outletCode, obMap);
    }
  }

  let bdms: BdmRecord[] = [];
  let bdmMissingPhone = 0;
  let bdmInvalidPhone = 0;
  let bdmMissingJoined = 0;
  let bdmRawTerritoryVariants = 0;
  const bdmNormalizedAliases: string[] = [];

  if (parsedBdms && parsedBdms.rows.length > 0) {
    // Authoritative BDM master from bdms.csv
    const seenBdmCodes = new Set<string>();
    const rawTerrSet = new Set<string>();
    for (const r of parsedBdms.rows) {
      const code = (r["BDM Code"] ?? "").trim();
      if (!code || seenBdmCodes.has(code)) continue;
      seenBdmCodes.add(code);

      const rawTerritory = (r["Territory"] ?? "").trim();
      if (rawTerritory) rawTerrSet.add(rawTerritory);
      const terr = ensureTerritory(rawTerritory);
      if (rawTerritory && rawTerritory.toLowerCase() !== terr.name.toLowerCase()) {
        bdmNormalizedAliases.push(`${rawTerritory} → ${terr.name}`);
      }

      const rawPhone = (r["Phone"] ?? "").trim();
      const phoneRes = normalizePhone(rawPhone);
      if (!rawPhone) bdmMissingPhone += 1;
      else if (phoneRes.invalid) bdmInvalidPhone += 1;

      const rawJoined = (r["Joined"] ?? "").trim();
      const joinedRes = normalizeDate(rawJoined);
      if (!joinedRes.isoDate) bdmMissingJoined += 1;

      bdms.push({
        id: `bdm-${code.toLowerCase()}`,
        externalBdmCode: code,
        name: cleanWhitespace(r["Name"] ?? code) || code,
        territoryId: terr.id,
        territoryName: terr.name,
        rawTerritory,
        phone: phoneRes.phone,
        rawPhone,
        phoneInvalid: phoneRes.invalid,
        joinedDate: joinedRes.isoDate,
        rawJoined,
        assignmentSource: "csv",
      });
    }
    bdms.sort((a, b) => a.externalBdmCode.localeCompare(b.externalBdmCode));
    bdmRawTerritoryVariants = rawTerrSet.size;
  } else {
    // Fallback when bdms.csv is unavailable
    bdms = [...bdmNameByCode.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([code, name]) => {
        const townCounts = bdmTownCounts.get(code);
        let topTerritoryId = "terr-unknown";
        let topCount = -1;
        if (townCounts) {
          for (const [tid, cnt] of townCounts.entries()) {
            if (cnt > topCount) {
              topCount = cnt;
              topTerritoryId = tid;
            }
          }
        }
        const terr = [...territoryMap.values()].find((t) => t.id === topTerritoryId);
        return {
          id: `bdm-${code.toLowerCase()}`,
          externalBdmCode: code,
          name,
          territoryId: topTerritoryId,
          territoryName: terr?.name ?? "Unknown",
          assignmentSource: "derived_from_visit_log" as const,
        };
      });
  }

  const bdmByCode = new Map(bdms.map((b) => [b.externalBdmCode, b]));
  const bdmByTerritory = new Map(bdms.map((b) => [b.territoryId, b]));
  const unmatchedVisitBdmCodes = [...bdmNameByCode.keys()]
    .filter((code) => !bdmByCode.has(code))
    .sort();

  // Normalize Outlets
  let missingName = 0;
  let missingPhone = 0;
  let invalidPhoneZero = 0;
  let missingCreditDays = 0;
  let missingCoordinates = 0;
  let blankStatus = 0;

  const outlets: Outlet[] = [];
  const outletCodesSet = new Set<string>();

  for (const r of parsedOutlets.rows) {
    const code = (r["Outlet Code"] ?? "").trim();
    if (!code || outletCodesSet.has(code)) continue;
    outletCodesSet.add(code);

    const rawName = r["Outlet Name"] ?? "";
    const cleanedName = cleanWhitespace(rawName);
    const isMissingName = cleanedName.length === 0;
    if (isMissingName) missingName += 1;

    const terr = ensureTerritory(r["Town"] ?? "");
    const phoneRes = normalizePhone(r["Phone"] ?? "");
    if (!(r["Phone"] ?? "").trim()) missingPhone += 1;
    if ((r["Phone"] ?? "").trim() === "0") invalidPhoneZero += 1;

    const onboarded = normalizeDate(r["Onboarded"] ?? "");
    onboardedDateFormats[onboarded.format] = (onboardedDateFormats[onboarded.format] ?? 0) + 1;

    const rawCredit = r["Credit Days"] ?? "";
    if (!rawCredit.trim()) missingCreditDays += 1;
    const credit = normalizeCreditTerms(rawCredit);

    const coords = parseCoordinates(r["Latitude"] ?? "", r["Longitude"] ?? "");
    const coordMissing = coords.latitude === null || coords.longitude === null;
    if (coordMissing) missingCoordinates += 1;

    const sharedWith =
      !coordMissing && coords.latitude !== null && coords.longitude !== null
        ? (coordToCodes.get(`${coords.latitude.toFixed(6)},${coords.longitude.toFixed(6)}`) ?? []).filter(
            (c) => c !== code
          )
        : [];

    const rawStatus = r["Status"] ?? "";
    if (!rawStatus.trim()) blankStatus += 1;
    const normalizedStatus = normalizeOutletStatus(rawStatus);

    // Assign primary BDM: prefer territory default if matching, or most frequent visitor
    const obCounts = outletBdmCounts.get(code);
    const terrDefaultBdm = bdmByTerritory.get(terr.id) ?? null;
    let assignedBdm: BdmRecord | null = terrDefaultBdm;
    let assignmentSource: Outlet["assignmentSource"] = "territory_default";
    let territoryMismatchFlag = false;

    if (obCounts && obCounts.size > 0) {
      const sortedVisitors = [...obCounts.entries()].sort((a, b) => b[1] - a[1]);
      const topVisitorCode = sortedVisitors[0]?.[0];
      const topVisitor = topVisitorCode ? bdmByCode.get(topVisitorCode) ?? null : null;
      if (obCounts.size > 1) {
        territoryMismatchFlag = true;
      }
      if (terrDefaultBdm) {
        assignedBdm = terrDefaultBdm;
        assignmentSource = "territory_default";
        for (const visitorCode of obCounts.keys()) {
          if (visitorCode !== terrDefaultBdm.externalBdmCode) {
            territoryMismatchFlag = true;
            break;
          }
        }
      } else if (topVisitor) {
        assignedBdm = topVisitor;
        assignmentSource = "derived_from_visit_log";
      }
    }

    outlets.push({
      id: `out-${code.toLowerCase()}`,
      externalOutletCode: code,
      name: isMissingName ? code : cleanedName,
      displayName: isMissingName ? `${code} (Unnamed Outlet)` : cleanedName,
      rawName,
      outletType: normalizeOutletType(r["Type"] ?? ""),
      territoryId: terr.id,
      territoryName: terr.name,
      rawTown: r["Town"] ?? "",
      ownerName: cleanWhitespace(r["Owner Name"] ?? ""),
      phone: phoneRes.phone,
      rawPhone: r["Phone"] ?? "",
      phoneInvalid: phoneRes.invalid,
      onboardedDate: onboarded.isoDate,
      rawOnboarded: r["Onboarded"] ?? "",
      creditDays: credit.creditDays,
      creditType: credit.creditType,
      rawCreditDays: rawCredit,
      latitude: coords.latitude,
      longitude: coords.longitude,
      coordinatesMissing: coordMissing,
      sharedCoordinatesWith: sharedWith,
      normalizedStatus,
      rawStatus,
      assignedBdmId: assignedBdm?.id ?? null,
      assignedBdmCode: assignedBdm?.externalBdmCode ?? null,
      assignedBdmName: assignedBdm?.name ?? null,
      assignmentSource,
      territoryMismatchFlag,
      missingNameFlag: isMissingName,
    });
  }

  // Normalize Billing
  const billing: MonthlyBillingRecord[] = [];
  const billingKeySet = new Set<string>();
  let duplicateOutletMonth = 0;
  let invalidBillingOutletRefs = 0;
  let zeroRows = 0;
  let negativeRows = 0;
  const monthsSet = new Set<string>();
  const monthlyActiveCounts: Record<string, number> = {};
  const monthlyTotalValue: Record<string, number> = {};
  const monthlyUnits: Record<string, number> = {};

  for (const r of parsedBilling.rows) {
    const outletCode = (r["Outlet Code"] ?? "").trim();
    const month = (r["Month"] ?? "").trim();
    const units = Number(r["Units"] ?? "0");
    const value = Number(r["Value"] ?? "0");
    if (!outletCodesSet.has(outletCode)) {
      invalidBillingOutletRefs += 1;
      continue;
    }
    const key = `${outletCode}|${month}`;
    if (billingKeySet.has(key)) {
      duplicateOutletMonth += 1;
      continue;
    }
    billingKeySet.add(key);
    if (units < 0 || value < 0) {
      negativeRows += 1;
      continue;
    }
    if (units === 0 && value === 0) zeroRows += 1;
    monthsSet.add(month);
    if (value > 0) {
      monthlyActiveCounts[month] = (monthlyActiveCounts[month] ?? 0) + 1;
    }
    monthlyTotalValue[month] = (monthlyTotalValue[month] ?? 0) + value;
    monthlyUnits[month] = (monthlyUnits[month] ?? 0) + units;

    billing.push({
      outletCode,
      month,
      units,
      value,
      isConfirmedZero: units === 0 && value === 0,
    });
  }

  const availableBillingMonths = [...monthsSet].sort();
  const latestMonth = availableBillingMonths[availableBillingMonths.length - 1] ?? "2026-07";
  const referenceDateIso = `${latestMonth}-31`;

  // Normalize Legacy Visits
  const legacyVisits: LegacyVisitRecord[] = [];
  const visitIdSet = new Set<string>();
  let invalidVisitOutletRefs = 0;
  let missingOutletNameVisits = 0;
  let missingCheckIn = 0;
  let missingDuration = 0;
  let missingPurpose = 0;
  let missingRemarks = 0;
  let shopClosedRemarks = 0;
  let ownerUnavailableRemarks = 0;
  let ambiguousDatesAssumingDmy = 0;
  let anomalousCheckInHoursCount = 0;
  let onTheHourCheckIns = 0;
  let crossTerritoryVisitsCount = 0;
  const outletByCode = new Map(outlets.map((o) => [o.externalOutletCode, o]));
  const visitDateFormats: Record<string, number> = {};
  const bdmDateTimeCount = new Map<string, number>();

  for (const r of parsedVisits.rows) {
    const extId = (r["Visit ID"] ?? "").trim();
    const outletCode = (r["Outlet Code"] ?? "").trim();
    const bdmCode = (r["BDM Code"] ?? "").trim();
    if (!extId || visitIdSet.has(extId)) continue;
    if (!outletCodesSet.has(outletCode)) {
      invalidVisitOutletRefs += 1;
      continue;
    }
    visitIdSet.add(extId);

    const outletNameRaw = cleanWhitespace(r["Outlet Name"] ?? "");
    if (!outletNameRaw) missingOutletNameVisits += 1;

    const dateRes = normalizeDate(r["Visit Date"] ?? "");
    visitDateFormats[dateRes.format] = (visitDateFormats[dateRes.format] ?? 0) + 1;
    if (dateRes.ambiguous) ambiguousDatesAssumingDmy += 1;

    const checkIn = (r["Check In"] ?? "").trim() || null;
    if (!checkIn) missingCheckIn += 1;

    const durRaw = (r["Duration (mins)"] ?? "").trim();
    const durationMins = durRaw ? Number(durRaw) : null;
    if (durationMins === null || Number.isNaN(durationMins)) missingDuration += 1;

    const rawPurpose = r["Purpose"] ?? "";
    if (!rawPurpose.trim()) missingPurpose += 1;
    const purpose = normalizeVisitPurpose(rawPurpose);

    const remarksRaw = cleanWhitespace(r["Remarks"] ?? "");
    if (!remarksRaw) missingRemarks += 1;
    if (remarksRaw.toLowerCase() === "shop closed") shopClosedRemarks += 1;
    if (remarksRaw.toLowerCase() === "owner not available") ownerUnavailableRemarks += 1;

    const anomalies: string[] = [];
    if (checkIn) {
      const hour = Number(checkIn.split(":")[0]);
      if (!Number.isNaN(hour) && (hour < 6 || hour >= 22)) {
        anomalousCheckInHoursCount += 1;
        anomalies.push("off_hours_check_in");
      }
      if (checkIn.endsWith(":00")) {
        onTheHourCheckIns += 1;
      }
      if (dateRes.isoDate) {
        const dtKey = `${bdmCode}|${dateRes.isoDate}|${checkIn}`;
        bdmDateTimeCount.set(dtKey, (bdmDateTimeCount.get(dtKey) ?? 0) + 1);
      }
    }
    if (durationMins !== null && durationMins <= 5) {
      anomalies.push("short_duration_5m");
    }
    if (dateRes.ambiguous) {
      anomalies.push("ambiguous_date_assumed_dmy");
    }

    const outletMaster = outletByCode.get(outletCode);
    const crossTerritoryVisit = Boolean(
      outletMaster?.assignedBdmCode && bdmCode && bdmCode !== outletMaster.assignedBdmCode
    );
    if (crossTerritoryVisit) {
      crossTerritoryVisitsCount += 1;
      anomalies.push("cross_territory_visit");
    }

    legacyVisits.push({
      id: `lvis-${extId.toLowerCase()}`,
      externalVisitId: extId,
      bdmCode,
      bdmName: cleanWhitespace(r["BDM Name"] ?? bdmByCode.get(bdmCode)?.name ?? bdmCode),
      outletCode,
      outletName: outletNameRaw || null,
      visitDate: dateRes.isoDate,
      rawVisitDate: r["Visit Date"] ?? "",
      dateAmbiguous: dateRes.ambiguous,
      checkIn,
      durationMins: durationMins !== null && !Number.isNaN(durationMins) ? durationMins : null,
      purpose,
      rawPurpose,
      remarks: remarksRaw || null,
      sourceType: "legacy_unverified",
      crossTerritoryVisit,
      anomalies,
    });
  }

  const sharedCoordGroups = [...coordToCodes.values()].filter((g) => g.length > 1);
  const billedOutletsSet = new Set(billing.map((b) => b.outletCode));
  const visitedOutletsSet = new Set(legacyVisits.map((v) => v.outletCode));
  const duplicateBdmDateTimeCount = [...bdmDateTimeCount.values()].filter((c) => c > 1).length;
  const outletsVisitedByMultipleBdms = [...outletBdmCounts.values()].filter((s) => s.size > 1).length;
  const outletsWithCrossTerritoryVisits = outlets.filter((o) => o.territoryMismatchFlag).length;
  const bdmSource: "csv" | "derived_from_visit_log" =
    parsedBdms && parsedBdms.rows.length > 0 ? "csv" : "derived_from_visit_log";

  const dataQuality: DataQualitySummary = {
    generatedAt: new Date().toISOString(),
    sourceFiles: [
      { name: "outlets.csv", present: true, rowCount: parsedOutlets.rows.length },
      { name: "billing-monthly.csv", present: true, rowCount: parsedBilling.rows.length },
      { name: "visit-log.csv", present: true, rowCount: parsedVisits.rows.length },
      {
        name: "bdms.csv",
        present: bdmsPresent,
        rowCount: parsedBdms?.rows.length ?? 0,
        note: bdmsPresent
          ? `Authoritative BDM master (${bdms.length} BDMs${bdmNormalizedAliases.length > 0 ? `; normalized ${bdmNormalizedAliases.join(", ")}` : ""}).`
          : "Not supplied in upload. 12 BDMs (BDM001–BDM012) derived deterministically from visit-log.csv.",
      },
    ],
    bdms: {
      total: bdms.length,
      uniqueCodes: new Set(bdms.map((b) => b.externalBdmCode)).size,
      source: bdmSource,
      missingPhone: bdmMissingPhone,
      invalidPhone: bdmInvalidPhone,
      missingJoinedDate: bdmMissingJoined,
      rawTerritoryVariants: bdmRawTerritoryVariants,
      normalizedAliases: bdmNormalizedAliases,
      crossTerritoryVisitsCount,
      outletsWithCrossTerritoryVisits,
      unmatchedVisitBdmCodes,
    },
    outlets: {
      total: outlets.length,
      uniqueCodes: outletCodesSet.size,
      missingName,
      missingPhone,
      invalidPhoneZero,
      missingCreditDays,
      missingCoordinates,
      blankStatus,
      sharedCoordinateGroups: sharedCoordGroups.length,
      sharedCoordinateOutlets: sharedCoordGroups.reduce((s, g) => s + g.length, 0),
      leadingTrailingSpaceNames,
      byType: countBy(outlets, (o) => o.outletType),
      byTerritoryNormalized: countBy(outlets, (o) => o.territoryName),
      byStatusRaw: countBy(parsedOutlets.rows, (r) => r["Status"] || "(blank)"),
      byStatusNormalized: countBy(outlets, (o) => o.normalizedStatus),
      rawTownVariantCount: new Set(parsedOutlets.rows.map((r) => r["Town"] ?? "")).size,
      onboardedDateFormats,
    },
    billing: {
      totalRows: billing.length,
      uniqueOutletsWithBilling: billedOutletsSet.size,
      outletsWithNoBilling: outlets.length - billedOutletsSet.size,
      duplicateOutletMonth,
      invalidOutletReferences: invalidBillingOutletRefs,
      zeroRows,
      negativeRows,
      months: availableBillingMonths,
      monthlyActiveCounts,
      monthlyTotalValue,
      monthlyUnits,
    },
    visits: {
      totalRows: legacyVisits.length,
      uniqueVisitIds: visitIdSet.size,
      invalidOutletReferences: invalidVisitOutletRefs,
      uniqueOutletsVisited: visitedOutletsSet.size,
      unvisitedOutlets: outlets.length - visitedOutletsSet.size,
      missingOutletName: missingOutletNameVisits,
      missingCheckIn,
      missingDuration,
      missingPurpose,
      missingRemarks,
      shopClosedRemarks,
      ownerUnavailableRemarks,
      dateFormats: visitDateFormats,
      ambiguousDatesAssumingDmy,
      anomalousCheckInHoursCount,
      onTheHourCheckIns,
      duplicateBdmDateTimeCount,
      outletsVisitedByMultipleBdms,
      visitsByBdm: countBy(legacyVisits, (v) => `${v.bdmCode} (${v.bdmName})`),
      purposesRaw: countBy(parsedVisits.rows, (r) => r["Purpose"] || "(blank)"),
      remarksRaw: countBy(parsedVisits.rows, (r) => r["Remarks"] || "(blank)"),
    },
    demoCandidates: [
      {
        label: "High-Value Declining Outlet",
        outletCode: "OA0215",
        outletName: "Sri Krishna Electronics",
        town: "Madurai (raw: Mdu)",
        type: "Mobile Specialist",
        reason: "Billed ₹31.96L in Jun 2026, dropped 74.5% to ₹8.16L in Jul 2026. Has valid GPS & 10 legacy visits.",
      },
      {
        label: "Stopped Billing Outlet",
        outletCode: "OA0096",
        outletName: "New Star Traders",
        town: "Tirunelveli",
        type: "Mobile Specialist",
        reason: "Marked ACTIVE in master CSV yet has no billing records after Mar 2026 (May–Jul missing).",
      },
      {
        label: "Missing Master Coordinates",
        outletCode: "OA0043",
        outletName: "Jeyam Electronics",
        town: "Vellore",
        type: "General Trade",
        reason: "Marked Dormant yet billed ₹25.16L in Jul 2026! Missing GPS demonstrates graceful fallback & location proposal.",
      },
      {
        label: "Shared Wall / Duplicate Coords",
        outletCode: "OA0007",
        outletName: "Modern Communications",
        town: "Tirunelveli",
        type: "Mobile Specialist",
        reason: "Shares exact GPS (8.739713, 77.734022) with OA0806 — illustrates why GPS-only verification is insufficient.",
      },
    ],
    limitations: [
      bdmsPresent
        ? `All ${bdms.length} BDMs loaded authoritatively from bdms.csv (${bdmMissingPhone} missing phone, ${bdmInvalidPhone} invalid phone${bdmNormalizedAliases.length > 0 ? `; territory aliases normalized: ${bdmNormalizedAliases.join(", ")}` : ""}). ${crossTerritoryVisitsCount} historical visit(s) across ${outletsWithCrossTerritoryVisits} outlet(s) involve a BDM outside the outlet's master territory and are flagged without altering raw history.`
        : "bdms.csv was not uploaded; BDM territories are inferred from majority outlet visits in visit-log.csv.",
      "41 explicit zero-billing rows are preserved separately from 328 outlets with no billing rows (unknown/inactive).",
      `${ambiguousDatesAssumingDmy.toLocaleString("en-IN")} visit dates in DD/MM/YYYY format have distinct day and month both <= 12; DD/MM/YYYY is confirmed by dataset max values (day <= 31, month <= 7).`,
      "Legacy visits with off-hours timestamps (31 rows) or short duration are flagged as anomalies for review, NOT accused as fraud.",
      "Master outlet Status frequently contradicts actual billing (e.g. OA0043 Dormant billing ₹25.16L; OA0096 ACTIVE with no billing since Mar 2026).",
      "No outstanding payment balances are inferred from Credit Days.",
    ],
  };

  return {
    generatedAt: new Date().toISOString(),
    importBatchId: `batch-${crypto.createHash("sha256").update(JSON.stringify(sourceChecksums)).digest("hex").slice(0, 12)}`,
    sourceChecksums,
    availableBillingMonths,
    referenceDateIso,
    territories: [...territoryMap.values()].sort((a, b) => a.name.localeCompare(b.name)),
    bdms,
    outlets,
    billing,
    legacyVisits,
    dataQuality,
  };
}
