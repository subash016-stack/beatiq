import fs from "fs";
import path from "path";
import crypto from "crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { LocalRepository } from "@/infrastructure/database/local-adapter";
import { verifyDemoCredentials } from "@/infrastructure/auth/session";
import type { AuthSession } from "@/types/domain";

const RUNTIME_FILE = path.join(process.cwd(), ".beatiq-data", "runtime-state.json");
let backupContent: string | null = null;

// Real valid JPEG magic bytes header
const VALID_JPEG_URL =
  "data:image/jpeg;base64," +
  Buffer.from([
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x01, 0x00, 0x48,
    0x00, 0x48, 0x00, 0x00, 0xff, 0xdb, 0x00, 0x04, 0xff, 0xd9,
  ]).toString("base64");

describe("reliability & failure-path integration (local mode)", () => {
  let repoA: LocalRepository;
  let repoB: LocalRepository;
  let bdmMadurai: AuthSession;
  let bdmVellore: AuthSession;
  let manager: AuthSession;

  beforeAll(async () => {
    if (fs.existsSync(RUNTIME_FILE)) {
      backupContent = fs.readFileSync(RUNTIME_FILE, "utf8");
      fs.unlinkSync(RUNTIME_FILE);
    }
    repoA = new LocalRepository();
    repoB = new LocalRepository();
    const territories = await repoA.getAllTerritoryIds();
    bdmMadurai = verifyDemoCredentials("prakash.mdu@beatiq.demo", "BeatIQ@2026", territories)!;
    bdmVellore = verifyDemoCredentials("dhanush.vellore@beatiq.demo", "BeatIQ@2026", territories)!;
    manager = verifyDemoCredentials("manager@beatiq.demo", "BeatIQ@2026", territories)!;
  });

  afterAll(() => {
    if (backupContent !== null) {
      fs.mkdirSync(path.dirname(RUNTIME_FILE), { recursive: true });
      fs.writeFileSync(RUNTIME_FILE, backupContent, "utf8");
    } else if (fs.existsSync(RUNTIME_FILE)) {
      fs.unlinkSync(RUNTIME_FILE);
    }
  });

  it("handles concurrent duplicate submissions safely without duplicate visits", async () => {
    const visitId = crypto.randomUUID();
    const payload = {
      visitId,
      outletCode: "OA0215",
      checklistVersion: "v1.0.0",
      checklistCondition: "DECLINING",
      checklistTotalItems: 5,
      clientCheckedInAt: new Date().toISOString(),
      clientCheckedOutAt: new Date().toISOString(),
      exceptionReason: null,
      responses: [{ questionId: "decl-1", questionSnapshot: "Reviewed billing", response: "YES" as const }],
      outcome: {
        ownerAvailable: true,
        mainIssue: "PRICING_CONCERN" as const,
        supportRequired: null,
        orderDiscussed: true,
        confirmedOrderCommitment: "5 units",
        paymentDiscussion: null,
        reportedPaymentAmountInr: null,
        followUpRequired: false,
        followUpDate: null,
        notes: "Concurrent test",
      },
      gps: { latitude: 9.8919, longitude: 78.1538, accuracyMeters: 15, capturedAt: new Date().toISOString() },
      photo: {
        dataUrl: VALID_JPEG_URL,
        mimeType: "image/jpeg" as const,
        captureSource: "camera" as const,
        fileSizeBytes: 26,
        capturedAt: new Date().toISOString(),
      },
    };

    const [r1, r2] = await Promise.all([
      repoA.finalizeVisitIdempotent(bdmMadurai, payload),
      repoB.finalizeVisitIdempotent(bdmMadurai, payload),
    ]);

    expect(r1.visit.id).toBe(visitId);
    expect(r2.visit.id).toBe(visitId);
    const replayCount = [r1.idempotentReplay, r2.idempotentReplay].filter(Boolean).length;
    expect(replayCount).toBe(1);

    // Separate repository instance sees durable persisted visit
    const fetched = await repoB.getVisitById(bdmMadurai, visitId);
    expect(fetched.outletCode).toBe("OA0215");

    // Unauthorized BDM from another territory cannot view the visit
    await expect(repoB.getVisitById(bdmVellore, visitId)).rejects.toThrow(/Not authorized/i);
  });

  it("handles missing master coordinates proposal and manager LOCATION_APPROVED", async () => {
    const visitId = crypto.randomUUID();
    const res = await repoA.finalizeVisitIdempotent(bdmVellore, {
      visitId,
      outletCode: "OA0043",
      checklistVersion: "v1.0.0",
      checklistCondition: "STABLE",
      checklistTotalItems: 5,
      clientCheckedInAt: new Date().toISOString(),
      clientCheckedOutAt: new Date().toISOString(),
      exceptionReason: "Master GPS missing on record",
      responses: [{ questionId: "stb-1", questionSnapshot: "Reviewed billing", response: "YES" as const }],
      outcome: {
        ownerAvailable: true,
        mainIssue: null,
        supportRequired: null,
        orderDiscussed: true,
        confirmedOrderCommitment: null,
        paymentDiscussion: null,
        reportedPaymentAmountInr: null,
        followUpRequired: false,
        followUpDate: null,
        notes: "Proposed verified master GPS coordinates.",
      },
      gps: {
        latitude: 12.9165,
        longitude: 79.1325,
        accuracyMeters: 12,
        capturedAt: new Date().toISOString(),
        proposedOutletLat: 12.9165,
        proposedOutletLng: 79.1325,
      },
      photo: null,
    });
    expect(res.visit.evidence[0]?.proximityStatus).toBe("UNAVAILABLE");

    // Manager approves proposed location -> master outlet coordinates updated durably
    const approved = await repoB.reviewVisitException(manager, visitId, {
      decision: "LOCATION_APPROVED",
      notes: "Verified against Vellore landmark.",
    });
    expect(approved.verificationStatus).toBe("REVIEWED");

    const updatedIntel = await repoA.getOutletIntelligence(bdmVellore, "OA0043");
    expect(updatedIntel.outlet.coordinatesMissing).toBe(false);
    expect(updatedIntel.outlet.latitude).toBeCloseTo(12.9165, 4);
  });

  it("rejects >5 checklist items and spoofed image uploads without leaving partial records", async () => {
    const beforeCount = (await repoA.listVisits(manager)).length;
    await expect(
      repoA.finalizeVisitIdempotent(bdmMadurai, {
        visitId: crypto.randomUUID(),
        outletCode: "OA0215",
        checklistVersion: "v1.0.0",
        checklistCondition: "DECLINING",
        checklistTotalItems: 6,
        clientCheckedInAt: new Date().toISOString(),
        clientCheckedOutAt: new Date().toISOString(),
        exceptionReason: null,
        responses: [1, 2, 3, 4, 5, 6].map((n) => ({
          questionId: `q-${n}`,
          questionSnapshot: `Item ${n}`,
          response: "YES" as const,
        })),
        outcome: {
          ownerAvailable: true,
          mainIssue: null,
          supportRequired: null,
          orderDiscussed: null,
          confirmedOrderCommitment: null,
          paymentDiscussion: null,
          reportedPaymentAmountInr: null,
          followUpRequired: false,
          followUpDate: null,
          notes: "Should fail",
        },
        gps: { latitude: null, longitude: null, accuracyMeters: null, capturedAt: null },
        photo: null,
      })
    ).rejects.toThrow(/cannot exceed 5 items/i);

    await expect(
      repoA.finalizeVisitIdempotent(bdmMadurai, {
        visitId: crypto.randomUUID(),
        outletCode: "OA0215",
        checklistVersion: "v1.0.0",
        checklistCondition: "DECLINING",
        checklistTotalItems: 1,
        clientCheckedInAt: new Date().toISOString(),
        clientCheckedOutAt: new Date().toISOString(),
        exceptionReason: null,
        responses: [{ questionId: "q-1", questionSnapshot: "Item 1", response: "YES" as const }],
        outcome: {
          ownerAvailable: true,
          mainIssue: null,
          supportRequired: null,
          orderDiscussed: null,
          confirmedOrderCommitment: null,
          paymentDiscussion: null,
          reportedPaymentAmountInr: null,
          followUpRequired: false,
          followUpDate: null,
          notes: "Spoofed image",
        },
        gps: { latitude: null, longitude: null, accuracyMeters: null, capturedAt: null },
        photo: {
          dataUrl: "data:image/jpeg;base64," + Buffer.from("not-an-image-at-all-xyz").toString("base64"),
          mimeType: "image/jpeg",
          captureSource: "file_upload",
          fileSizeBytes: 24,
          capturedAt: new Date().toISOString(),
        },
      })
    ).rejects.toThrow(/valid JPEG, PNG, or WebP/i);

    expect((await repoA.listVisits(manager)).length).toBe(beforeCount);
  });
});
