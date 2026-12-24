import crypto from "crypto";
import { EVIDENCE_CONFIG } from "@/config/business-rules";
import { assessGpsProximity } from "@/lib/geo";
import type {
  EvidenceSignal,
  VisitVerificationStatus,
} from "@/types/domain";

export interface EvidenceEvaluationInput {
  outletLat: number | null;
  outletLng: number | null;
  capturedLat: number | null;
  capturedLng: number | null;
  gpsAccuracyMeters: number | null;
  hasPhoto: boolean;
  photoCaptureSource: "camera" | "file_upload" | "unavailable";
  imageHashSha256: string | null;
  duplicateOfVisitId: string | null;
  clientCapturedAt: string | null;
  serverReceivedAt: string;
  checklistItemCount: number;
  checklistCompletedCount: number;
  hasOutcomeNotesOrStructured: boolean;
  exceptionReason: string | null;
  radiusMeters?: number;
  driftToleranceMinutes?: number;
}

export interface EvidenceEvaluationResult {
  verificationStatus: VisitVerificationStatus;
  distanceMeters: number | null;
  proximityStatus: EvidenceSignal["status"];
  signals: EvidenceSignal[];
}

export function sha256Hex(buffer: Buffer | string): string {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

/**
 * Evaluates multi-signal visit evidence transparently without arbitrary fraud claims.
 * Returns individual signals plus an honest categorical verification status.
 */
export function evaluateVisitEvidence(input: EvidenceEvaluationInput): EvidenceEvaluationResult {
  const radius = input.radiusMeters ?? EVIDENCE_CONFIG.proximityRadiusMeters;
  const driftTolerance = input.driftToleranceMinutes ?? EVIDENCE_CONFIG.timestampDriftToleranceMinutes;
  const signals: EvidenceSignal[] = [];

  // 1. GPS proximity (with uncertainty)
  const prox = assessGpsProximity({
    outletLat: input.outletLat,
    outletLng: input.outletLng,
    capturedLat: input.capturedLat,
    capturedLng: input.capturedLng,
    accuracyMeters: input.gpsAccuracyMeters,
    radiusMeters: radius,
  });
  signals.push({
    signal: "GPS proximity",
    status: prox.status,
    summary: prox.explanation,
  });

  // 2. GPS accuracy
  if (input.capturedLat !== null && input.capturedLng !== null) {
    if (input.gpsAccuracyMeters === null) {
      signals.push({
        signal: "GPS accuracy",
        status: "LIMITED",
        summary: "Device did not report GPS accuracy.",
      });
    } else if (input.gpsAccuracyMeters > EVIDENCE_CONFIG.poorAccuracyThresholdMeters) {
      signals.push({
        signal: "GPS accuracy",
        status: "UNCERTAIN",
        summary: `Low accuracy (±${Math.round(input.gpsAccuracyMeters)}m); manual visual check helpful.`,
      });
    } else {
      signals.push({
        signal: "GPS accuracy",
        status: "CONSISTENT",
        summary: `Good reported accuracy (±${Math.round(input.gpsAccuracyMeters)}m).`,
      });
    }
  }

  // 3. Storefront photograph
  if (input.hasPhoto) {
    const srcLabel =
      input.photoCaptureSource === "camera"
        ? "Direct camera capture"
        : "Uploaded image (non-camera fallback)";
    signals.push({
      signal: "Storefront photograph",
      status: input.photoCaptureSource === "camera" ? "CONSISTENT" : "LIMITED",
      summary: `${srcLabel} stored privately.`,
    });
  } else {
    signals.push({
      signal: "Storefront photograph",
      status: "FLAGGED",
      summary: "No storefront photo attached.",
    });
  }

  // 4. Exact duplicate image detection
  if (input.hasPhoto && input.imageHashSha256) {
    if (input.duplicateOfVisitId) {
      signals.push({
        signal: "Duplicate image check",
        status: "FLAGGED",
        summary: `Exact SHA-256 match with visit ${input.duplicateOfVisitId.slice(0, 8)} — flagged for manager review (not proof of fraud).`,
      });
    } else {
      signals.push({
        signal: "Duplicate image check",
        status: "CONSISTENT",
        summary: "No exact duplicate SHA-256 hash found across existing visits.",
      });
    }
  }

  // 5. Timestamp integrity (client capture vs server receipt)
  if (input.clientCapturedAt) {
    const clientMs = new Date(input.clientCapturedAt).getTime();
    const serverMs = new Date(input.serverReceivedAt).getTime();
    if (!Number.isNaN(clientMs) && !Number.isNaN(serverMs)) {
      const diffMins = Math.round((serverMs - clientMs) / 60_000);
      if (diffMins < -10) {
        signals.push({
          signal: "Timestamp integrity",
          status: "FLAGGED",
          summary: `Client timestamp is ${Math.abs(diffMins)} min ahead of server clock.`,
        });
      } else if (diffMins > driftTolerance) {
        signals.push({
          signal: "Timestamp integrity",
          status: "LIMITED",
          summary: `Received ${diffMins} min after client capture (consistent with offline sync; server time is receipt time only).`,
        });
      } else {
        signals.push({
          signal: "Timestamp integrity",
          status: "CONSISTENT",
          summary: "Client capture and server receipt timestamps align.",
        });
      }
    }
  }

  // 6. Checklist & Outcome completeness
  const checklistComplete =
    input.checklistItemCount > 0 && input.checklistCompletedCount >= input.checklistItemCount;
  signals.push({
    signal: "Conversation checklist",
    status: checklistComplete ? "CONSISTENT" : "LIMITED",
    summary: `${input.checklistCompletedCount}/${input.checklistItemCount} items answered.`,
  });

  signals.push({
    signal: "Outcome recorded",
    status: input.hasOutcomeNotesOrStructured ? "CONSISTENT" : "LIMITED",
    summary: input.hasOutcomeNotesOrStructured
      ? "Structured outcome or note captured."
      : "No outcome note recorded.",
  });

  // Determine overall categorical verification status
  const hasFlagged = signals.some((s) => s.status === "FLAGGED") || Boolean(input.exceptionReason);
  const hasUncertainOrLimited = signals.some(
    (s) => s.status === "UNCERTAIN" || s.status === "LIMITED" || s.status === "UNAVAILABLE"
  );

  let verificationStatus: VisitVerificationStatus;
  if (hasFlagged) verificationStatus = "NEEDS_REVIEW";
  else if (hasUncertainOrLimited) verificationStatus = "EVIDENCE_LIMITED";
  else verificationStatus = "EVIDENCE_CONSISTENT";

  return {
    verificationStatus,
    distanceMeters: prox.distanceMeters,
    proximityStatus: prox.status,
    signals,
  };
}
