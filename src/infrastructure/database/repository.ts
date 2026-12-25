import type {
  AppVisitRecord,
  AuthSession,
  BeatPlan,
  BillingIntelligence,
  ChecklistDefinition,
  ChecklistResponse,
  DataQualitySummary,
  FollowUpRecord,
  LegacyVisitRecord,
  Outlet,
  PrioritySnapshot,
  VisitOutcome,
} from "@/types/domain";

export interface OutletListItem {
  outlet: Outlet;
  billing: BillingIntelligence;
  priority: PrioritySnapshot;
  lastLegacyVisit: LegacyVisitRecord | null;
  lastAppVisit: AppVisitRecord | null;
  openFollowUpCount: number;
}

export interface OutletListFilters {
  search?: string;
  territoryId?: string;
  outletType?: string;
  priorityTier?: string;
  trend?: string;
  sortBy?: "priority" | "billing" | "name";
  page?: number;
  pageSize?: number;
}

export interface OutletListResult {
  items: OutletListItem[];
  total: number;
  page: number;
  pageSize: number;
  dataFreshnessMonth: string;
}

export interface OutletIntelligenceResult {
  outlet: Outlet;
  billing: BillingIntelligence;
  priority: PrioritySnapshot;
  checklist: ChecklistDefinition;
  legacyVisits: LegacyVisitRecord[];
  appVisits: AppVisitRecord[];
  followUps: FollowUpRecord[];
  sharedOutlets: Array<{ externalOutletCode: string; displayName: string; territoryName: string }>;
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

export interface FinalizeVisitResult {
  visit: AppVisitRecord;
  followUpCreated: FollowUpRecord | null;
  idempotentReplay: boolean;
}

export interface ManagerOverviewResult {
  dataFreshnessMonth: string;
  kpis: {
    totalOutlets: number;
    highPriorityCount: number;
    highPriorityVisitedCount: number;
    decliningCount: number;
    noRecentBillingCount: number;
    missingCoordsCount: number;
    unvisitedCount: number;
    legacyVisitsTotal: number;
    newlySubmittedVisits: number;
    needsReviewCount: number;
    openFollowUpsCount: number;
    overdueFollowUpsCount: number;
    commitmentsCount: number;
  };
  monthlyBillingSeries: Array<{
    month: string;
    activeOutlets: number;
    totalValueInr: number;
    units: number;
  }>;
  territories: Array<{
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
  }>;
  dataQuality: DataQualitySummary;
}

export interface HealthInfo {
  mode: "local_dataset_store" | "supabase_postgresql";
  dataFreshnessMonth: string;
  counts: {
    territories: number;
    bdms: number;
    outlets: number;
    billingRows: number;
    legacyVisits: number;
  };
}

/**
 * Persistence contract implemented by both LocalRepository and SupabaseRepository.
 * Domain logic and API route handlers depend solely on this interface.
 */
export interface BeatIqRepository {
  getHealthInfo(): Promise<HealthInfo>;
  getAllTerritoryIds(): Promise<string[]>;
  listAuthorizedOutlets(session: AuthSession, filters?: OutletListFilters): Promise<OutletListResult>;
  getOutletIntelligence(session: AuthSession, outletIdOrCode: string): Promise<OutletIntelligenceResult>;
  finalizeVisitIdempotent(session: AuthSession, payload: FinalizeVisitPayload): Promise<FinalizeVisitResult>;
  listVisits(session: AuthSession, scope?: { outletCode?: string; status?: string }): Promise<AppVisitRecord[]>;
  getVisitById(session: AuthSession, id: string): Promise<AppVisitRecord>;
  listFollowUps(session: AuthSession): Promise<FollowUpRecord[]>;
  updateFollowUp(
    session: AuthSession,
    id: string,
    patch: { status: FollowUpRecord["status"]; outcomeNote?: string }
  ): Promise<FollowUpRecord>;
  getBeatPlan(session: AuthSession, weekStartDate?: string): Promise<BeatPlan>;
  saveBeatPlan(
    session: AuthSession,
    input: { weekStartDate: string; outletCodes: string[]; overrideReasons?: Record<string, string> }
  ): Promise<BeatPlan>;
  getManagerOverview(session: AuthSession): Promise<ManagerOverviewResult>;
  reviewVisitException(
    session: AuthSession,
    visitId: string,
    input: {
      decision: "APPROVED" | "NEEDS_FOLLOW_UP" | "LOCATION_APPROVED" | "DISMISSED";
      notes: string;
    }
  ): Promise<AppVisitRecord>;
}
