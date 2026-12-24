import fs from "fs";
import path from "path";
import crypto from "crypto";
import { buildDatasetFromRawCsv, type ProcessedDataset } from "@/modules/ingestion/pipeline";
import { computeBillingIntelligence } from "@/modules/billing/intelligence";
import { calculateOutletPriority } from "@/modules/prioritization/engine";
import { generateChecklist } from "@/modules/checklists/engine";
import { evaluateVisitEvidence, sha256Hex } from "@/modules/verification/evidence";
import { AppError } from "@/lib/api-response";
import { getMondayOfWeek } from "@/lib/format";
import { canAccessOutlet } from "@/infrastructure/auth/session";
import type {
  AppVisitRecord,
  AuditEvent,
  AuthSession,
  BeatPlan,
  BillingIntelligence,
  ChecklistDefinition,
  ChecklistResponse,
  FollowUpRecord,
  LegacyVisitRecord,
  Outlet,
  PrioritySnapshot,
  VisitOutcome,
} from "@/types/domain";

interface RuntimeState {
  visits: AppVisitRecord[];
  followUps: FollowUpRecord[];
  beatPlans: BeatPlan[];
  auditEvents: AuditEvent[];
  approvedLocations: Record<string, { latitude: number; longitude: number; approvedBy: string; approvedAt: string }>;
}

const RUNTIME_FILE = path.join(process.cwd(), ".beatiq-data", "runtime-state.json");
const PROCESSED_FILE = path.join(process.cwd(), "data", "processed", "dataset.json");

let cachedDataset: ProcessedDataset | null = null;

function loadDataset(): ProcessedDataset {
  if (cachedDataset) return cachedDataset;
  if (fs.existsSync(PROCESSED_FILE)) {
    cachedDataset = JSON.parse(fs.readFileSync(PROCESSED_FILE, "utf8")) as ProcessedDataset;
    return cachedDataset;
  }
  const built = buildDatasetFromRawCsv();
  try {
    fs.mkdirSync(path.dirname(PROCESSED_FILE), { recursive: true });
    fs.writeFileSync(PROCESSED_FILE, JSON.stringify(built), "utf8");
  } catch {
    // Read-only deployment filesystem fallback: keep in memory
  }
  cachedDataset = built;
  return built;
}

function loadRuntimeState(): RuntimeState {
  try {
    if (fs.existsSync(RUNTIME_FILE)) {
      return JSON.parse(fs.readFileSync(RUNTIME_FILE, "utf8")) as RuntimeState;
    }
  } catch {
    // Corrupt runtime file fallback
  }
  return {
    visits: [],
    followUps: [],
    beatPlans: [],
    auditEvents: [],
    approvedLocations: {},
  };
}

function saveRuntimeState(state: RuntimeState): void {
  try {
    fs.mkdirSync(path.dirname(RUNTIME_FILE), { recursive: true });
    fs.writeFileSync(RUNTIME_FILE, JSON.stringify(state, null, 2), "utf8");
  } catch {
    // Ignore write failure on ephemeral read-only environments
  }
}

export function getDataset(): ProcessedDataset {
  return loadDataset();
}

export function getAllTerritoryIds(): string[] {
  return loadDataset().territories.map((t) => t.id);
}

function getOutletWithOverrides(outlet: Outlet, runtime: RuntimeState): Outlet {
  const override = runtime.approvedLocations[outlet.externalOutletCode];
  if (!override) return outlet;
  return {
    ...outlet,
    latitude: override.latitude,
    longitude: override.longitude,
    coordinatesMissing: false,
  };
}

export interface OutletListItem {
  outlet: Outlet;
  billing: BillingIntelligence;
  priority: PrioritySnapshot;
  lastLegacyVisit: LegacyVisitRecord | null;
  lastAppVisit: AppVisitRecord | null;
  openFollowUpCount: number;
}

function buildOutletIndex(
  dataset: ProcessedDataset,
  runtime: RuntimeState
): {
  billingByOutlet: Map<string, BillingIntelligence>;
  lastLegacyByOutlet: Map<string, LegacyVisitRecord>;
  lastAppByOutlet: Map<string, AppVisitRecord>;
  followUpsByOutlet: Map<string, FollowUpRecord[]>;
} {
  const billingByOutlet = new Map<string, BillingIntelligence>();
  const rowsByCode = new Map<string, typeof dataset.billing>();
  for (const r of dataset.billing) {
    const arr = rowsByCode.get(r.outletCode) ?? [];
    arr.push(r);
    rowsByCode.set(r.outletCode, arr);
  }
  for (const o of dataset.outlets) {
    billingByOutlet.set(
      o.externalOutletCode,
      computeBillingIntelligence(
        o.externalOutletCode,
        rowsByCode.get(o.externalOutletCode) ?? [],
        dataset.availableBillingMonths
      )
    );
  }

  const lastLegacyByOutlet = new Map<string, LegacyVisitRecord>();
  for (const lv of dataset.legacyVisits) {
    const prev = lastLegacyByOutlet.get(lv.outletCode);
    if (!prev || (lv.visitDate ?? "") > (prev.visitDate ?? "")) {
      lastLegacyByOutlet.set(lv.outletCode, lv);
    }
  }

  const lastAppByOutlet = new Map<string, AppVisitRecord>();
  for (const av of runtime.visits) {
    const prev = lastAppByOutlet.get(av.outletCode);
    const avDate = av.submittedAt ?? av.createdAt;
    const prevDate = prev ? (prev.submittedAt ?? prev.createdAt) : "";
    if (!prev || avDate > prevDate) {
      lastAppByOutlet.set(av.outletCode, av);
    }
  }

  const followUpsByOutlet = new Map<string, FollowUpRecord[]>();
  for (const f of runtime.followUps) {
    const arr = followUpsByOutlet.get(f.outletCode) ?? [];
    arr.push(f);
    followUpsByOutlet.set(f.outletCode, arr);
  }

  return { billingByOutlet, lastLegacyByOutlet, lastAppByOutlet, followUpsByOutlet };
}

export function listAuthorizedOutlets(
  session: AuthSession,
  filters: {
    search?: string;
    territoryId?: string;
    outletType?: string;
    priorityTier?: string;
    trend?: string;
    sortBy?: "priority" | "billing" | "name";
    page?: number;
    pageSize?: number;
  } = {}
): { items: OutletListItem[]; total: number; page: number; pageSize: number; dataFreshnessMonth: string } {
  const dataset = loadDataset();
  const runtime = loadRuntimeState();
  const idx = buildOutletIndex(dataset, runtime);

  const searchLower = filters.search?.trim().toLowerCase() ?? "";

  let items: OutletListItem[] = dataset.outlets
    .filter((o) => canAccessOutlet(session, o))
    .map((rawOutlet) => {
      const outlet = getOutletWithOverrides(rawOutlet, runtime);
      const billing = idx.billingByOutlet.get(outlet.externalOutletCode)!;
      const lastLegacyVisit = idx.lastLegacyByOutlet.get(outlet.externalOutletCode) ?? null;
      const lastAppVisit = idx.lastAppByOutlet.get(outlet.externalOutletCode) ?? null;
      const outletFollowUps = idx.followUpsByOutlet.get(outlet.externalOutletCode) ?? [];
      const priority = calculateOutletPriority({
        outletCode: outlet.externalOutletCode,
        billing,
        lastLegacyVisitDate: lastLegacyVisit?.visitDate ?? null,
        lastVerifiedVisitDate: lastAppVisit?.submittedAt?.slice(0, 10) ?? null,
        openFollowUps: outletFollowUps,
        referenceDateIso: dataset.referenceDateIso,
      });
      return {
        outlet,
        billing,
        priority,
        lastLegacyVisit,
        lastAppVisit,
        openFollowUpCount: outletFollowUps.filter(
          (f) => f.status === "OPEN" || f.status === "IN_PROGRESS"
        ).length,
      };
    });

  if (searchLower) {
    items = items.filter(
      (i) =>
        i.outlet.displayName.toLowerCase().includes(searchLower) ||
        i.outlet.externalOutletCode.toLowerCase().includes(searchLower) ||
        i.outlet.territoryName.toLowerCase().includes(searchLower) ||
        i.outlet.ownerName.toLowerCase().includes(searchLower)
    );
  }
  if (filters.territoryId) {
    items = items.filter((i) => i.outlet.territoryId === filters.territoryId);
  }
  if (filters.outletType) {
    items = items.filter((i) => i.outlet.outletType === filters.outletType);
  }
  if (filters.priorityTier) {
    items = items.filter((i) => i.priority.priorityTier === filters.priorityTier);
  }
  if (filters.trend) {
    items = items.filter((i) => i.billing.trend === filters.trend);
  }

  const sortBy = filters.sortBy ?? "priority";
  items.sort((a, b) => {
    if (sortBy === "billing") {
      return b.billing.sixMonthTotalValue - a.billing.sixMonthTotalValue;
    }
    if (sortBy === "name") {
      return a.outlet.displayName.localeCompare(b.outlet.displayName);
    }
    return b.priority.priorityScore - a.priority.priorityScore;
  });

  const total = items.length;
  const pageSize = Math.min(100, Math.max(1, filters.pageSize ?? 25));
  const page = Math.max(1, filters.page ?? 1);
  const start = (page - 1) * pageSize;

  return {
    items: items.slice(start, start + pageSize),
    total,
    page,
    pageSize,
    dataFreshnessMonth: dataset.availableBillingMonths[dataset.availableBillingMonths.length - 1] ?? "2026-07",
  };
}

export function getOutletIntelligence(
  session: AuthSession,
  outletIdOrCode: string
): {
  outlet: Outlet;
  billing: BillingIntelligence;
  priority: PrioritySnapshot;
  checklist: ChecklistDefinition;
  legacyVisits: LegacyVisitRecord[];
  appVisits: AppVisitRecord[];
  followUps: FollowUpRecord[];
  sharedOutlets: Array<{ externalOutletCode: string; displayName: string; territoryName: string }>;
} {
  const dataset = loadDataset();
  const runtime = loadRuntimeState();
  const needle = outletIdOrCode.trim().toLowerCase();
  const rawOutlet = dataset.outlets.find(
    (o) =>
      o.id.toLowerCase() === needle ||
      o.externalOutletCode.toLowerCase() === needle
  );
  if (!rawOutlet) {
    throw new AppError("OUTLET_NOT_FOUND", "Outlet not found.", 404);
  }
  if (!canAccessOutlet(session, rawOutlet)) {
    throw new AppError("FORBIDDEN_TERRITORY", "You are not authorized to access this outlet.", 403);
  }

  const outlet = getOutletWithOverrides(rawOutlet, runtime);
  const billing = computeBillingIntelligence(
    outlet.externalOutletCode,
    dataset.billing,
    dataset.availableBillingMonths
  );
  const legacyVisits = dataset.legacyVisits
    .filter((v) => v.outletCode === outlet.externalOutletCode)
    .sort((a, b) => (b.visitDate ?? "").localeCompare(a.visitDate ?? ""));
  const appVisits = runtime.visits
    .filter((v) => v.outletCode === outlet.externalOutletCode)
    .sort((a, b) => (b.submittedAt ?? b.createdAt).localeCompare(a.submittedAt ?? a.createdAt));
  const followUps = runtime.followUps
    .filter((f) => f.outletCode === outlet.externalOutletCode)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

  const priority = calculateOutletPriority({
    outletCode: outlet.externalOutletCode,
    billing,
    lastLegacyVisitDate: legacyVisits[0]?.visitDate ?? null,
    lastVerifiedVisitDate: appVisits[0]?.submittedAt?.slice(0, 10) ?? null,
    openFollowUps: followUps,
    referenceDateIso: dataset.referenceDateIso,
  });

  const checklist = generateChecklist({
    outlet,
    billing,
    openFollowUps: followUps,
    referenceDateIso: dataset.referenceDateIso,
  });

  const sharedOutlets = outlet.sharedCoordinatesWith
    .map((code) => dataset.outlets.find((o) => o.externalOutletCode === code))
    .filter((o): o is Outlet => Boolean(o))
    .map((o) => ({
      externalOutletCode: o.externalOutletCode,
      displayName: o.displayName,
      territoryName: o.territoryName,
    }));

  return {
    outlet,
    billing,
    priority,
    checklist,
    legacyVisits: legacyVisits.slice(0, 20),
    appVisits,
    followUps,
    sharedOutlets,
  };
}

export interface FinalizeVisitPayload {
  visitId: string;
  outletCode: string;
  checklistVersion: string;
  checklistCondition: string;
  checklistTotalItems: number;
  clientCheckedInAt: string | null;
  clientCheckedOutAt: string | null;
  exceptionReason: string | null;
  overrideReason?: string | null;
  responses: ChecklistResponse[];
  outcome: VisitOutcome;
  gps: {
    latitude: number | null;
    longitude: number | null;
    accuracyMeters: number | null;
    capturedAt: string | null;
    proposedOutletLat?: number | null;
    proposedOutletLng?: number | null;
  };
  photo?: {
    dataUrl: string;
    mimeType: string;
    captureSource: "camera" | "file_upload";
    fileSizeBytes: number;
    clientHashSha256?: string;
    capturedAt: string | null;
  } | null;
}

export function finalizeVisitIdempotent(
  session: AuthSession,
  payload: FinalizeVisitPayload
): { visit: AppVisitRecord; followUpCreated: FollowUpRecord | null; idempotentReplay: boolean } {
  if (session.role !== "BDM" || !session.bdmId || !session.bdmCode) {
    throw new AppError("FORBIDDEN_ROLE", "Only BDMs can submit field visits.", 403);
  }
  const dataset = loadDataset();
  const runtime = loadRuntimeState();

  const rawOutlet = dataset.outlets.find(
    (o) => o.externalOutletCode.toLowerCase() === payload.outletCode.trim().toLowerCase()
  );
  if (!rawOutlet) {
    throw new AppError("OUTLET_NOT_FOUND", "Outlet not found.", 404);
  }
  if (!canAccessOutlet(session, rawOutlet)) {
    throw new AppError("FORBIDDEN_TERRITORY", "Not authorized to log visits for this outlet.", 403);
  }
  if (payload.responses.length > 5) {
    throw new AppError("CHECKLIST_LIMIT_EXCEEDED", "Checklist cannot exceed 5 items.", 400);
  }

  const fingerprintSource = JSON.stringify({
    outletCode: rawOutlet.externalOutletCode,
    bdmId: session.bdmId,
    responses: payload.responses,
    outcome: payload.outcome,
    exceptionReason: payload.exceptionReason,
  });
  const payloadFingerprint = sha256Hex(fingerprintSource);

  // Idempotency check
  const existing = runtime.visits.find((v) => v.id === payload.visitId);
  if (existing) {
    if (existing.bdmId !== session.bdmId) {
      throw new AppError("IDEMPOTENCY_CONFLICT", "Visit ID already belongs to another user.", 409);
    }
    if (existing.payloadFingerprint !== payloadFingerprint) {
      throw new AppError(
        "IDEMPOTENCY_PAYLOAD_MISMATCH",
        "Visit ID already finalized with different business content.",
        409
      );
    }
    return { visit: existing, followUpCreated: null, idempotentReplay: true };
  }

  const outlet = getOutletWithOverrides(rawOutlet, runtime);
  const serverReceivedAt = new Date().toISOString();

  let imageHashSha256: string | null = null;
  let duplicateOfVisitId: string | null = null;
  if (payload.photo?.dataUrl) {
    const base64Part = payload.photo.dataUrl.split(",")[1] ?? payload.photo.dataUrl;
    imageHashSha256 = sha256Hex(Buffer.from(base64Part, "base64"));
    const dup = runtime.visits.find((v) =>
      v.evidence.some((e) => e.imageHashSha256 === imageHashSha256 && v.id !== payload.visitId)
    );
    if (dup) duplicateOfVisitId = dup.id;
  }

  const hasOutcome =
    payload.outcome.notes.trim().length > 0 ||
    payload.outcome.mainIssue !== null ||
    Boolean(payload.outcome.confirmedOrderCommitment);

  const evalRes = evaluateVisitEvidence({
    outletLat: outlet.latitude,
    outletLng: outlet.longitude,
    capturedLat: payload.gps.latitude,
    capturedLng: payload.gps.longitude,
    gpsAccuracyMeters: payload.gps.accuracyMeters,
    hasPhoto: Boolean(payload.photo?.dataUrl),
    photoCaptureSource: payload.photo?.captureSource ?? "unavailable",
    imageHashSha256,
    duplicateOfVisitId,
    clientCapturedAt: payload.clientCheckedInAt ?? payload.gps.capturedAt,
    serverReceivedAt,
    checklistItemCount: Math.max(payload.checklistTotalItems, payload.responses.length),
    checklistCompletedCount: payload.responses.length,
    hasOutcomeNotesOrStructured: hasOutcome,
    exceptionReason: payload.exceptionReason,
  });

  const evidenceId = crypto.randomUUID();
  const storagePath = payload.photo?.dataUrl
    ? `visit-evidence/${session.bdmCode}/${payload.visitId}/storefront.jpg`
    : null;

  const visit: AppVisitRecord = {
    id: payload.visitId,
    outletId: outlet.id,
    outletCode: outlet.externalOutletCode,
    outletName: outlet.displayName,
    territoryId: outlet.territoryId,
    territoryName: outlet.territoryName,
    bdmId: session.bdmId,
    bdmCode: session.bdmCode,
    bdmName: session.name,
    workflowStatus: "SUBMITTED",
    verificationStatus: evalRes.verificationStatus,
    checklistVersion: payload.checklistVersion,
    checklistCondition: payload.checklistCondition,
    clientCheckedInAt: payload.clientCheckedInAt,
    clientCheckedOutAt: payload.clientCheckedOutAt ?? serverReceivedAt,
    serverReceivedAt,
    submittedAt: serverReceivedAt,
    exceptionReason: payload.exceptionReason,
    overrideReason: payload.overrideReason ?? null,
    payloadFingerprint,
    responses: payload.responses,
    outcome: payload.outcome,
    evidence: [
      {
        id: evidenceId,
        visitId: payload.visitId,
        evidenceType: payload.photo?.dataUrl ? "STOREFRONT_PHOTO" : "GPS_CHECKIN",
        captureSource: payload.photo?.captureSource ?? (payload.gps.latitude !== null ? "gps" : "unavailable"),
        storagePath,
        previewDataUrl: payload.photo?.dataUrl ?? null,
        mimeType: payload.photo?.mimeType ?? null,
        fileSizeBytes: payload.photo?.fileSizeBytes ?? null,
        latitude: payload.gps.latitude,
        longitude: payload.gps.longitude,
        gpsAccuracyMeters: payload.gps.accuracyMeters,
        outletDistanceMeters: evalRes.distanceMeters,
        proximityStatus: evalRes.proximityStatus,
        imageHashSha256,
        duplicateOfVisitId,
        capturedAt: payload.gps.capturedAt ?? payload.clientCheckedInAt,
        receivedAt: serverReceivedAt,
        proposedOutletLat: payload.gps.proposedOutletLat ?? null,
        proposedOutletLng: payload.gps.proposedOutletLng ?? null,
        signals: evalRes.signals,
      },
    ],
    signals: evalRes.signals,
    reviewDecision: null,
    createdAt: serverReceivedAt,
    updatedAt: serverReceivedAt,
  };

  runtime.visits.unshift(visit);

  // Create follow-up commitment if requested
  let followUpCreated: FollowUpRecord | null = null;
  if (payload.outcome.followUpRequired && payload.outcome.followUpDate) {
    followUpCreated = {
      id: crypto.randomUUID(),
      outletId: outlet.id,
      outletCode: outlet.externalOutletCode,
      outletName: outlet.displayName,
      territoryId: outlet.territoryId,
      visitId: visit.id,
      assignedBdmId: session.bdmId,
      assignedBdmCode: session.bdmCode,
      actionType: payload.outcome.confirmedOrderCommitment
        ? "ORDER_FOLLOW_UP"
        : payload.outcome.mainIssue === "PAYMENT_ISSUE"
          ? "PAYMENT_DISCUSSION"
          : "ISSUE_RESOLUTION",
      description:
        payload.outcome.confirmedOrderCommitment ||
        payload.outcome.supportRequired ||
        payload.outcome.notes ||
        `Follow up visit at ${outlet.displayName}`,
      dueDate: payload.outcome.followUpDate,
      status: "OPEN",
      outcomeNote: null,
      completedAt: null,
      createdAt: serverReceivedAt,
      updatedAt: serverReceivedAt,
    };
    runtime.followUps.unshift(followUpCreated);
  }

  runtime.auditEvents.unshift({
    id: crypto.randomUUID(),
    actorId: session.userId,
    actorName: session.name,
    actorRole: session.role,
    entityType: "VISIT",
    entityId: visit.id,
    action: "VISIT_SUBMITTED",
    metadata: {
      outletCode: outlet.externalOutletCode,
      verificationStatus: visit.verificationStatus,
      hasPhoto: Boolean(storagePath),
      duplicateDetected: Boolean(duplicateOfVisitId),
    },
    createdAt: serverReceivedAt,
  });

  saveRuntimeState(runtime);
  return { visit, followUpCreated, idempotentReplay: false };
}

export function listVisits(session: AuthSession, scope?: { outletCode?: string; status?: string }): AppVisitRecord[] {
  const runtime = loadRuntimeState();
  return runtime.visits.filter((v) => {
    const allowed =
      session.role === "MANAGER"
        ? session.permittedTerritoryIds.includes(v.territoryId)
        : v.bdmId === session.bdmId;
    if (!allowed) return false;
    if (scope?.outletCode && v.outletCode !== scope.outletCode) return false;
    if (scope?.status && v.verificationStatus !== scope.status) return false;
    return true;
  });
}

export function getVisitById(session: AuthSession, id: string): AppVisitRecord {
  const runtime = loadRuntimeState();
  const visit = runtime.visits.find((v) => v.id === id);
  if (!visit) throw new AppError("VISIT_NOT_FOUND", "Visit not found.", 404);
  const allowed =
    session.role === "MANAGER"
      ? session.permittedTerritoryIds.includes(visit.territoryId)
      : visit.bdmId === session.bdmId;
  if (!allowed) throw new AppError("FORBIDDEN", "Not authorized to view this visit.", 403);
  return visit;
}

export function listFollowUps(session: AuthSession): FollowUpRecord[] {
  const runtime = loadRuntimeState();
  return runtime.followUps
    .filter((f) =>
      session.role === "MANAGER"
        ? session.permittedTerritoryIds.includes(f.territoryId)
        : f.assignedBdmId === session.bdmId
    )
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}

export function updateFollowUp(
  session: AuthSession,
  id: string,
  patch: { status: FollowUpRecord["status"]; outcomeNote?: string }
): FollowUpRecord {
  const runtime = loadRuntimeState();
  const item = runtime.followUps.find((f) => f.id === id);
  if (!item) throw new AppError("FOLLOW_UP_NOT_FOUND", "Follow-up not found.", 404);
  const allowed =
    session.role === "MANAGER"
      ? session.permittedTerritoryIds.includes(item.territoryId)
      : item.assignedBdmId === session.bdmId;
  if (!allowed) throw new AppError("FORBIDDEN", "Not authorized to update this follow-up.", 403);

  const now = new Date().toISOString();
  item.status = patch.status;
  if (patch.outcomeNote !== undefined) item.outcomeNote = patch.outcomeNote;
  if (patch.status === "COMPLETED") item.completedAt = now;
  item.updatedAt = now;

  runtime.auditEvents.unshift({
    id: crypto.randomUUID(),
    actorId: session.userId,
    actorName: session.name,
    actorRole: session.role,
    entityType: "FOLLOW_UP",
    entityId: item.id,
    action: `FOLLOW_UP_${patch.status}`,
    metadata: { outletCode: item.outletCode },
    createdAt: now,
  });

  saveRuntimeState(runtime);
  return item;
}

export function getBeatPlan(session: AuthSession, weekStartDate = getMondayOfWeek()): BeatPlan {
  if (!session.bdmId) {
    throw new AppError("FORBIDDEN_ROLE", "Beat plans are scoped to BDMs.", 403);
  }
  const runtime = loadRuntimeState();
  const existing = runtime.beatPlans.find(
    (b) => b.bdmId === session.bdmId && b.weekStartDate === weekStartDate
  );
  if (existing) return existing;
  return {
    id: `bp-${session.bdmId}-${weekStartDate}`,
    bdmId: session.bdmId,
    weekStartDate,
    outletCodes: [],
    overrideReasons: {},
    updatedAt: new Date().toISOString(),
  };
}

export function saveBeatPlan(
  session: AuthSession,
  input: { weekStartDate: string; outletCodes: string[]; overrideReasons?: Record<string, string> }
): BeatPlan {
  if (!session.bdmId) {
    throw new AppError("FORBIDDEN_ROLE", "Beat plans are scoped to BDMs.", 403);
  }
  const dataset = loadDataset();
  const runtime = loadRuntimeState();

  // Verify every outlet belongs to authorized scope
  for (const code of input.outletCodes) {
    const o = dataset.outlets.find((x) => x.externalOutletCode === code);
    if (!o || !canAccessOutlet(session, o)) {
      throw new AppError("FORBIDDEN_TERRITORY", `Not authorized for outlet ${code}.`, 403);
    }
  }

  const now = new Date().toISOString();
  const uniqueCodes = [...new Set(input.outletCodes)];
  let existing = runtime.beatPlans.find(
    (b) => b.bdmId === session.bdmId && b.weekStartDate === input.weekStartDate
  );
  if (existing) {
    existing.outletCodes = uniqueCodes;
    existing.overrideReasons = input.overrideReasons ?? existing.overrideReasons;
    existing.updatedAt = now;
  } else {
    existing = {
      id: crypto.randomUUID(),
      bdmId: session.bdmId,
      weekStartDate: input.weekStartDate,
      outletCodes: uniqueCodes,
      overrideReasons: input.overrideReasons ?? {},
      updatedAt: now,
    };
    runtime.beatPlans.unshift(existing);
  }
  saveRuntimeState(runtime);
  return existing;
}

export function getManagerOverview(session: AuthSession) {
  if (session.role !== "MANAGER") {
    throw new AppError("FORBIDDEN_ROLE", "Manager access required.", 403);
  }
  const dataset = loadDataset();
  const runtime = loadRuntimeState();
  const idx = buildOutletIndex(dataset, runtime);
  const authorizedOutlets = dataset.outlets.filter((o) => canAccessOutlet(session, o));

  let highPriorityCount = 0;
  let highPriorityVisitedCount = 0;
  let decliningCount = 0;
  let noRecentBillingCount = 0;
  let missingCoordsCount = 0;
  let unvisitedCount = 0;

  const territoryStats = new Map<
    string,
    {
      territoryId: string;
      territoryName: string;
      bdmName: string;
      totalOutlets: number;
      activeLatestMonth: number;
      decliningCount: number;
      noRecentBilling: number;
      legacyVisits: number;
      newAppVisits: number;
      needsReview: number;
    }
  >();

  for (const rawOutlet of authorizedOutlets) {
    const o = getOutletWithOverrides(rawOutlet, runtime);
    const billing = idx.billingByOutlet.get(o.externalOutletCode)!;
    const lastLegacy = idx.lastLegacyByOutlet.get(o.externalOutletCode) ?? null;
    const lastApp = idx.lastAppByOutlet.get(o.externalOutletCode) ?? null;
    const fups = idx.followUpsByOutlet.get(o.externalOutletCode) ?? [];
    const priority = calculateOutletPriority({
      outletCode: o.externalOutletCode,
      billing,
      lastLegacyVisitDate: lastLegacy?.visitDate ?? null,
      lastVerifiedVisitDate: lastApp?.submittedAt?.slice(0, 10) ?? null,
      openFollowUps: fups,
      referenceDateIso: dataset.referenceDateIso,
    });

    if (priority.priorityTier === "HIGH") {
      highPriorityCount += 1;
      if (lastApp) highPriorityVisitedCount += 1;
    }
    if (billing.trend === "DECLINING") decliningCount += 1;
    if (billing.trend === "NO_RECENT_BILLING" || billing.trend === "NO_HISTORY") noRecentBillingCount += 1;
    if (o.coordinatesMissing) missingCoordsCount += 1;
    if (!lastLegacy && !lastApp) unvisitedCount += 1;

    const existingTerr = territoryStats.get(o.territoryId) ?? {
      territoryId: o.territoryId,
      territoryName: o.territoryName,
      bdmName: o.assignedBdmName ?? "Unassigned",
      totalOutlets: 0,
      activeLatestMonth: 0,
      decliningCount: 0,
      noRecentBilling: 0,
      legacyVisits: 0,
      newAppVisits: 0,
      needsReview: 0,
    };
    existingTerr.totalOutlets += 1;
    if ((billing.latestValue ?? 0) > 0) existingTerr.activeLatestMonth += 1;
    if (billing.trend === "DECLINING") existingTerr.decliningCount += 1;
    if (billing.trend === "NO_RECENT_BILLING" || billing.trend === "NO_HISTORY") existingTerr.noRecentBilling += 1;
    territoryStats.set(o.territoryId, existingTerr);
  }

  for (const lv of dataset.legacyVisits) {
    const o = dataset.outlets.find((x) => x.externalOutletCode === lv.outletCode);
    if (o && territoryStats.has(o.territoryId)) {
      territoryStats.get(o.territoryId)!.legacyVisits += 1;
    }
  }

  const newVisits = runtime.visits.filter((v) => session.permittedTerritoryIds.includes(v.territoryId));
  let needsReviewCount = 0;
  let commitmentsCount = 0;
  for (const nv of newVisits) {
    if (nv.verificationStatus === "NEEDS_REVIEW") needsReviewCount += 1;
    if (nv.outcome.confirmedOrderCommitment) commitmentsCount += 1;
    const t = territoryStats.get(nv.territoryId);
    if (t) {
      t.newAppVisits += 1;
      if (nv.verificationStatus === "NEEDS_REVIEW") t.needsReview += 1;
    }
  }

  const today = new Date().toISOString().slice(0, 10);
  const openFollowUps = runtime.followUps.filter(
    (f) => session.permittedTerritoryIds.includes(f.territoryId) && (f.status === "OPEN" || f.status === "IN_PROGRESS")
  );
  const overdueFollowUpsCount = openFollowUps.filter((f) => f.dueDate < today).length;

  const monthlyBillingSeries = dataset.availableBillingMonths.map((month) => ({
    month,
    activeOutlets: dataset.dataQuality.billing.monthlyActiveCounts[month] ?? 0,
    totalValueInr: dataset.dataQuality.billing.monthlyTotalValue[month] ?? 0,
    units: dataset.dataQuality.billing.monthlyUnits[month] ?? 0,
  }));

  return {
    dataFreshnessMonth: dataset.availableBillingMonths[dataset.availableBillingMonths.length - 1] ?? "2026-07",
    kpis: {
      totalOutlets: authorizedOutlets.length,
      highPriorityCount,
      highPriorityVisitedCount,
      decliningCount,
      noRecentBillingCount,
      missingCoordsCount,
      unvisitedCount,
      legacyVisitsTotal: dataset.legacyVisits.length,
      newlySubmittedVisits: newVisits.length,
      needsReviewCount,
      openFollowUpsCount: openFollowUps.length,
      overdueFollowUpsCount,
      commitmentsCount,
    },
    monthlyBillingSeries,
    territories: [...territoryStats.values()].sort((a, b) => b.totalOutlets - a.totalOutlets),
    dataQuality: dataset.dataQuality,
  };
}

export function reviewVisitException(
  session: AuthSession,
  visitId: string,
  input: {
    decision: "APPROVED" | "NEEDS_FOLLOW_UP" | "LOCATION_APPROVED" | "DISMISSED";
    notes: string;
  }
): AppVisitRecord {
  if (session.role !== "MANAGER") {
    throw new AppError("FORBIDDEN_ROLE", "Only managers can review exceptions.", 403);
  }
  const runtime = loadRuntimeState();
  const visit = runtime.visits.find((v) => v.id === visitId);
  if (!visit) throw new AppError("VISIT_NOT_FOUND", "Visit not found.", 404);
  if (!session.permittedTerritoryIds.includes(visit.territoryId)) {
    throw new AppError("FORBIDDEN_TERRITORY", "Not authorized for this territory.", 403);
  }

  const now = new Date().toISOString();
  visit.reviewDecision = {
    reviewedBy: session.userId,
    reviewedByName: session.name,
    reviewedAt: now,
    decision: input.decision,
    notes: input.notes,
  };
  visit.verificationStatus = input.decision === "NEEDS_FOLLOW_UP" ? "NEEDS_REVIEW" : "REVIEWED";
  visit.updatedAt = now;

  // If manager approves proposed master coordinates, persist them
  if (input.decision === "LOCATION_APPROVED") {
    const evWithProposal = visit.evidence.find(
      (e) => e.proposedOutletLat != null && e.proposedOutletLng != null
    );
    if (
      evWithProposal &&
      evWithProposal.proposedOutletLat != null &&
      evWithProposal.proposedOutletLng != null
    ) {
      runtime.approvedLocations[visit.outletCode] = {
        latitude: evWithProposal.proposedOutletLat,
        longitude: evWithProposal.proposedOutletLng,
        approvedBy: session.name,
        approvedAt: now,
      };
    }
  }

  runtime.auditEvents.unshift({
    id: crypto.randomUUID(),
    actorId: session.userId,
    actorName: session.name,
    actorRole: session.role,
    entityType: "VISIT",
    entityId: visit.id,
    action: `EXCEPTION_${input.decision}`,
    metadata: { outletCode: visit.outletCode, notes: input.notes },
    createdAt: now,
  });

  saveRuntimeState(runtime);
  return visit;
}
