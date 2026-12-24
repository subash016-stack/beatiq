import { describe, expect, it } from "vitest";
import { assessGpsProximity, haversineDistanceMeters } from "@/lib/geo";
import { evaluateVisitEvidence } from "@/modules/verification/evidence";

describe("geo proximity & multi-signal evidence", () => {
  it("calculates Haversine distance accurately", () => {
    expect(haversineDistanceMeters(9.9252, 78.1198, 9.9252, 78.1198)).toBe(0);
    const d = haversineDistanceMeters(9.9252, 78.1198, 9.9261, 78.1198);
    expect(d).toBeGreaterThan(90);
    expect(d).toBeLessThan(110);
  });

  it("applies uncertainty-aware proximity rule", () => {
    const consistent = assessGpsProximity({
      outletLat: 9.9252,
      outletLng: 78.1198,
      capturedLat: 9.9253,
      capturedLng: 78.1198,
      accuracyMeters: 20,
      radiusMeters: 100,
    });
    expect(consistent.status).toBe("CONSISTENT");

    const uncertain = assessGpsProximity({
      outletLat: 9.9252,
      outletLng: 78.1198,
      capturedLat: 9.9259,
      capturedLng: 78.1198,
      accuracyMeters: 40,
      radiusMeters: 100,
    });
    expect(uncertain.status).toBe("UNCERTAIN");

    const outside = assessGpsProximity({
      outletLat: 9.9252,
      outletLng: 78.1198,
      capturedLat: 9.9352,
      capturedLng: 78.1198,
      accuracyMeters: 20,
      radiusMeters: 100,
    });
    expect(outside.status).toBe("FLAGGED");

    const missing = assessGpsProximity({
      outletLat: null,
      outletLng: null,
      capturedLat: 9.9252,
      capturedLng: 78.1198,
      accuracyMeters: 15,
      radiusMeters: 100,
    });
    expect(missing.status).toBe("UNAVAILABLE");
  });

  it("flags duplicate SHA-256 photo hashes for review without failing workflow", () => {
    const res = evaluateVisitEvidence({
      outletLat: 9.9252,
      outletLng: 78.1198,
      capturedLat: 9.9252,
      capturedLng: 78.1198,
      gpsAccuracyMeters: 15,
      hasPhoto: true,
      photoCaptureSource: "camera",
      imageHashSha256: "abc123",
      duplicateOfVisitId: "11111111-1111-4111-8111-111111111111",
      clientCapturedAt: "2026-07-31T05:00:00Z",
      serverReceivedAt: "2026-07-31T05:05:00Z",
      checklistItemCount: 5,
      checklistCompletedCount: 5,
      hasOutcomeNotesOrStructured: true,
      exceptionReason: null,
    });

    expect(res.verificationStatus).toBe("NEEDS_REVIEW");
    const dupSignal = res.signals.find((s) => s.signal === "Duplicate image check");
    expect(dupSignal?.status).toBe("FLAGGED");
  });
});
