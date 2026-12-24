import type { BillingIntelligence, BillingMonthView, MonthlyBillingRecord } from "@/types/domain";

/**
 * Computes billing intelligence for an outlet across the dataset's available billing months.
 * Explicitly distinguishes:
 * - BILLED: record exists with value > 0
 * - CONFIRMED_ZERO: record explicitly exists with value === 0 (and units === 0)
 * - MISSING_RECORD: no CSV row for that outlet in that month (NOT silently converted to 0)
 */
export function computeBillingIntelligence(
  outletCode: string,
  records: MonthlyBillingRecord[],
  availableMonths: string[]
): BillingIntelligence {
  const sortedMonths = [...availableMonths].sort();
  const byMonth = new Map<string, MonthlyBillingRecord>();
  for (const r of records) {
    if (r.outletCode === outletCode) {
      byMonth.set(r.month, r);
    }
  }

  const months: BillingMonthView[] = sortedMonths.map((month) => {
    const rec = byMonth.get(month);
    if (!rec) {
      return { month, status: "MISSING_RECORD", units: null, value: null };
    }
    if (rec.value === 0 && rec.units === 0) {
      return { month, status: "CONFIRMED_ZERO", units: 0, value: 0 };
    }
    return { month, status: "BILLED", units: rec.units, value: rec.value };
  });

  const dataFreshnessMonth = sortedMonths[sortedMonths.length - 1] ?? "2026-07";
  const previousCalendarMonth = sortedMonths.length >= 2 ? (sortedMonths[sortedMonths.length - 2] ?? null) : null;

  const latestEntry = months[months.length - 1] ?? null;
  const previousEntry = months.length >= 2 ? (months[months.length - 2] ?? null) : null;

  const latestValue = latestEntry?.value ?? null;
  const latestUnits = latestEntry?.units ?? null;
  const previousValue = previousEntry?.value ?? null;

  let momChangeAmount: number | null = null;
  let momChangePct: number | null = null;
  if (latestEntry?.status !== "MISSING_RECORD" && previousEntry?.status === "BILLED" && previousValue !== null && previousValue > 0 && latestValue !== null) {
    momChangeAmount = latestValue - previousValue;
    momChangePct = Math.round(((latestValue - previousValue) / previousValue) * 1000) / 10;
  }

  let sixMonthTotalValue = 0;
  let sixMonthTotalUnits = 0;
  let activeBillingMonthCount = 0;
  let confirmedZeroMonthCount = 0;
  let missingMonthCount = 0;

  for (const m of months) {
    if (m.status === "BILLED") {
      activeBillingMonthCount += 1;
      sixMonthTotalValue += m.value ?? 0;
      sixMonthTotalUnits += m.units ?? 0;
    } else if (m.status === "CONFIRMED_ZERO") {
      confirmedZeroMonthCount += 1;
    } else {
      missingMonthCount += 1;
    }
  }

  let consecutiveMissingRecentMonths = 0;
  for (let i = months.length - 1; i >= 0; i--) {
    const m = months[i];
    if (m && (m.status === "MISSING_RECORD" || m.status === "CONFIRMED_ZERO")) {
      consecutiveMissingRecentMonths += 1;
    } else {
      break;
    }
  }

  const averageActiveMonthlyValue =
    activeBillingMonthCount > 0 ? Math.round(sixMonthTotalValue / activeBillingMonthCount) : null;

  const hasBillingHistory = byMonth.size > 0;

  let trend: BillingIntelligence["trend"] = "NO_HISTORY";
  if (!hasBillingHistory) {
    trend = "NO_HISTORY";
  } else if (consecutiveMissingRecentMonths >= 2) {
    trend = "NO_RECENT_BILLING";
  } else if (momChangePct !== null) {
    if (momChangePct <= -20) trend = "DECLINING";
    else if (momChangePct >= 20) trend = "GROWING";
    else trend = "STABLE";
  } else {
    // Compare latest active month vs earlier average if previous month was zero/missing
    const billedMonths = months.filter((m) => m.status === "BILLED" && m.value !== null);
    if (billedMonths.length >= 2) {
      const last = billedMonths[billedMonths.length - 1];
      const prior = billedMonths[billedMonths.length - 2];
      if (last && prior && last.value !== null && prior.value !== null && prior.value > 0) {
        const pct = ((last.value - prior.value) / prior.value) * 100;
        if (pct <= -20) trend = "DECLINING";
        else if (pct >= 20) trend = "GROWING";
        else trend = "STABLE";
      } else {
        trend = "STABLE";
      }
    } else if (activeBillingMonthCount === 0) {
      trend = "NO_RECENT_BILLING";
    } else {
      trend = "STABLE";
    }
  }

  return {
    outletCode,
    months,
    availableMonths: sortedMonths,
    latestMonth: dataFreshnessMonth,
    latestValue,
    latestUnits,
    previousMonth: previousCalendarMonth,
    previousValue,
    momChangePct,
    momChangeAmount,
    sixMonthTotalValue,
    sixMonthTotalUnits,
    activeBillingMonthCount,
    confirmedZeroMonthCount,
    missingMonthCount,
    consecutiveMissingRecentMonths,
    averageActiveMonthlyValue,
    trend,
    hasBillingHistory,
    dataFreshnessMonth,
  };
}
