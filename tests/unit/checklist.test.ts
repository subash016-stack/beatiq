import { describe, expect, it } from "vitest";
import { computeBillingIntelligence } from "@/modules/billing/intelligence";
import { generateChecklist, validateChecklistLimit } from "@/modules/checklists/engine";
import type { Outlet } from "@/types/domain";

const MONTHS = ["2026-02", "2026-03", "2026-04", "2026-05", "2026-06", "2026-07"];

const BASE_OUTLET: Outlet = {
  id: "o-1",
  externalOutletCode: "OA0215",
  name: "Sri Krishna Electronics",
  displayName: "Sri Krishna Electronics",
  rawName: "Sri Krishna Electronics",
  outletType: "Mobile Specialist",
  territoryId: "terr-madurai",
  territoryName: "Madurai",
  rawTown: "Mdu",
  ownerName: "Owner",
  phone: "9999999999",
  rawPhone: "9999999999",
  phoneInvalid: false,
  onboardedDate: "2024-01-10",
  rawOnboarded: "2024-01-10",
  creditDays: 30,
  creditType: "DAYS",
  rawCreditDays: "30",
  latitude: 9.9252,
  longitude: 78.1198,
  coordinatesMissing: false,
  sharedCoordinatesWith: [],
  normalizedStatus: "active",
  rawStatus: "Active",
  assignedBdmId: "bdm-bdm002",
  assignedBdmCode: "BDM002",
  assignedBdmName: "Prakash M",
  assignmentSource: "derived_from_visit_log",
  territoryMismatchFlag: false,
  missingNameFlag: false,
};

describe("checklist engine", () => {
  it("never exceeds 5 items across all conditions and outlet types", () => {
    const declining = computeBillingIntelligence(
      "OA0215",
      [
        { outletCode: "OA0215", month: "2026-06", units: 20, value: 3_000_000, isConfirmedZero: false },
        { outletCode: "OA0215", month: "2026-07", units: 5, value: 800_000, isConfirmedZero: false },
      ],
      MONTHS
    );
    const list = generateChecklist({ outlet: BASE_OUTLET, billing: declining, openFollowUps: [] });
    expect(list.businessCondition).toBe("DECLINING");
    expect(list.items.length).toBeGreaterThan(0);
    expect(list.items.length).toBeLessThanOrEqual(5);
    expect(list.items.every((i) => i.prompt.length > 0 && i.promptTa.length > 0)).toBe(true);
  });

  it("rejects checklists with more than 5 items", () => {
    expect(validateChecklistLimit([1, 2, 3, 4, 5]).valid).toBe(true);
    expect(validateChecklistLimit([1, 2, 3, 4, 5, 6]).valid).toBe(false);
  });
});
