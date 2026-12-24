import { describe, expect, it } from "vitest";
import { computeBillingIntelligence } from "@/modules/billing/intelligence";

const MONTHS = ["2026-02", "2026-03", "2026-04", "2026-05", "2026-06", "2026-07"];

describe("billing intelligence", () => {
  it("distinguishes BILLED, CONFIRMED_ZERO, and MISSING_RECORD", () => {
    const intel = computeBillingIntelligence(
      "OA9001",
      [
        { outletCode: "OA9001", month: "2026-02", units: 10, value: 680_000, isConfirmedZero: false },
        { outletCode: "OA9001", month: "2026-05", units: 0, value: 0, isConfirmedZero: true },
        { outletCode: "OA9001", month: "2026-06", units: 10, value: 1_000_000, isConfirmedZero: false },
        { outletCode: "OA9001", month: "2026-07", units: 4, value: 300_000, isConfirmedZero: false },
      ],
      MONTHS
    );

    expect(intel.months.find((m) => m.month === "2026-02")?.status).toBe("BILLED");
    expect(intel.months.find((m) => m.month === "2026-03")?.status).toBe("MISSING_RECORD");
    expect(intel.months.find((m) => m.month === "2026-05")?.status).toBe("CONFIRMED_ZERO");
    expect(intel.confirmedZeroMonthCount).toBe(1);
    expect(intel.missingMonthCount).toBe(2);
    expect(intel.momChangePct).toBe(-70);
    expect(intel.trend).toBe("DECLINING");
  });

  it("handles zero denominators without NaN/Infinity", () => {
    const intel = computeBillingIntelligence(
      "OA9002",
      [
        { outletCode: "OA9002", month: "2026-06", units: 0, value: 0, isConfirmedZero: true },
        { outletCode: "OA9002", month: "2026-07", units: 5, value: 400_000, isConfirmedZero: false },
      ],
      MONTHS
    );

    expect(intel.momChangePct).toBeNull();
    expect(Number.isNaN(intel.sixMonthTotalValue)).toBe(false);
  });

  it("marks outlets with no billing rows as NO_HISTORY", () => {
    const intel = computeBillingIntelligence("OA9003", [], MONTHS);
    expect(intel.trend).toBe("NO_HISTORY");
    expect(intel.hasBillingHistory).toBe(false);
    expect(intel.latestValue).toBeNull();
  });
});
