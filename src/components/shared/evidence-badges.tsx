import React from "react";
import { Badge } from "@/components/ui/primitives";
import type {
  BillingIntelligence,
  EvidenceSignalStatus,
  FollowUpStatus,
  PrioritySnapshot,
  VisitSyncStatus,
  VisitVerificationStatus,
} from "@/types/domain";

export function PriorityBadge({ priority }: { priority: PrioritySnapshot }) {
  const variant =
    priority.priorityTier === "HIGH"
      ? "rose"
      : priority.priorityTier === "MEDIUM"
        ? "amber"
        : "slate";
  return (
    <Badge variant={variant}>
      {priority.priorityTier} · {Math.round(priority.priorityScore)}
    </Badge>
  );
}

export function TrendBadge({ trend }: { trend: BillingIntelligence["trend"] }) {
  switch (trend) {
    case "GROWING":
      return <Badge variant="emerald">Growing</Badge>;
    case "STABLE":
      return <Badge variant="blue">Stable</Badge>;
    case "DECLINING":
      return <Badge variant="amber">Declining</Badge>;
    case "NO_RECENT_BILLING":
      return <Badge variant="rose">No Recent Billing</Badge>;
    case "NO_HISTORY":
      return <Badge variant="slate">No Billing History</Badge>;
  }
}

export function VerificationBadge({ status }: { status: VisitVerificationStatus }) {
  switch (status) {
    case "EVIDENCE_CONSISTENT":
      return <Badge variant="emerald">Consistent</Badge>;
    case "EVIDENCE_LIMITED":
      return <Badge variant="amber">Limited Evidence</Badge>;
    case "NEEDS_REVIEW":
      return <Badge variant="rose">Needs Review</Badge>;
    case "REVIEWED":
      return <Badge variant="blue">Reviewed</Badge>;
    default:
      return <Badge variant="slate">Not Assessed</Badge>;
  }
}

export function SignalBadge({ status }: { status: EvidenceSignalStatus }) {
  switch (status) {
    case "CONSISTENT":
      return <Badge variant="emerald">Consistent</Badge>;
    case "UNCERTAIN":
      return <Badge variant="amber">Uncertain</Badge>;
    case "LIMITED":
      return <Badge variant="amber">Limited</Badge>;
    case "FLAGGED":
      return <Badge variant="rose">Flagged</Badge>;
    case "UNAVAILABLE":
      return <Badge variant="slate">Unavailable</Badge>;
  }
}

export function SyncBadge({ status }: { status: VisitSyncStatus }) {
  switch (status) {
    case "SYNCED":
      return <Badge variant="emerald">Synced</Badge>;
    case "SYNCING":
      return <Badge variant="blue">Syncing</Badge>;
    case "PENDING_SYNC":
      return <Badge variant="amber">Pending Sync</Badge>;
    case "FAILED_RETRYABLE":
      return <Badge variant="amber">Retry Queued</Badge>;
    case "FAILED_PERMANENT":
      return <Badge variant="rose">Action Required</Badge>;
    default:
      return <Badge variant="slate">Local Draft</Badge>;
  }
}

export function FollowUpStatusBadge({ status, isOverdue }: { status: FollowUpStatus; isOverdue?: boolean }) {
  if (status === "COMPLETED") return <Badge variant="emerald">Completed</Badge>;
  if (status === "CANCELLED") return <Badge variant="slate">Cancelled</Badge>;
  if (isOverdue) return <Badge variant="rose">Overdue</Badge>;
  if (status === "IN_PROGRESS") return <Badge variant="blue">In Progress</Badge>;
  return <Badge variant="amber">Open</Badge>;
}
