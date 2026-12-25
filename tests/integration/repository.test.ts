import fs from "fs";
import path from "path";
import crypto from "crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  finalizeVisitIdempotent,
  getAllTerritoryIds,
  getManagerOverview,
  getOutletIntelligence,
  reviewVisitException,
} from "@/infrastructure/database/local-repository";
import { verifyDemoCredentials } from "@/infrastructure/auth/session";
import { buildDatasetFromRawCsv } from "@/modules/ingestion/pipeline";
import type { AuthSession } from "@/types/domain";

const RUNTIME_FILE = path.join(process.cwd(), ".beatiq-data", "runtime-state.json");
let backupContent: string | null = null;

describe("repository integration (real Intersect dataset)", () => {
  let bdmMadurai: AuthSession;
  let bdmVellore: AuthSession;
  let manager: AuthSession;

  beforeAll(() => {
    if (fs.existsSync(RUNTIME_FILE)) {
      backupContent = fs.readFileSync(RUNTIME_FILE, "utf8");
      fs.unlinkSync(RUNTIME_FILE);
    }
    const territories = getAllTerritoryIds();
    bdmMadurai = verifyDemoCredentials("prakash.mdu@beatiq.demo", "BeatIQ@2026", territories)!;
    bdmVellore = verifyDemoCredentials("dhanush.vellore@beatiq.demo", "BeatIQ@2026", territories)!;
    manager = verifyDemoCredentials("manager@beatiq.demo", "BeatIQ@2026", territories)!;
    expect(bdmMadurai).toBeTruthy();
    expect(bdmVellore).toBeTruthy();
    expect(manager).toBeTruthy();
  });

  afterAll(() => {
    if (backupContent !== null) {
      fs.mkdirSync(path.dirname(RUNTIME_FILE), { recursive: true });
      fs.writeFileSync(RUNTIME_FILE, backupContent, "utf8");
    } else if (fs.existsSync(RUNTIME_FILE)) {
      fs.unlinkSync(RUNTIME_FILE);
    }
  });

  it("enforces territory isolation for BDMs and cross-territory access for managers", () => {
    // OA0215 is in Madurai
    const mduIntel = getOutletIntelligence(bdmMadurai, "OA0215");
    expect(mduIntel.outlet.territoryName).toBe("Madurai");
    expect(mduIntel.checklist.items.length).toBeLessThanOrEqual(5);

    // Vellore BDM must be blocked from Madurai outlet
    expect(() => getOutletIntelligence(bdmVellore, "OA0215")).toThrow(/not authorized/i);

    // Manager can inspect across territories
    const mgrIntel = getOutletIntelligence(manager, "OA0215");
    expect(mgrIntel.outlet.externalOutletCode).toBe("OA0215");
  });

  it("handles idempotent finalization, conflict rejection, duplicate SHA-256 detection, and follow-up creation", () => {
    const visitId = crypto.randomUUID();
    const fakePhoto = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/";

    const basePayload = {
      visitId,
      outletCode: "OA0215",
      checklistVersion: "v1.0.0",
      checklistCondition: "DECLINING",
      checklistTotalItems: 5,
      clientCheckedInAt: new Date().toISOString(),
      clientCheckedOutAt: new Date().toISOString(),
      exceptionReason: null,
      responses: [
        { questionId: "decl-1", questionSnapshot: "Reviewed billing", response: "YES" as const },
      ],
      outcome: {
        ownerAvailable: true,
        mainIssue: "PRICING_CONCERN" as const,
        supportRequired: "Scheme match",
        orderDiscussed: true,
        confirmedOrderCommitment: "6 units iPhone 16",
        paymentDiscussion: null,
        reportedPaymentAmountInr: null,
        followUpRequired: true,
        followUpDate: "2026-12-30",
        notes: "Owner requested launch scheme details.",
      },
      gps: {
        latitude: 9.9252,
        longitude: 78.1198,
        accuracyMeters: 15,
        capturedAt: new Date().toISOString(),
      },
      photo: {
        dataUrl: fakePhoto,
        mimeType: "image/jpeg",
        captureSource: "camera" as const,
        fileSizeBytes: 1024,
        capturedAt: new Date().toISOString(),
      },
    };

    const first = finalizeVisitIdempotent(bdmMadurai, basePayload);
    expect(first.idempotentReplay).toBe(false);
    expect(first.followUpCreated).toBeTruthy();

    // Replay with identical content returns same visit idempotently
    const replay = finalizeVisitIdempotent(bdmMadurai, basePayload);
    expect(replay.idempotentReplay).toBe(true);
    expect(replay.visit.id).toBe(visitId);

    // Same UUID with different content MUST fail with 409 conflict
    expect(() =>
      finalizeVisitIdempotent(bdmMadurai, {
        ...basePayload,
        outcome: { ...basePayload.outcome, notes: "Tampered different note" },
      })
    ).toThrow(/different business content/i);

    // New visit UUID reusing exact same photo triggers duplicate SHA-256 flag
    const dupVisit = finalizeVisitIdempotent(bdmMadurai, {
      ...basePayload,
      visitId: crypto.randomUUID(),
    });
    expect(dupVisit.visit.verificationStatus).toBe("NEEDS_REVIEW");
    expect(dupVisit.visit.evidence[0]?.duplicateOfVisitId).toBe(visitId);

    // Manager can review and resolve
    const reviewed = reviewVisitException(manager, dupVisit.visit.id, {
      decision: "APPROVED",
      notes: "Confirmed valid second visit with BDM.",
    });
    expect(reviewed.verificationStatus).toBe("REVIEWED");

    const overview = getManagerOverview(manager);
    expect(overview.kpis.totalOutlets).toBe(820);
    expect(overview.kpis.newlySubmittedVisits).toBe(2);
    expect(overview.kpis.legacyVisitsTotal).toBe(5904);
  });

  it("ingests authoritative bdms.csv master and flags cross-territory history without altering rows", () => {
    const dataset = buildDatasetFromRawCsv();
    expect(dataset.bdms).toHaveLength(12);
    expect(dataset.bdms.every((b) => b.assignmentSource === "csv")).toBe(true);

    const bdm004 = dataset.bdms.find((b) => b.externalBdmCode === "BDM004");
    expect(bdm004?.territoryName).toBe("Tiruppur");
    expect(bdm004?.rawTerritory).toBe("Tirupur");
    expect(bdm004?.rawPhone).toBe("0");
    expect(bdm004?.phoneInvalid).toBe(true);

    const bdm005 = dataset.bdms.find((b) => b.externalBdmCode === "BDM005");
    expect(bdm005?.phone).toBeNull();
    expect(bdm005?.rawPhone).toBe("");

    const bdm009 = dataset.bdms.find((b) => b.externalBdmCode === "BDM009");
    expect(bdm009?.territoryName).toBe("Tiruchirappalli");
    expect(bdm009?.rawTerritory).toBe("Trichy");

    expect(dataset.dataQuality.bdms?.source).toBe("csv");
    expect(dataset.dataQuality.bdms?.unmatchedVisitBdmCodes).toEqual([]);
    expect(dataset.dataQuality.bdms?.crossTerritoryVisitsCount).toBe(286);
    expect(dataset.dataQuality.bdms?.outletsWithCrossTerritoryVisits).toBe(46);
    expect(dataset.legacyVisits).toHaveLength(5904);
  });
});
