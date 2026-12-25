import type { ReasonCategory } from "@/config/business-rules";

export type UserRole = "BDM" | "MANAGER";

export type OutletType =
  | "General Trade"
  | "Mobile Specialist"
  | "Premium Reseller"
  | "Multi-Yard";

export type NormalizedOutletStatus = "active" | "dormant" | "hold" | "inactive" | "unknown";

export type BillingMonthStatus = "BILLED" | "CONFIRMED_ZERO" | "MISSING_RECORD";

export type VisitBusinessStatus =
  | "PLANNED"
  | "CHECKED_IN"
  | "IN_PROGRESS"
  | "SUBMITTED"
  | "CANCELLED";

export type VisitSyncStatus =
  | "LOCAL_DRAFT"
  | "PENDING_SYNC"
  | "SYNCING"
  | "SYNCED"
  | "FAILED_RETRYABLE"
  | "FAILED_PERMANENT";

export type VisitVerificationStatus =
  | "NOT_ASSESSED"
  | "EVIDENCE_CONSISTENT"
  | "EVIDENCE_LIMITED"
  | "NEEDS_REVIEW"
  | "REVIEWED";

export type FollowUpStatus = "OPEN" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";

export type EvidenceSignalStatus = "CONSISTENT" | "UNCERTAIN" | "LIMITED" | "FLAGGED" | "UNAVAILABLE";

export interface Territory {
  id: string;
  name: string;
  normalizedName: string;
  aliases: string[];
}

export interface BdmRecord {
  id: string;
  externalBdmCode: string;
  name: string;
  territoryId: string;
  territoryName: string;
  rawTerritory?: string;
  phone?: string | null;
  rawPhone?: string;
  phoneInvalid?: boolean;
  joinedDate?: string | null;
  rawJoined?: string;
  assignmentSource: "csv" | "derived_from_visit_log";
}

export interface AuthSession {
  userId: string;
  email: string;
  name: string;
  role: UserRole;
  bdmId: string | null;
  bdmCode: string | null;
  territoryId: string | null;
  territoryName: string | null;
  permittedTerritoryIds: string[];
}

export interface Outlet {
  id: string;
  externalOutletCode: string;
  name: string;
  displayName: string;
  rawName: string;
  outletType: OutletType;
  territoryId: string;
  territoryName: string;
  rawTown: string;
  ownerName: string;
  phone: string | null;
  rawPhone: string;
  phoneInvalid: boolean;
  onboardedDate: string | null;
  rawOnboarded: string;
  creditDays: number | null;
  creditType: "COD" | "DAYS" | "UNKNOWN";
  rawCreditDays: string;
  latitude: number | null;
  longitude: number | null;
  coordinatesMissing: boolean;
  sharedCoordinatesWith: string[];
  normalizedStatus: NormalizedOutletStatus;
  rawStatus: string;
  assignedBdmId: string | null;
  assignedBdmCode: string | null;
  assignedBdmName: string | null;
  assignmentSource: "derived_from_visit_log" | "territory_default" | "manual";
  territoryMismatchFlag: boolean;
  missingNameFlag: boolean;
}

export interface MonthlyBillingRecord {
  outletCode: string;
  month: string; // YYYY-MM
  units: number;
  value: number;
  isConfirmedZero: boolean;
}

export interface LegacyVisitRecord {
  id: string;
  externalVisitId: string;
  bdmCode: string;
  bdmName: string;
  outletCode: string;
  outletName: string | null;
  visitDate: string | null; // YYYY-MM-DD normalized
  rawVisitDate: string;
  dateAmbiguous: boolean;
  checkIn: string | null;
  durationMins: number | null;
  purpose: string | null;
  rawPurpose: string;
  remarks: string | null;
  sourceType: "legacy_unverified";
  crossTerritoryVisit?: boolean;
  anomalies: string[];
}

export interface BillingMonthView {
  month: string;
  status: BillingMonthStatus;
  units: number | null;
  value: number | null;
}

export interface BillingIntelligence {
  outletCode: string;
  months: BillingMonthView[];
  availableMonths: string[];
  latestMonth: string | null;
  latestValue: number | null;
  latestUnits: number | null;
  previousMonth: string | null;
  previousValue: number | null;
  momChangePct: number | null;
  momChangeAmount: number | null;
  sixMonthTotalValue: number;
  sixMonthTotalUnits: number;
  activeBillingMonthCount: number;
  confirmedZeroMonthCount: number;
  missingMonthCount: number;
  consecutiveMissingRecentMonths: number;
  averageActiveMonthlyValue: number | null;
  trend: "GROWING" | "STABLE" | "DECLINING" | "NO_RECENT_BILLING" | "NO_HISTORY";
  hasBillingHistory: boolean;
  dataFreshnessMonth: string;
}

export interface PriorityFactorBreakdown {
  key:
    | "billingDecline"
    | "billingInactivity"
    | "visitOverdue"
    | "historicalBusinessValue"
    | "followUpUrgency";
  label: string;
  rawScore: number | null;
  configuredWeight: number;
  effectiveWeight: number;
  weightedContribution: number;
  available: boolean;
  detail: string;
}

export interface PrioritySnapshot {
  outletCode: string;
  priorityScore: number;
  priorityTier: "HIGH" | "MEDIUM" | "LOW";
  factors: PriorityFactorBreakdown[];
  explanations: string[];
  scoringVersion: string;
  dataAsOf: string;
  calculatedAt: string;
  weightsRedistributed: boolean;
}

export type ChecklistResponseValue = "YES" | "NO" | "NA";

export interface ChecklistItem {
  id: string;
  prompt: string;
  promptTa: string;
  category: "BILLING" | "DIAGNOSIS" | "SUPPORT" | "ORDER" | "PAYMENT" | "FOLLOW_UP" | "VERIFY";
  structuredOptions?: readonly ChecklistResponseValue[];
  allowsReasonCategory?: boolean;
  allowsNote?: boolean;
}

export interface ChecklistDefinition {
  templateId: string;
  version: string;
  outletType: OutletType;
  businessCondition:
    | "GROWING"
    | "STABLE"
    | "DECLINING"
    | "NO_RECENT_BILLING"
    | "NEW_OUTLET"
    | "NEEDS_FOLLOW_UP";
  title: string;
  titleTa: string;
  objective: string;
  objectiveTa: string;
  items: ChecklistItem[]; // ALWAYS <= 5
}

export interface ChecklistResponse {
  questionId: string;
  questionSnapshot: string;
  response: ChecklistResponseValue;
  note?: string;
  reasonCategory?: ReasonCategory;
}

export interface EvidenceSignal {
  signal: string;
  status: EvidenceSignalStatus;
  summary: string;
}

export interface VisitEvidence {
  id: string;
  visitId: string;
  evidenceType: "STOREFRONT_PHOTO" | "GPS_CHECKIN";
  captureSource: "camera" | "file_upload" | "gps" | "unavailable";
  storagePath: string | null;
  previewDataUrl?: string | null;
  mimeType?: string | null;
  fileSizeBytes?: number | null;
  latitude: number | null;
  longitude: number | null;
  gpsAccuracyMeters: number | null;
  outletDistanceMeters: number | null;
  proximityStatus: EvidenceSignalStatus;
  imageHashSha256: string | null;
  duplicateOfVisitId: string | null;
  capturedAt: string | null;
  receivedAt: string;
  proposedOutletLat?: number | null;
  proposedOutletLng?: number | null;
  signals: EvidenceSignal[];
}

export interface VisitOutcome {
  ownerAvailable: boolean | null;
  mainIssue: ReasonCategory | null;
  supportRequired: string | null;
  orderDiscussed: boolean | null;
  confirmedOrderCommitment: string | null;
  paymentDiscussion: string | null;
  reportedPaymentAmountInr: number | null;
  followUpRequired: boolean;
  followUpDate: string | null;
  notes: string;
}

export interface AppVisitRecord {
  id: string; // UUID idempotency key
  outletId: string;
  outletCode: string;
  outletName: string;
  territoryId: string;
  territoryName: string;
  bdmId: string;
  bdmCode: string;
  bdmName: string;
  workflowStatus: VisitBusinessStatus;
  verificationStatus: VisitVerificationStatus;
  checklistVersion: string;
  checklistCondition: string;
  clientCheckedInAt: string | null;
  clientCheckedOutAt: string | null;
  serverReceivedAt: string;
  submittedAt: string | null;
  exceptionReason: string | null;
  payloadFingerprint: string;
  responses: ChecklistResponse[];
  outcome: VisitOutcome;
  evidence: VisitEvidence[];
  signals: EvidenceSignal[];
  reviewDecision?: {
    reviewedBy: string;
    reviewedByName: string;
    reviewedAt: string;
    decision: "APPROVED" | "NEEDS_FOLLOW_UP" | "LOCATION_APPROVED" | "DISMISSED";
    notes: string;
  } | null;
  overrideReason?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FollowUpRecord {
  id: string;
  outletId: string;
  outletCode: string;
  outletName: string;
  territoryId: string;
  visitId: string;
  assignedBdmId: string;
  assignedBdmCode: string;
  actionType: "ORDER_FOLLOW_UP" | "ISSUE_RESOLUTION" | "PAYMENT_DISCUSSION" | "REACTIVATION" | "GENERAL";
  description: string;
  dueDate: string; // YYYY-MM-DD
  status: FollowUpStatus;
  outcomeNote: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BeatPlan {
  id: string;
  bdmId: string;
  weekStartDate: string; // YYYY-MM-DD (Monday)
  outletCodes: string[];
  overrideReasons: Record<string, string>;
  updatedAt: string;
}

export interface AuditEvent {
  id: string;
  actorId: string;
  actorName: string;
  actorRole: UserRole;
  entityType: "VISIT" | "FOLLOW_UP" | "OUTLET" | "BEAT_PLAN" | "AUTH" | "IMPORT";
  entityId: string;
  action: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface DataQualitySummary {
  generatedAt: string;
  sourceFiles: {
    name: string;
    present: boolean;
    rowCount: number;
    note?: string;
  }[];
  bdms?: {
    total: number;
    uniqueCodes: number;
    source: "csv" | "derived_from_visit_log";
    missingPhone: number;
    invalidPhone: number;
    missingJoinedDate: number;
    rawTerritoryVariants: number;
    normalizedAliases: string[];
    crossTerritoryVisitsCount: number;
    outletsWithCrossTerritoryVisits: number;
    unmatchedVisitBdmCodes: string[];
  };
  outlets: {
    total: number;
    uniqueCodes: number;
    missingName: number;
    missingPhone: number;
    invalidPhoneZero: number;
    missingCreditDays: number;
    missingCoordinates: number;
    blankStatus: number;
    sharedCoordinateGroups: number;
    sharedCoordinateOutlets: number;
    leadingTrailingSpaceNames: number;
    byType: Record<string, number>;
    byTerritoryNormalized: Record<string, number>;
    byStatusRaw: Record<string, number>;
    byStatusNormalized: Record<string, number>;
    rawTownVariantCount: number;
    onboardedDateFormats: Record<string, number>;
  };
  billing: {
    totalRows: number;
    uniqueOutletsWithBilling: number;
    outletsWithNoBilling: number;
    duplicateOutletMonth: number;
    invalidOutletReferences: number;
    zeroRows: number;
    negativeRows: number;
    months: string[];
    monthlyActiveCounts: Record<string, number>;
    monthlyTotalValue: Record<string, number>;
    monthlyUnits: Record<string, number>;
  };
  visits: {
    totalRows: number;
    uniqueVisitIds: number;
    invalidOutletReferences: number;
    uniqueOutletsVisited: number;
    unvisitedOutlets: number;
    missingOutletName: number;
    missingCheckIn: number;
    missingDuration: number;
    missingPurpose: number;
    missingRemarks: number;
    shopClosedRemarks: number;
    ownerUnavailableRemarks: number;
    dateFormats: Record<string, number>;
    ambiguousDatesAssumingDmy: number;
    anomalousCheckInHoursCount: number;
    onTheHourCheckIns: number;
    duplicateBdmDateTimeCount: number;
    outletsVisitedByMultipleBdms: number;
    visitsByBdm: Record<string, number>;
    purposesRaw: Record<string, number>;
    remarksRaw: Record<string, number>;
  };
  demoCandidates: {
    label: string;
    outletCode: string;
    outletName: string;
    town: string;
    type: string;
    reason: string;
  }[];
  limitations: string[];
}

export interface ApiEnvelope<T> {
  ok: true;
  data: T;
  requestId: string;
  meta?: Record<string, unknown>;
}

export interface ApiErrorEnvelope {
  ok: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
  requestId: string;
}
