import {
  PRIORITY_SCORING_VERSION,
  PRIORITY_THRESHOLDS,
  PRIORITY_WEIGHTS,
} from "@/config/business-rules";
import { daysBetweenDates } from "@/lib/format";
import type {
  BillingIntelligence,
  FollowUpRecord,
  PriorityFactorBreakdown,
  PrioritySnapshot,
} from "@/types/domain";

export interface PriorityInput {
  outletCode: string;
  billing: BillingIntelligence;
  lastLegacyVisitDate: string | null;
  lastVerifiedVisitDate: string | null;
  openFollowUps: FollowUpRecord[];
  /** Reference date for deterministic scoring (defaults to latest billing month end, NOT fake "today") */
  referenceDateIso: string;
}

function clamp(val: number, min = 0, max = 100): number {
  return Math.max(min, Math.min(max, Math.round(val)));
}

/**
 * Deterministic, explainable outlet prioritization engine.
 * Formula:
 *   0.30 * Billing Decline
 * + 0.25 * Billing Inactivity
 * + 0.20 * Visit Overdue
 * + 0.15 * Historical Business Value
 * + 0.10 * Follow-up Urgency
 *
 * When a factor is unavailable (e.g., no prior billing history to compute decline),
 * its weight is explicitly redistributed proportionally across available factors
 * and flagged via `weightsRedistributed = true`.
 */
export function calculateOutletPriority(input: PriorityInput): PrioritySnapshot {
  const { outletCode, billing, lastLegacyVisitDate, lastVerifiedVisitDate, openFollowUps, referenceDateIso } = input;
  const explanations: string[] = [];

  // 1. Billing Decline Score (0-100)
  let declineScore: number | null = null;
  let declineDetail = "Insufficient billing history to compare complete periods.";
  if (billing.momChangePct !== null && billing.previousValue !== null && billing.previousValue >= PRIORITY_THRESHOLDS.minDeclineBaseInr) {
    if (billing.momChangePct < 0) {
      declineScore = clamp(Math.abs(billing.momChangePct) * 1.25);
      declineDetail = `Latest billing dropped ${Math.abs(billing.momChangePct).toFixed(1)}% vs prior month.`;
      if (billing.momChangePct <= -25) {
        explanations.push(`Billing declined significantly (${billing.momChangePct.toFixed(1)}% MoM).`);
      } else if (billing.momChangePct <= -10) {
        explanations.push(`Billing dipped ${Math.abs(billing.momChangePct).toFixed(1)}% in latest month.`);
      }
    } else {
      declineScore = 0;
      declineDetail = `Billing stable or growing (${billing.momChangePct >= 0 ? "+" : ""}${billing.momChangePct.toFixed(1)}% MoM).`;
    }
  } else if (billing.hasBillingHistory && billing.consecutiveMissingRecentMonths > 0) {
    // Compare last active month vs earlier active month if available
    declineScore = clamp(Math.min(100, 50 + billing.consecutiveMissingRecentMonths * 15));
    declineDetail = `Previously billed outlet has no positive billing in the latest ${billing.consecutiveMissingRecentMonths} month(s).`;
    explanations.push(`Stopped billing after earlier activity (${billing.consecutiveMissingRecentMonths} recent month(s) without billing).`);
  }

  // 2. Billing Inactivity Score (0-100)
  let inactivityScore: number | null = null;
  let inactivityDetail = "No billing records exist in the supplied window.";
  if (billing.hasBillingHistory) {
    const gap = billing.consecutiveMissingRecentMonths;
    if (gap === 0) {
      inactivityScore = 0;
      inactivityDetail = `Actively billed in ${billing.dataFreshnessMonth}.`;
    } else if (gap >= PRIORITY_THRESHOLDS.inactiveMonthsThreshold) {
      inactivityScore = 100;
      inactivityDetail = `No billing records in the latest ${gap} available months.`;
      explanations.push(`No billing records in the latest ${gap} available months.`);
    } else {
      inactivityScore = clamp((gap / PRIORITY_THRESHOLDS.inactiveMonthsThreshold) * 90);
      inactivityDetail = `No positive billing in latest ${gap} month(s) (${billing.confirmedZeroMonthCount} explicit zero row(s)).`;
      if (gap >= 2) {
        explanations.push(`No recent billing for ${gap} consecutive months.`);
      }
    }
  } else {
    // Never billed in 6-month window: moderate-high inactivity signal, clearly labeled
    inactivityScore = 65;
    inactivityDetail = "No billing records found across the 6 supplied months (Feb–Jul 2026).";
    explanations.push("Zero billing records in supplied 6-month history.");
  }

  // 3. Visit Overdue Score (0-100)
  const latestVisitDate = pickLaterDate(lastVerifiedVisitDate, lastLegacyVisitDate);
  let visitOverdueScore: number;
  let visitDetail: string;
  if (!latestVisitDate) {
    visitOverdueScore = 100;
    visitDetail = "No recorded visit (legacy or verified) found.";
    explanations.push("No recorded visit found in history.");
  } else {
    const daysAgo = daysBetweenDates(latestVisitDate, referenceDateIso);
    visitOverdueScore = clamp((daysAgo / PRIORITY_THRESHOLDS.visitOverdueMaxDays) * 100);
    const sourceLabel = lastVerifiedVisitDate && lastVerifiedVisitDate === latestVisitDate ? "verified" : "legacy unverified";
    visitDetail = `Last ${sourceLabel} visit was ${daysAgo} day(s) before ${referenceDateIso}.`;
    if (daysAgo >= 35) {
      explanations.push(`No recent recorded visit (${daysAgo} days since last ${sourceLabel} visit).`);
    }
  }

  // 4. Historical Business Value Score (0-100)
  let valueScore: number | null = null;
  let valueDetail = "No historical billing value available.";
  if (billing.hasBillingHistory && billing.sixMonthTotalValue > 0) {
    valueScore = clamp((billing.sixMonthTotalValue / PRIORITY_THRESHOLDS.highValueCapInr) * 100);
    valueDetail = `6-month cumulative billing: ₹${Math.round(billing.sixMonthTotalValue).toLocaleString("en-IN")}.`;
    if (valueScore >= 60) {
      explanations.push("Historically high-value outlet.");
    }
  } else {
    valueScore = 10;
    valueDetail = "Minimal or absent historical billing value in Feb–Jul 2026.";
  }

  // 5. Follow-up Urgency Score (0-100)
  const activeFollowUps = openFollowUps.filter(
    (f) => f.status === "OPEN" || f.status === "IN_PROGRESS"
  );
  let followUpScore = 0;
  let followUpDetail = "No open follow-up commitments.";
  if (activeFollowUps.length > 0) {
    const refDay = referenceDateIso.slice(0, 10);
    const hasOverdue = activeFollowUps.some((f) => f.dueDate < refDay);
    const hasDueSoon = activeFollowUps.some(
      (f) => f.dueDate >= refDay && daysBetweenDates(refDay, f.dueDate) <= 7
    );
    if (hasOverdue) {
      followUpScore = 100;
      followUpDetail = `${activeFollowUps.length} open commitment(s), at least one overdue.`;
      explanations.push("Confirmed follow-up commitment is overdue.");
    } else if (hasDueSoon) {
      followUpScore = 70;
      followUpDetail = `${activeFollowUps.length} open commitment(s) due within 7 days.`;
      explanations.push("Confirmed follow-up due within 7 days.");
    } else {
      followUpScore = 40;
      followUpDetail = `${activeFollowUps.length} upcoming open commitment(s).`;
    }
  }

  const rawFactors: Array<{
    key: PriorityFactorBreakdown["key"];
    label: string;
    rawScore: number | null;
    configuredWeight: number;
    detail: string;
  }> = [
    {
      key: "billingDecline",
      label: "Billing Decline",
      rawScore: declineScore,
      configuredWeight: PRIORITY_WEIGHTS.billingDecline,
      detail: declineDetail,
    },
    {
      key: "billingInactivity",
      label: "Billing Inactivity",
      rawScore: inactivityScore,
      configuredWeight: PRIORITY_WEIGHTS.billingInactivity,
      detail: inactivityDetail,
    },
    {
      key: "visitOverdue",
      label: "Visit Overdue",
      rawScore: visitOverdueScore,
      configuredWeight: PRIORITY_WEIGHTS.visitOverdue,
      detail: visitDetail,
    },
    {
      key: "historicalBusinessValue",
      label: "Historical Business Value",
      rawScore: valueScore,
      configuredWeight: PRIORITY_WEIGHTS.historicalBusinessValue,
      detail: valueDetail,
    },
    {
      key: "followUpUrgency",
      label: "Follow-up Urgency",
      rawScore: followUpScore,
      configuredWeight: PRIORITY_WEIGHTS.followUpUrgency,
      detail: followUpDetail,
    },
  ];

  const availableWeightSum = rawFactors
    .filter((f) => f.rawScore !== null)
    .reduce((sum, f) => sum + f.configuredWeight, 0);

  const weightsRedistributed = availableWeightSum < 0.9999;

  const factors: PriorityFactorBreakdown[] = rawFactors.map((f) => {
    const available = f.rawScore !== null;
    const effectiveWeight =
      available && availableWeightSum > 0
        ? Math.round((f.configuredWeight / availableWeightSum) * 1000) / 1000
        : 0;
    const weightedContribution =
      available && f.rawScore !== null
        ? Math.round(f.rawScore * effectiveWeight * 10) / 10
        : 0;
    return {
      key: f.key,
      label: f.label,
      rawScore: f.rawScore,
      configuredWeight: f.configuredWeight,
      effectiveWeight,
      weightedContribution,
      available,
      detail: f.detail,
    };
  });

  const priorityScore = clamp(
    factors.reduce((sum, f) => sum + f.weightedContribution, 0)
  );

  const priorityTier: PrioritySnapshot["priorityTier"] =
    priorityScore >= PRIORITY_THRESHOLDS.high
      ? "HIGH"
      : priorityScore >= PRIORITY_THRESHOLDS.medium
        ? "MEDIUM"
        : "LOW";

  if (explanations.length === 0) {
    explanations.push("Routine check-in recommended based on current billing cadence.");
  }

  return {
    outletCode,
    priorityScore,
    priorityTier,
    factors,
    explanations,
    scoringVersion: PRIORITY_SCORING_VERSION,
    dataAsOf: billing.dataFreshnessMonth,
    calculatedAt: new Date().toISOString(),
    weightsRedistributed,
  };
}

function pickLaterDate(a: string | null, b: string | null): string | null {
  if (!a) return b;
  if (!b) return a;
  return a >= b ? a : b;
}
