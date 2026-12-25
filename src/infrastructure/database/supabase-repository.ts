import crypto from "crypto";
import { AppError } from "@/lib/api-response";
import { getMondayOfWeek } from "@/lib/format";
import {
  buildEvidenceStoragePath,
  validateAndHashImageUpload,
} from "@/lib/image-validation";
import { computeBillingIntelligence } from "@/modules/billing/intelligence";
import { generateChecklist } from "@/modules/checklists/engine";
import { calculateOutletPriority } from "@/modules/prioritization/engine";
import { evaluateVisitEvidence, sha256Hex } from "@/modules/verification/evidence";
import { canAccessOutlet } from "@/infrastructure/auth/session";
import { createUserSupabaseClient } from "@/infrastructure/auth/supabase-client";
import { createAdminSupabaseClient } from "@/infrastructure/auth/supabase-admin";
import type {
  BeatIqRepository,
  FinalizeVisitPayload,
  FinalizeVisitResult,
  HealthInfo,
  ManagerOverviewResult,
  OutletIntelligenceResult,
  OutletListFilters,
  OutletListItem,
  OutletListResult,
} from "@/infrastructure/database/repository";
import type {
  AppVisitRecord,
  AuthSession,
  BeatPlan,
  BillingIntelligence,
  ChecklistResponse,
  DataQualitySummary,
  EvidenceSignal,
  FollowUpRecord,
  LegacyVisitRecord,
  MonthlyBillingRecord,
  Outlet,
  VisitEvidence,
  VisitOutcome,
} from "@/types/domain";
import { getDataset } from "@/infrastructure/database/local-repository";

const EVIDENCE_BUCKET = "visit-evidence";
const SIGNED_URL_TTL_SECONDS = 300; // 5 minutes

interface DbOutletRow {
  id: string;
  external_outlet_code: string;
  name: string;
  raw_name: string;
  outlet_type: Outlet["outletType"];
  territory_id: string;
  raw_town: string;
  owner_name: string;
  phone: string | null;
  raw_phone: string;
  onboarded_date: string | null;
  raw_onboarded: string;
  credit_days: number | null;
  credit_type: Outlet["creditType"];
  raw_credit_terms: string;
  latitude: number | null;
  longitude: number | null;
  normalized_status: Outlet["normalizedStatus"];
  raw_status: string;
  territories?: { name: string } | Array<{ name: string }> | null;
  outlet_assignments?: Array<{
    bdm_id: string;
    assignment_source: Outlet["assignmentSource"];
    bdms?: { external_bdm_code: string; name: string } | Array<{ external_bdm_code: string; name: string }> | null;
  }> | null;
}

function mapDbOutlet(row: DbOutletRow, sharedByCode: Map<string, string[]>): Outlet {
  const terrRel = row.territories;
  const territoryName = Array.isArray(terrRel)
    ? (terrRel[0]?.name ?? "Unknown")
    : (terrRel?.name ?? "Unknown");
  const assign = row.outlet_assignments?.[0] ?? null;
  const bdmRel = assign?.bdms;
  const bdmObj = Array.isArray(bdmRel) ? (bdmRel[0] ?? null) : (bdmRel ?? null);
  const lat = row.latitude === null ? null : Number(row.latitude);
  const lng = row.longitude === null ? null : Number(row.longitude);

  return {
    id: row.id,
    externalOutletCode: row.external_outlet_code,
    name: row.name,
    displayName: row.name || row.external_outlet_code,
    rawName: row.raw_name,
    outletType: row.outlet_type,
    territoryId: row.territory_id,
    territoryName,
    rawTown: row.raw_town,
    ownerName: row.owner_name,
    phone: row.phone,
    rawPhone: row.raw_phone,
    phoneInvalid: row.raw_phone.trim() === "0",
    onboardedDate: row.onboarded_date,
    rawOnboarded: row.raw_onboarded,
    creditDays: row.credit_days,
    creditType: row.credit_type,
    rawCreditDays: row.raw_credit_terms,
    latitude: lat,
    longitude: lng,
    coordinatesMissing: lat === null || lng === null,
    sharedCoordinatesWith: sharedByCode.get(row.external_outlet_code) ?? [],
    normalizedStatus: row.normalized_status,
    rawStatus: row.raw_status,
    assignedBdmId: assign?.bdm_id ?? null,
    assignedBdmCode: bdmObj?.external_bdm_code ?? null,
    assignedBdmName: bdmObj?.name ?? null,
    assignmentSource: assign?.assignment_source ?? "territory_default",
    territoryMismatchFlag: false,
    missingNameFlag: !row.raw_name.trim(),
  };
}

function computeSharedCoordsMap(rows: DbOutletRow[]): Map<string, string[]> {
  const byKey = new Map<string, string[]>();
  for (const r of rows) {
    if (r.latitude === null || r.longitude === null) continue;
    const key = `${Number(r.latitude).toFixed(6)},${Number(r.longitude).toFixed(6)}`;
    const list = byKey.get(key) ?? [];
    list.push(r.external_outlet_code);
    byKey.set(key, list);
  }
  const shared = new Map<string, string[]>();
  for (const codes of byKey.values()) {
    if (codes.length > 1) {
      for (const c of codes) {
        shared.set(c, codes.filter((x) => x !== c));
      }
    }
  }
  return shared;
}

function mapRpcError(err: { code?: string; message?: string }): AppError {
  const msg = err.message ?? "Database operation failed.";
  if (msg.includes("IDEMPOTENCY_PAYLOAD_MISMATCH")) {
    return new AppError("IDEMPOTENCY_PAYLOAD_MISMATCH", msg, 409);
  }
  if (msg.includes("IDEMPOTENCY_CONFLICT")) {
    return new AppError("IDEMPOTENCY_CONFLICT", msg, 409);
  }
  if (msg.includes("FORBIDDEN_TERRITORY")) {
    return new AppError("FORBIDDEN_TERRITORY", msg, 403);
  }
  if (msg.includes("FORBIDDEN_ROLE")) {
    return new AppError("FORBIDDEN_ROLE", msg, 403);
  }
  if (msg.includes("CHECKLIST_LIMIT_EXCEEDED")) {
    return new AppError("CHECKLIST_LIMIT_EXCEEDED", msg, 400);
  }
  if (msg.includes("VISIT_NOT_FOUND")) {
    return new AppError("VISIT_NOT_FOUND", msg, 404);
  }
  return new AppError("DATABASE_ERROR", "Database request failed.", 500, { code: err.code });
}

interface DbVisitRow {
  id: string;
  outlet_id: string;
  bdm_id: string;
  workflow_status: AppVisitRecord["workflowStatus"];
  verification_status: AppVisitRecord["verificationStatus"];
  checklist_version: string;
  checklist_condition: string;
  client_checked_in_at: string | null;
  client_checked_out_at: string | null;
  server_received_at: string;
  submitted_at: string | null;
  outcome: VisitOutcome;
  exception_reason: string | null;
  override_reason: string | null;
  payload_fingerprint: string;
  signals: EvidenceSignal[];
  review_decision: AppVisitRecord["reviewDecision"];
  created_at: string;
  updated_at: string;
  outlets?: {
    external_outlet_code: string;
    name: string;
    territory_id: string;
    territories?: { name: string } | Array<{ name: string }> | null;
  } | null;
  bdms?: { external_bdm_code: string; name: string } | null;
  visit_evidence?: Array<{
    id: string;
    visit_id: string;
    evidence_type: VisitEvidence["evidenceType"];
    capture_source: VisitEvidence["captureSource"];
    storage_path: string | null;
    mime_type: string | null;
    file_size_bytes: number | null;
    latitude: number | null;
    longitude: number | null;
    gps_accuracy_meters: number | null;
    outlet_distance_meters: number | null;
    image_hash_sha256: string | null;
    duplicate_of_visit_id: string | null;
    captured_at: string | null;
    received_at: string;
    proposed_outlet_lat: number | null;
    proposed_outlet_lng: number | null;
    verification_result: { proximityStatus?: VisitEvidence["proximityStatus"]; signals?: EvidenceSignal[] } | null;
  }>;
  visit_responses?: Array<{
    question_id: string;
    question_snapshot: string;
    response: ChecklistResponse["response"];
    note: string | null;
    reason_category: ChecklistResponse["reasonCategory"] | null;
  }>;
}

export class SupabaseRepository implements BeatIqRepository {
  private async signEvidenceUrl(storagePath: string | null): Promise<string | null> {
    if (!storagePath) return null;
    try {
      const admin = createAdminSupabaseClient();
      const { data, error } = await admin.storage
        .from(EVIDENCE_BUCKET)
        .createSignedUrl(storagePath, SIGNED_URL_TTL_SECONDS);
      if (error || !data?.signedUrl) return null;
      return data.signedUrl;
    } catch {
      return null;
    }
  }

  private async mapVisitRow(row: DbVisitRow): Promise<AppVisitRecord> {
    const o = row.outlets;
    const terrRel = o?.territories;
    const terrName = Array.isArray(terrRel)
      ? (terrRel[0]?.name ?? "Unknown")
      : (terrRel?.name ?? "Unknown");

    const evidence: VisitEvidence[] = await Promise.all(
      (row.visit_evidence ?? []).map(async (ev) => ({
        id: ev.id,
        visitId: ev.visit_id,
        evidenceType: ev.evidence_type,
        captureSource: ev.capture_source,
        storagePath: ev.storage_path,
        previewDataUrl: await this.signEvidenceUrl(ev.storage_path),
        mimeType: ev.mime_type,
        fileSizeBytes: ev.file_size_bytes,
        latitude: ev.latitude === null ? null : Number(ev.latitude),
        longitude: ev.longitude === null ? null : Number(ev.longitude),
        gpsAccuracyMeters: ev.gps_accuracy_meters === null ? null : Number(ev.gps_accuracy_meters),
        outletDistanceMeters: ev.outlet_distance_meters === null ? null : Number(ev.outlet_distance_meters),
        proximityStatus: ev.verification_result?.proximityStatus ?? "UNAVAILABLE",
        imageHashSha256: ev.image_hash_sha256,
        duplicateOfVisitId: ev.duplicate_of_visit_id,
        capturedAt: ev.captured_at,
        receivedAt: ev.received_at,
        proposedOutletLat: ev.proposed_outlet_lat === null ? null : Number(ev.proposed_outlet_lat),
        proposedOutletLng: ev.proposed_outlet_lng === null ? null : Number(ev.proposed_outlet_lng),
        signals: ev.verification_result?.signals ?? [],
      }))
    );

    const responses: ChecklistResponse[] = (row.visit_responses ?? []).map((r) => ({
      questionId: r.question_id,
      questionSnapshot: r.question_snapshot,
      response: r.response,
      note: r.note ?? undefined,
      reasonCategory: r.reason_category ?? undefined,
    }));

    return {
      id: row.id,
      outletId: row.outlet_id,
      outletCode: o?.external_outlet_code ?? "",
      outletName: o?.name ?? "",
      territoryId: o?.territory_id ?? "",
      territoryName: terrName,
      bdmId: row.bdm_id,
      bdmCode: row.bdms?.external_bdm_code ?? "",
      bdmName: row.bdms?.name ?? "",
      workflowStatus: row.workflow_status,
      verificationStatus: row.verification_status,
      checklistVersion: row.checklist_version,
      checklistCondition: row.checklist_condition,
      clientCheckedInAt: row.client_checked_in_at,
      clientCheckedOutAt: row.client_checked_out_at,
      serverReceivedAt: row.server_received_at,
      submittedAt: row.submitted_at,
      exceptionReason: row.exception_reason,
      overrideReason: row.override_reason,
      payloadFingerprint: row.payload_fingerprint,
      responses,
      outcome: row.outcome,
      evidence,
      signals: row.signals ?? [],
      reviewDecision: row.review_decision,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  async getHealthInfo(): Promise<HealthInfo> {
    const admin = createAdminSupabaseClient();
    const [terr, bdms, outlets, billing, legacy, latestMonth] = await Promise.all([
      admin.from("territories").select("*", { count: "exact", head: true }),
      admin.from("bdms").select("*", { count: "exact", head: true }),
      admin.from("outlets").select("*", { count: "exact", head: true }),
      admin.from("monthly_billing").select("*", { count: "exact", head: true }),
      admin.from("legacy_visits").select("*", { count: "exact", head: true }),
      admin
        .from("monthly_billing")
        .select("billing_month")
        .order("billing_month", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);
    if (outlets.error) {
      throw new AppError("DATABASE_UNAVAILABLE", "Supabase database health check failed.", 503);
    }
    return {
      mode: "supabase_postgresql",
      dataFreshnessMonth: latestMonth.data?.billing_month ?? "2026-07",
      counts: {
        territories: terr.count ?? 0,
        bdms: bdms.count ?? 0,
        outlets: outlets.count ?? 0,
        billingRows: billing.count ?? 0,
        legacyVisits: legacy.count ?? 0,
      },
    };
  }

  async getAllTerritoryIds(): Promise<string[]> {
    const supabase = await createUserSupabaseClient();
    const { data, error } = await supabase.from("territories").select("id");
    if (error) throw mapRpcError(error);
    return (data ?? []).map((t) => t.id);
  }

  async listAuthorizedOutlets(
    session: AuthSession,
    filters: OutletListFilters = {}
  ): Promise<OutletListResult> {
    const supabase = await createUserSupabaseClient();
    const { data: outletRows, error: outletErr } = await supabase
      .from("outlets")
      .select(
        "*, territories(name), outlet_assignments(bdm_id, assignment_source, bdms(external_bdm_code, name))"
      );
    if (outletErr) throw mapRpcError(outletErr);

    const typedRows = (outletRows ?? []) as DbOutletRow[];
    const sharedByCode = computeSharedCoordsMap(typedRows);
    const outlets = typedRows.map((r) => mapDbOutlet(r, sharedByCode));
    const outletIds = outlets.map((o) => o.id);
    if (outletIds.length === 0) {
      return {
        items: [],
        total: 0,
        page: 1,
        pageSize: filters.pageSize ?? 25,
        dataFreshnessMonth: "2026-07",
      };
    }

    const [billingRes, legacyRes, appVisitsRes, followUpsRes] = await Promise.all([
      supabase
        .from("monthly_billing")
        .select("outlet_id, billing_month, billing_amount, units")
        .in("outlet_id", outletIds),
      supabase
        .from("legacy_visits")
        .select("id, external_visit_id, outlet_id, bdm_id, recorded_visit_date, raw_visit_date, date_ambiguous, check_in_time, duration_mins, purpose, remarks, anomalies, bdms(external_bdm_code, name)")
        .in("outlet_id", outletIds)
        .order("recorded_visit_date", { ascending: false }),
      supabase
        .from("visits")
        .select("id, outlet_id, submitted_at, created_at, verification_status")
        .in("outlet_id", outletIds)
        .order("submitted_at", { ascending: false }),
      supabase
        .from("follow_ups")
        .select("*")
        .in("outlet_id", outletIds),
    ]);

    if (billingRes.error) throw mapRpcError(billingRes.error);
    if (legacyRes.error) throw mapRpcError(legacyRes.error);
    if (appVisitsRes.error) throw mapRpcError(appVisitsRes.error);
    if (followUpsRes.error) throw mapRpcError(followUpsRes.error);

    const monthsSet = new Set<string>();
    const billingByOutletId = new Map<string, MonthlyBillingRecord[]>();
    const codeById = new Map<string, string>(outlets.map((o) => [o.id, o.externalOutletCode]));

    for (const b of billingRes.data ?? []) {
      monthsSet.add(b.billing_month);
      const code = codeById.get(b.outlet_id) ?? "";
      const val = Number(b.billing_amount);
      const rec: MonthlyBillingRecord = {
        outletCode: code,
        month: b.billing_month,
        units: b.units,
        value: val,
        isConfirmedZero: val === 0 && b.units === 0,
      };
      const arr = billingByOutletId.get(b.outlet_id) ?? [];
      arr.push(rec);
      billingByOutletId.set(b.outlet_id, arr);
    }

    const availableMonths = [...monthsSet].sort();
    const dataFreshnessMonth = availableMonths[availableMonths.length - 1] ?? "2026-07";
    const referenceDateIso = `${dataFreshnessMonth}-31`;

    const lastLegacyByOutletId = new Map<string, LegacyVisitRecord>();
    for (const lv of legacyRes.data ?? []) {
      if (lastLegacyByOutletId.has(lv.outlet_id)) continue;
      const bdmRel = lv.bdms as { external_bdm_code?: string; name?: string } | Array<{ external_bdm_code?: string; name?: string }> | null;
      const bdm = Array.isArray(bdmRel) ? bdmRel[0] : bdmRel;
      lastLegacyByOutletId.set(lv.outlet_id, {
        id: lv.id,
        externalVisitId: lv.external_visit_id,
        bdmCode: bdm?.external_bdm_code ?? "",
        bdmName: bdm?.name ?? "",
        outletCode: codeById.get(lv.outlet_id) ?? "",
        outletName: null,
        visitDate: lv.recorded_visit_date,
        rawVisitDate: lv.raw_visit_date,
        dateAmbiguous: lv.date_ambiguous,
        checkIn: lv.check_in_time,
        durationMins: lv.duration_mins,
        purpose: lv.purpose,
        rawPurpose: lv.purpose ?? "",
        remarks: lv.remarks,
        sourceType: "legacy_unverified",
        anomalies: Array.isArray(lv.anomalies) ? lv.anomalies : [],
      });
    }

    const lastAppDateByOutletId = new Map<string, { submittedAt: string | null; verificationStatus: AppVisitRecord["verificationStatus"] }>();
    for (const av of appVisitsRes.data ?? []) {
      if (!lastAppDateByOutletId.has(av.outlet_id)) {
        lastAppDateByOutletId.set(av.outlet_id, {
          submittedAt: av.submitted_at ?? av.created_at,
          verificationStatus: av.verification_status as AppVisitRecord["verificationStatus"],
        });
      }
    }

    const followUpsByOutletId = new Map<string, FollowUpRecord[]>();
    for (const f of followUpsRes.data ?? []) {
      const fu: FollowUpRecord = {
        id: f.id,
        outletId: f.outlet_id,
        outletCode: codeById.get(f.outlet_id) ?? "",
        outletName: "",
        territoryId: "",
        visitId: f.visit_id,
        assignedBdmId: f.assigned_bdm_id,
        assignedBdmCode: "",
        actionType: f.action_type,
        description: f.description,
        dueDate: f.due_date,
        status: f.status,
        outcomeNote: f.outcome_note,
        completedAt: f.completed_at,
        createdAt: f.created_at,
        updatedAt: f.updated_at,
      };
      const arr = followUpsByOutletId.get(f.outlet_id) ?? [];
      arr.push(fu);
      followUpsByOutletId.set(f.outlet_id, arr);
    }

    const searchLower = filters.search?.trim().toLowerCase() ?? "";
    let items: OutletListItem[] = outlets
      .filter((o) => canAccessOutlet(session, o))
      .map((outlet) => {
        const billing: BillingIntelligence = computeBillingIntelligence(
          outlet.externalOutletCode,
          billingByOutletId.get(outlet.id) ?? [],
          availableMonths
        );
        const lastLegacyVisit = lastLegacyByOutletId.get(outlet.id) ?? null;
        const lastAppMeta = lastAppDateByOutletId.get(outlet.id) ?? null;
        const fups = followUpsByOutletId.get(outlet.id) ?? [];
        const priority = calculateOutletPriority({
          outletCode: outlet.externalOutletCode,
          billing,
          lastLegacyVisitDate: lastLegacyVisit?.visitDate ?? null,
          lastVerifiedVisitDate: lastAppMeta?.submittedAt?.slice(0, 10) ?? null,
          openFollowUps: fups,
          referenceDateIso,
        });
        return {
          outlet,
          billing,
          priority,
          lastLegacyVisit,
          lastAppVisit: null,
          openFollowUpCount: fups.filter(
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
    if (filters.territoryId) items = items.filter((i) => i.outlet.territoryId === filters.territoryId);
    if (filters.outletType) items = items.filter((i) => i.outlet.outletType === filters.outletType);
    if (filters.priorityTier) items = items.filter((i) => i.priority.priorityTier === filters.priorityTier);
    if (filters.trend) items = items.filter((i) => i.billing.trend === filters.trend);

    const sortBy = filters.sortBy ?? "priority";
    items.sort((a, b) => {
      if (sortBy === "billing") return b.billing.sixMonthTotalValue - a.billing.sixMonthTotalValue;
      if (sortBy === "name") return a.outlet.displayName.localeCompare(b.outlet.displayName);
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
      dataFreshnessMonth,
    };
  }

  async getOutletIntelligence(
    session: AuthSession,
    outletIdOrCode: string
  ): Promise<OutletIntelligenceResult> {
    const supabase = await createUserSupabaseClient();
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(outletIdOrCode);
    const query = supabase
      .from("outlets")
      .select(
        "*, territories(name), outlet_assignments(bdm_id, assignment_source, bdms(external_bdm_code, name))"
      );
    const { data: raw, error } = isUuid
      ? await query.eq("id", outletIdOrCode).maybeSingle()
      : await query.ilike("external_outlet_code", outletIdOrCode.trim()).maybeSingle();

    if (error) throw mapRpcError(error);
    if (!raw) throw new AppError("OUTLET_NOT_FOUND", "Outlet not found.", 404);

    const row = raw as DbOutletRow;
    let sharedOutlets: OutletIntelligenceResult["sharedOutlets"] = [];
    const sharedByCode = new Map<string, string[]>();
    if (row.latitude !== null && row.longitude !== null) {
      const { data: peers } = await supabase
        .from("outlets")
        .select("external_outlet_code, name, territories(name)")
        .eq("latitude", row.latitude)
        .eq("longitude", row.longitude)
        .neq("id", row.id);
      if (peers && peers.length > 0) {
        sharedByCode.set(row.external_outlet_code, peers.map((p) => p.external_outlet_code));
        sharedOutlets = peers.map((p) => {
          const t = p.territories as { name?: string } | Array<{ name?: string }> | null;
          return {
            externalOutletCode: p.external_outlet_code,
            displayName: p.name,
            territoryName: Array.isArray(t) ? (t[0]?.name ?? "Unknown") : (t?.name ?? "Unknown"),
          };
        });
      }
    }

    const outlet = mapDbOutlet(row, sharedByCode);
    if (!canAccessOutlet(session, outlet)) {
      throw new AppError("FORBIDDEN_TERRITORY", "You are not authorized to access this outlet.", 403);
    }

    const [monthsRes, billingRes, legacyRes, visitsRes, followUpsRes] = await Promise.all([
      supabase.from("monthly_billing").select("billing_month").order("billing_month"),
      supabase
        .from("monthly_billing")
        .select("billing_month, billing_amount, units")
        .eq("outlet_id", outlet.id),
      supabase
        .from("legacy_visits")
        .select("*, bdms(external_bdm_code, name)")
        .eq("outlet_id", outlet.id)
        .order("recorded_visit_date", { ascending: false })
        .limit(20),
      supabase
        .from("visits")
        .select("*, outlets(external_outlet_code, name, territory_id, territories(name)), bdms(external_bdm_code, name), visit_evidence(*), visit_responses(*)")
        .eq("outlet_id", outlet.id)
        .order("submitted_at", { ascending: false }),
      supabase
        .from("follow_ups")
        .select("*")
        .eq("outlet_id", outlet.id)
        .order("due_date", { ascending: true }),
    ]);

    const availableMonths = [...new Set((monthsRes.data ?? []).map((m) => m.billing_month))].sort();
    const billingRecords: MonthlyBillingRecord[] = (billingRes.data ?? []).map((b) => {
      const val = Number(b.billing_amount);
      return {
        outletCode: outlet.externalOutletCode,
        month: b.billing_month,
        units: b.units,
        value: val,
        isConfirmedZero: val === 0 && b.units === 0,
      };
    });
    const billing = computeBillingIntelligence(outlet.externalOutletCode, billingRecords, availableMonths);

    const legacyVisits: LegacyVisitRecord[] = (legacyRes.data ?? []).map((lv) => {
      const bdmRel = lv.bdms as { external_bdm_code?: string; name?: string } | Array<{ external_bdm_code?: string; name?: string }> | null;
      const bdm = Array.isArray(bdmRel) ? bdmRel[0] : bdmRel;
      return {
        id: lv.id,
        externalVisitId: lv.external_visit_id,
        bdmCode: bdm?.external_bdm_code ?? "",
        bdmName: bdm?.name ?? "",
        outletCode: outlet.externalOutletCode,
        outletName: outlet.displayName,
        visitDate: lv.recorded_visit_date,
        rawVisitDate: lv.raw_visit_date,
        dateAmbiguous: lv.date_ambiguous,
        checkIn: lv.check_in_time,
        durationMins: lv.duration_mins,
        purpose: lv.purpose,
        rawPurpose: lv.purpose ?? "",
        remarks: lv.remarks,
        sourceType: "legacy_unverified",
        anomalies: Array.isArray(lv.anomalies) ? lv.anomalies : [],
      };
    });

    const appVisits = await Promise.all(
      ((visitsRes.data ?? []) as DbVisitRow[]).map((v) => this.mapVisitRow(v))
    );

    const followUps: FollowUpRecord[] = (followUpsRes.data ?? []).map((f) => ({
      id: f.id,
      outletId: f.outlet_id,
      outletCode: outlet.externalOutletCode,
      outletName: outlet.displayName,
      territoryId: outlet.territoryId,
      visitId: f.visit_id,
      assignedBdmId: f.assigned_bdm_id,
      assignedBdmCode: outlet.assignedBdmCode ?? "",
      actionType: f.action_type,
      description: f.description,
      dueDate: f.due_date,
      status: f.status,
      outcomeNote: f.outcome_note,
      completedAt: f.completed_at,
      createdAt: f.created_at,
      updatedAt: f.updated_at,
    }));

    const referenceDateIso = `${availableMonths[availableMonths.length - 1] ?? "2026-07"}-31`;
    const priority = calculateOutletPriority({
      outletCode: outlet.externalOutletCode,
      billing,
      lastLegacyVisitDate: legacyVisits[0]?.visitDate ?? null,
      lastVerifiedVisitDate: appVisits[0]?.submittedAt?.slice(0, 10) ?? null,
      openFollowUps: followUps,
      referenceDateIso,
    });
    const checklist = generateChecklist({
      outlet,
      billing,
      openFollowUps: followUps,
      referenceDateIso,
    });

    return {
      outlet,
      billing,
      priority,
      checklist,
      legacyVisits,
      appVisits,
      followUps,
      sharedOutlets,
    };
  }

  async finalizeVisitIdempotent(
    session: AuthSession,
    payload: FinalizeVisitPayload
  ): Promise<FinalizeVisitResult> {
    if (session.role !== "BDM" || !session.bdmId || !session.bdmCode) {
      throw new AppError("FORBIDDEN_ROLE", "Only BDMs can submit field visits.", 403);
    }
    if (payload.responses.length > 5) {
      throw new AppError("CHECKLIST_LIMIT_EXCEEDED", "Checklist cannot exceed 5 items.", 400);
    }

    const supabase = await createUserSupabaseClient();
    const { data: outletRow, error: outletErr } = await supabase
      .from("outlets")
      .select("id, external_outlet_code, name, territory_id, latitude, longitude, outlet_assignments(bdm_id)")
      .ilike("external_outlet_code", payload.outletCode.trim())
      .maybeSingle();

    if (outletErr) throw mapRpcError(outletErr);
    if (!outletRow) throw new AppError("OUTLET_NOT_FOUND", "Outlet not found.", 404);

    const assignments = (outletRow.outlet_assignments ?? []) as Array<{ bdm_id: string }>;
    if (!assignments.some((a) => a.bdm_id === session.bdmId)) {
      throw new AppError("FORBIDDEN_TERRITORY", "Not authorized to log visits for this outlet.", 403);
    }

    const fingerprint = sha256Hex(
      JSON.stringify({
        outletCode: outletRow.external_outlet_code,
        bdmId: session.bdmId,
        responses: payload.responses,
        outcome: payload.outcome,
        exceptionReason: payload.exceptionReason,
      })
    );

    // Check existing visit before attempting storage upload so idempotent replay avoids redundant uploads
    const { data: existingVisit } = await supabase
      .from("visits")
      .select("id, payload_fingerprint")
      .eq("id", payload.visitId)
      .maybeSingle();

    if (existingVisit) {
      if (existingVisit.payload_fingerprint !== fingerprint) {
        throw new AppError(
          "IDEMPOTENCY_PAYLOAD_MISMATCH",
          "Visit ID already finalized with different business content.",
          409
        );
      }
      const existingFull = await this.getVisitById(session, payload.visitId);
      return { visit: existingFull, followUpCreated: null, idempotentReplay: true };
    }

    // Staged upload to private `visit-evidence` bucket with server-side magic-byte validation
    let storagePath: string | null = null;
    let imageHashSha256: string | null = null;
    let validatedMime: string | null = null;
    let validatedSize: number | null = null;
    let duplicateOfVisitId: string | null = null;

    if (payload.photo?.dataUrl) {
      const validated = validateAndHashImageUpload({
        dataUrl: payload.photo.dataUrl,
        declaredMimeType: payload.photo.mimeType,
      });
      imageHashSha256 = validated.sha256Hex;
      validatedMime = validated.mimeType;
      validatedSize = validated.fileSizeBytes;

      storagePath = buildEvidenceStoragePath({
        bdmCode: session.bdmCode,
        visitId: payload.visitId,
        extension: validated.extension,
      });

      const { error: uploadErr } = await supabase.storage
        .from(EVIDENCE_BUCKET)
        .upload(storagePath, validated.buffer, {
          contentType: validated.mimeType,
          upsert: false,
        });

      // Ignore "already exists" on staged retry so DB finalization can safely complete
      if (uploadErr && !/already exists|Duplicate/i.test(uploadErr.message)) {
        throw new AppError(
          "STORAGE_UPLOAD_FAILED",
          "Could not upload storefront photo to private storage. Local draft preserved for retry.",
          503
        );
      }

      // Check exact duplicate SHA-256 hash across prior visits
      const admin = createAdminSupabaseClient();
      const { data: dupRow } = await admin
        .from("visit_evidence")
        .select("visit_id")
        .eq("image_hash_sha256", imageHashSha256)
        .neq("visit_id", payload.visitId)
        .limit(1)
        .maybeSingle();
      if (dupRow?.visit_id) duplicateOfVisitId = dupRow.visit_id;
    }

    const serverReceivedAt = new Date().toISOString();
    const hasOutcome =
      payload.outcome.notes.trim().length > 0 ||
      payload.outcome.mainIssue !== null ||
      Boolean(payload.outcome.confirmedOrderCommitment);

    const evalRes = evaluateVisitEvidence({
      outletLat: outletRow.latitude === null ? null : Number(outletRow.latitude),
      outletLng: outletRow.longitude === null ? null : Number(outletRow.longitude),
      capturedLat: payload.gps.latitude,
      capturedLng: payload.gps.longitude,
      gpsAccuracyMeters: payload.gps.accuracyMeters,
      hasPhoto: Boolean(storagePath),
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

    const followUpInput =
      payload.outcome.followUpRequired && payload.outcome.followUpDate
        ? {
            action_type: payload.outcome.confirmedOrderCommitment
              ? "ORDER_FOLLOW_UP"
              : payload.outcome.mainIssue === "PAYMENT_ISSUE"
                ? "PAYMENT_DISCUSSION"
                : "ISSUE_RESOLUTION",
            description:
              payload.outcome.confirmedOrderCommitment ||
              payload.outcome.supportRequired ||
              payload.outcome.notes ||
              `Follow up visit at ${outletRow.name}`,
            due_date: payload.outcome.followUpDate,
          }
        : null;

    const { data: rpcRes, error: rpcErr } = await supabase.rpc("finalize_visit_atomic", {
      p_visit_id: payload.visitId,
      p_outlet_id: outletRow.id,
      p_bdm_id: session.bdmId,
      p_checklist_version: payload.checklistVersion,
      p_checklist_condition: payload.checklistCondition,
      p_client_checked_in_at: payload.clientCheckedInAt,
      p_client_checked_out_at: payload.clientCheckedOutAt,
      p_summary: payload.outcome.notes ?? "",
      p_outcome: payload.outcome,
      p_exception_reason: payload.exceptionReason,
      p_override_reason: payload.overrideReason ?? null,
      p_payload_fingerprint: fingerprint,
      p_verification_status: evalRes.verificationStatus,
      p_signals: evalRes.signals,
      p_evidence: {
        evidence_type: storagePath ? "STOREFRONT_PHOTO" : "GPS_CHECKIN",
        capture_source: payload.photo?.captureSource ?? (payload.gps.latitude !== null ? "gps" : "unavailable"),
        storage_path: storagePath,
        mime_type: validatedMime,
        file_size_bytes: validatedSize,
        latitude: payload.gps.latitude,
        longitude: payload.gps.longitude,
        gps_accuracy_meters: payload.gps.accuracyMeters,
        outlet_distance_meters: evalRes.distanceMeters,
        image_hash_sha256: imageHashSha256,
        duplicate_of_visit_id: duplicateOfVisitId,
        captured_at: payload.gps.capturedAt ?? payload.clientCheckedInAt,
        proposed_outlet_lat: payload.gps.proposedOutletLat ?? null,
        proposed_outlet_lng: payload.gps.proposedOutletLng ?? null,
        verification_result: {
          proximityStatus: evalRes.proximityStatus,
          signals: evalRes.signals,
        },
      },
      p_responses: payload.responses,
      p_follow_up: followUpInput,
      p_actor_id: session.userId,
      p_actor_name: session.name,
    });

    if (rpcErr) throw mapRpcError(rpcErr);

    const parsedRpc = (rpcRes ?? {}) as { idempotent_replay?: boolean; follow_up_id?: string | null };
    const visit = await this.getVisitById(session, payload.visitId);
    let followUpCreated: FollowUpRecord | null = null;
    if (parsedRpc.follow_up_id) {
      const fups = await this.listFollowUps(session);
      followUpCreated = fups.find((f) => f.id === parsedRpc.follow_up_id) ?? null;
    }

    return {
      visit,
      followUpCreated,
      idempotentReplay: Boolean(parsedRpc.idempotent_replay),
    };
  }

  async listVisits(
    session: AuthSession,
    scope?: { outletCode?: string; status?: string }
  ): Promise<AppVisitRecord[]> {
    const supabase = await createUserSupabaseClient();
    let query = supabase
      .from("visits")
      .select(
        "*, outlets(external_outlet_code, name, territory_id, territories(name)), bdms(external_bdm_code, name), visit_evidence(*), visit_responses(*)"
      )
      .order("submitted_at", { ascending: false });

    if (scope?.status) {
      query = query.eq("verification_status", scope.status);
    }
    const { data, error } = await query;
    if (error) throw mapRpcError(error);

    let mapped = await Promise.all(((data ?? []) as DbVisitRow[]).map((r) => this.mapVisitRow(r)));
    if (scope?.outletCode) {
      mapped = mapped.filter((v) => v.outletCode === scope.outletCode);
    }
    if (session.role === "BDM") {
      mapped = mapped.filter((v) => v.bdmId === session.bdmId);
    }
    return mapped;
  }

  async getVisitById(session: AuthSession, id: string): Promise<AppVisitRecord> {
    const supabase = await createUserSupabaseClient();
    const { data, error } = await supabase
      .from("visits")
      .select(
        "*, outlets(external_outlet_code, name, territory_id, territories(name)), bdms(external_bdm_code, name), visit_evidence(*), visit_responses(*)"
      )
      .eq("id", id)
      .maybeSingle();

    if (error) throw mapRpcError(error);
    if (!data) throw new AppError("VISIT_NOT_FOUND", "Visit not found.", 404);
    const mapped = await this.mapVisitRow(data as DbVisitRow);
    if (session.role === "BDM" && mapped.bdmId !== session.bdmId) {
      throw new AppError("FORBIDDEN", "Not authorized to view this visit.", 403);
    }
    return mapped;
  }

  async listFollowUps(_session: AuthSession): Promise<FollowUpRecord[]> {
    const supabase = await createUserSupabaseClient();
    const { data, error } = await supabase
      .from("follow_ups")
      .select("*, outlets(external_outlet_code, name, territory_id), bdms(external_bdm_code)")
      .order("due_date", { ascending: true });
    if (error) throw mapRpcError(error);

    return (data ?? []).map((f) => {
      const o = f.outlets as { external_outlet_code?: string; name?: string; territory_id?: string } | null;
      const b = f.bdms as { external_bdm_code?: string } | null;
      return {
        id: f.id,
        outletId: f.outlet_id,
        outletCode: o?.external_outlet_code ?? "",
        outletName: o?.name ?? "",
        territoryId: o?.territory_id ?? "",
        visitId: f.visit_id,
        assignedBdmId: f.assigned_bdm_id,
        assignedBdmCode: b?.external_bdm_code ?? "",
        actionType: f.action_type,
        description: f.description,
        dueDate: f.due_date,
        status: f.status,
        outcomeNote: f.outcome_note,
        completedAt: f.completed_at,
        createdAt: f.created_at,
        updatedAt: f.updated_at,
      };
    });
  }

  async updateFollowUp(
    session: AuthSession,
    id: string,
    patch: { status: FollowUpRecord["status"]; outcomeNote?: string }
  ): Promise<FollowUpRecord> {
    const supabase = await createUserSupabaseClient();
    const now = new Date().toISOString();
    const { data, error } = await supabase
      .from("follow_ups")
      .update({
        status: patch.status,
        outcome_note: patch.outcomeNote,
        completed_at: patch.status === "COMPLETED" ? now : undefined,
        updated_at: now,
      })
      .eq("id", id)
      .select("*, outlets(external_outlet_code, name, territory_id), bdms(external_bdm_code)")
      .maybeSingle();

    if (error) throw mapRpcError(error);
    if (!data) throw new AppError("FOLLOW_UP_NOT_FOUND", "Follow-up not found or forbidden.", 404);

    const o = data.outlets as { external_outlet_code?: string; name?: string; territory_id?: string } | null;
    const b = data.bdms as { external_bdm_code?: string } | null;
    return {
      id: data.id,
      outletId: data.outlet_id,
      outletCode: o?.external_outlet_code ?? "",
      outletName: o?.name ?? "",
      territoryId: o?.territory_id ?? "",
      visitId: data.visit_id,
      assignedBdmId: data.assigned_bdm_id,
      assignedBdmCode: b?.external_bdm_code ?? session.bdmCode ?? "",
      actionType: data.action_type,
      description: data.description,
      dueDate: data.due_date,
      status: data.status,
      outcomeNote: data.outcome_note,
      completedAt: data.completed_at,
      createdAt: data.created_at,
      updatedAt: data.updated_at,
    };
  }

  async getBeatPlan(session: AuthSession, weekStartDate = getMondayOfWeek()): Promise<BeatPlan> {
    if (!session.bdmId) throw new AppError("FORBIDDEN_ROLE", "Beat plans are scoped to BDMs.", 403);
    const supabase = await createUserSupabaseClient();
    const { data, error } = await supabase
      .from("beat_plans")
      .select("*")
      .eq("bdm_id", session.bdmId)
      .eq("week_start_date", weekStartDate)
      .maybeSingle();
    if (error) throw mapRpcError(error);
    if (!data) {
      return {
        id: `bp-${session.bdmId}-${weekStartDate}`,
        bdmId: session.bdmId,
        weekStartDate,
        outletCodes: [],
        overrideReasons: {},
        updatedAt: new Date().toISOString(),
      };
    }
    return {
      id: data.id,
      bdmId: data.bdm_id,
      weekStartDate: data.week_start_date,
      outletCodes: data.outlet_codes ?? [],
      overrideReasons: data.override_reasons ?? {},
      updatedAt: data.updated_at,
    };
  }

  async saveBeatPlan(
    session: AuthSession,
    input: { weekStartDate: string; outletCodes: string[]; overrideReasons?: Record<string, string> }
  ): Promise<BeatPlan> {
    if (!session.bdmId) throw new AppError("FORBIDDEN_ROLE", "Beat plans are scoped to BDMs.", 403);
    const supabase = await createUserSupabaseClient();
    const uniqueCodes = [...new Set(input.outletCodes)];
    if (uniqueCodes.length > 0) {
      const { data: allowedOutlets, error: chkErr } = await supabase
        .from("outlets")
        .select("external_outlet_code")
        .in("external_outlet_code", uniqueCodes);
      if (chkErr) throw mapRpcError(chkErr);
      const allowedSet = new Set((allowedOutlets ?? []).map((o) => o.external_outlet_code));
      for (const code of uniqueCodes) {
        if (!allowedSet.has(code)) {
          throw new AppError("FORBIDDEN_TERRITORY", `Not authorized for outlet ${code}.`, 403);
        }
      }
    }

    const { data, error } = await supabase
      .from("beat_plans")
      .upsert(
        {
          id: crypto.randomUUID(),
          bdm_id: session.bdmId,
          week_start_date: input.weekStartDate,
          outlet_codes: uniqueCodes,
          override_reasons: input.overrideReasons ?? {},
          updated_at: new Date().toISOString(),
        },
        { onConflict: "bdm_id,week_start_date" }
      )
      .select("*")
      .single();
    if (error) throw mapRpcError(error);

    return {
      id: data.id,
      bdmId: data.bdm_id,
      weekStartDate: data.week_start_date,
      outletCodes: data.outlet_codes ?? [],
      overrideReasons: data.override_reasons ?? {},
      updatedAt: data.updated_at,
    };
  }

  async getManagerOverview(session: AuthSession): Promise<ManagerOverviewResult> {
    if (session.role !== "MANAGER") throw new AppError("FORBIDDEN_ROLE", "Manager access required.", 403);
    const allOutlets = await this.listAuthorizedOutlets(session, { page: 1, pageSize: 100 });
    // Fetch complete set without pagination cap via supabase client for accurate aggregates
    const supabase = await createUserSupabaseClient();
    const [outletsRes, billingRes, legacyRes, visitsRes, followUpsRes] = await Promise.all([
      supabase
        .from("outlets")
        .select("id, external_outlet_code, territory_id, latitude, longitude, territories(name), outlet_assignments(bdms(name))"),
      supabase.from("monthly_billing").select("outlet_id, billing_month, billing_amount, units"),
      supabase.from("legacy_visits").select("outlet_id"),
      supabase.from("visits").select("id, outlet_id, verification_status, outcome"),
      supabase.from("follow_ups").select("status, due_date"),
    ]);
    if (outletsRes.error) throw mapRpcError(outletsRes.error);
    if (billingRes.error) throw mapRpcError(billingRes.error);
    if (legacyRes.error) throw mapRpcError(legacyRes.error);
    if (visitsRes.error) throw mapRpcError(visitsRes.error);
    if (followUpsRes.error) throw mapRpcError(followUpsRes.error);

    const monthsMap = new Map<string, { active: Set<string>; total: number; units: number }>();
    for (const b of billingRes.data ?? []) {
      const entry = monthsMap.get(b.billing_month) ?? { active: new Set<string>(), total: 0, units: 0 };
      const amt = Number(b.billing_amount);
      if (amt > 0) entry.active.add(b.outlet_id);
      entry.total += amt;
      entry.units += b.units;
      monthsMap.set(b.billing_month, entry);
    }
    const monthlyBillingSeries = [...monthsMap.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, s]) => ({
        month,
        activeOutlets: s.active.size,
        totalValueInr: s.total,
        units: s.units,
      }));
    const dataFreshnessMonth = monthlyBillingSeries[monthlyBillingSeries.length - 1]?.month ?? allOutlets.dataFreshnessMonth;

    const legacyCountByOutlet = new Map<string, number>();
    for (const lv of legacyRes.data ?? []) {
      legacyCountByOutlet.set(lv.outlet_id, (legacyCountByOutlet.get(lv.outlet_id) ?? 0) + 1);
    }
    const newVisits = visitsRes.data ?? [];
    const today = new Date().toISOString().slice(0, 10);
    const openFups = (followUpsRes.data ?? []).filter((f) => f.status === "OPEN" || f.status === "IN_PROGRESS");

    const territoryMap = new Map<string, ManagerOverviewResult["territories"][number]>();
    let missingCoordsCount = 0;
    let unvisitedCount = 0;

    for (const o of outletsRes.data ?? []) {
      const terrRel = o.territories as { name?: string } | Array<{ name?: string }> | null;
      const tName = Array.isArray(terrRel) ? (terrRel[0]?.name ?? "Unknown") : (terrRel?.name ?? "Unknown");
      const assigns = (o.outlet_assignments ?? []) as Array<{ bdms?: { name?: string } | Array<{ name?: string }> | null }>;
      const bdmRel = assigns[0]?.bdms;
      const bdmName = Array.isArray(bdmRel) ? (bdmRel[0]?.name ?? "Unassigned") : (bdmRel?.name ?? "Unassigned");

      if (o.latitude === null || o.longitude === null) missingCoordsCount += 1;
      if (!legacyCountByOutlet.has(o.id) && !newVisits.some((nv) => nv.outlet_id === o.id)) unvisitedCount += 1;

      const t = territoryMap.get(o.territory_id) ?? {
        territoryId: o.territory_id,
        territoryName: tName,
        bdmName,
        totalOutlets: 0,
        activeLatestMonth: 0,
        decliningCount: 0,
        noRecentBilling: 0,
        legacyVisits: 0,
        newAppVisits: 0,
        needsReview: 0,
      };
      t.totalOutlets += 1;
      t.legacyVisits += legacyCountByOutlet.get(o.id) ?? 0;
      const nvForOutlet = newVisits.filter((nv) => nv.outlet_id === o.id);
      t.newAppVisits += nvForOutlet.length;
      t.needsReview += nvForOutlet.filter((nv) => nv.verification_status === "NEEDS_REVIEW").length;
      territoryMap.set(o.territory_id, t);
    }

    // Reuse generated dataQuality provenance summary (matches imported CSVs)
    const dataQuality: DataQualitySummary = getDataset().dataQuality;

    return {
      dataFreshnessMonth,
      kpis: {
        totalOutlets: (outletsRes.data ?? []).length,
        highPriorityCount: allOutlets.items.filter((i) => i.priority.priorityTier === "HIGH").length,
        highPriorityVisitedCount: 0,
        decliningCount: allOutlets.items.filter((i) => i.billing.trend === "DECLINING").length,
        noRecentBillingCount: allOutlets.items.filter(
          (i) => i.billing.trend === "NO_RECENT_BILLING" || i.billing.trend === "NO_HISTORY"
        ).length,
        missingCoordsCount,
        unvisitedCount,
        legacyVisitsTotal: (legacyRes.data ?? []).length,
        newlySubmittedVisits: newVisits.length,
        needsReviewCount: newVisits.filter((v) => v.verification_status === "NEEDS_REVIEW").length,
        openFollowUpsCount: openFups.length,
        overdueFollowUpsCount: openFups.filter((f) => f.due_date < today).length,
        commitmentsCount: newVisits.filter((v) => Boolean((v.outcome as VisitOutcome)?.confirmedOrderCommitment)).length,
      },
      monthlyBillingSeries,
      territories: [...territoryMap.values()].sort((a, b) => b.totalOutlets - a.totalOutlets),
      dataQuality,
    };
  }

  async reviewVisitException(
    session: AuthSession,
    visitId: string,
    input: {
      decision: "APPROVED" | "NEEDS_FOLLOW_UP" | "LOCATION_APPROVED" | "DISMISSED";
      notes: string;
    }
  ): Promise<AppVisitRecord> {
    if (session.role !== "MANAGER") {
      throw new AppError("FORBIDDEN_ROLE", "Only managers can review exceptions.", 403);
    }
    const supabase = await createUserSupabaseClient();
    const { error } = await supabase.rpc("review_visit_exception_atomic", {
      p_visit_id: visitId,
      p_decision: input.decision,
      p_notes: input.notes,
      p_actor_id: session.userId,
      p_actor_name: session.name,
    });
    if (error) throw mapRpcError(error);
    return this.getVisitById(session, visitId);
  }
}
