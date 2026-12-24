import { describe, expect, it } from "vitest";
import { computeBillingIntelligence } from "@/modules/billing/intelligence";
import { calculateOutletPriority } from "@/modules/prioritization/engine";

const MONTHS = ["2026-02", "2026-03", "2026-04", "2026-05", "2026-06", "2026-07"];

describe("priority engine", () => {
  it("scores sharply declining high-value outlet higher than growing outlet", () => {
    const declining = computeBillingIntelligence(
      "D1",
      [
        { outletCode: "D1", month: "2026-05", units: 20, value: 2_000_000, isConfirmedZero: false },
        { outletCode: "D1", month: "2026-06", units: 30, value: 3_000_000, isConfirmedZero: false },
        { outletCode: "D1", month: "2026-07", units: 5, value: 500_000, isConfirmedZero: false },
      ],
      MONTHS
    );
    const growing = computeBillingIntelligence(
      "G1",
      [
        { outletCode: "G1", month: "2026-06", units: 10, value: 1_000_000, isConfirmedZero: false },
        { outletCode: "G1", month: "2026-07", units: 15, value: 1_500_000, isConfirmedZero: false },
      ],
      MONTHS
    );

    const pDecl = calculateOutletPriority({
      outletCode: "D1",
      billing: declining,
      lastLegacyVisitDate: "2026-05-01",
      lastVerifiedVisitDate: null,
      openFollowUps: [],
      referenceDateIso: "2026-07-31",
    });

    const pGrow = calculateOutletPriority({
      outletCode: "G1",
      billing: growing,
      lastLegacyVisitDate: "2026-07-25",
      lastVerifiedVisitDate: null,
      openFollowUps: [],
      referenceDateIso: "2026-07-31",
    });

    expect(pDecl.priorityScore).toBeGreaterThan(pGrow.priorityScore);
    expect(pDecl.priorityScore).toBeGreaterThanOrEqual(0);
    expect(pDecl.priorityScore).toBeLessThanOrEqual(100);
    expect(pDecl.explanations.length).toBeGreaterThan(0);
  });

  it("redistributes weights cleanly when follow-up or decline factors are unavailable", () => {
    const noHistory = computeBillingIntelligence("N1", [], MONTHS);
    const snap = calculateOutletPriority({
      outletCode: "N1",
      billing: noHistory,
      lastLegacyVisitDate: null,
      lastVerifiedVisitDate: null,
      openFollowUps: [],
      referenceDateIso: "2026-07-31",
    });

    const weightSum = snap.factors.reduce((s, f) => s + f.effectiveWeight, 0);
    expect(Math.abs(weightSum - 1)).toBeLessThan(0.01);
    expect(snap.weightsRedistributed).toBe(true);
  });
});
