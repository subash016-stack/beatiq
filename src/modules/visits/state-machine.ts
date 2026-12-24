import type { VisitBusinessStatus, VisitSyncStatus } from "@/types/domain";

const ALLOWED_BUSINESS_TRANSITIONS: Record<VisitBusinessStatus, VisitBusinessStatus[]> = {
  PLANNED: ["CHECKED_IN", "CANCELLED"],
  CHECKED_IN: ["IN_PROGRESS", "SUBMITTED", "CANCELLED"],
  IN_PROGRESS: ["SUBMITTED", "CANCELLED"],
  SUBMITTED: [], // Terminal business state (immutable without audited correction)
  CANCELLED: [],
};

const ALLOWED_SYNC_TRANSITIONS: Record<VisitSyncStatus, VisitSyncStatus[]> = {
  LOCAL_DRAFT: ["PENDING_SYNC"],
  PENDING_SYNC: ["SYNCING", "FAILED_RETRYABLE", "FAILED_PERMANENT"],
  SYNCING: ["SYNCED", "FAILED_RETRYABLE", "FAILED_PERMANENT"],
  SYNCED: [],
  FAILED_RETRYABLE: ["PENDING_SYNC", "SYNCING", "FAILED_PERMANENT"],
  FAILED_PERMANENT: ["LOCAL_DRAFT"],
};

export function canTransitionBusinessStatus(
  from: VisitBusinessStatus,
  to: VisitBusinessStatus
): boolean {
  if (from === to) return true;
  return ALLOWED_BUSINESS_TRANSITIONS[from].includes(to);
}

export function canTransitionSyncStatus(from: VisitSyncStatus, to: VisitSyncStatus): boolean {
  if (from === to) return true;
  return ALLOWED_SYNC_TRANSITIONS[from].includes(to);
}

/**
 * Exponential backoff with jitter for retrying transient offline sync failures.
 * Bounded to maxAttempts to prevent infinite retry loops.
 */
export function computeRetryDelayMs(
  attempt: number,
  options: { baseMs?: number; maxMs?: number; jitterRatio?: number; maxAttempts?: number } = {}
): { shouldRetry: boolean; delayMs: number } {
  const baseMs = options.baseMs ?? 2000;
  const maxMs = options.maxMs ?? 60_000;
  const jitterRatio = options.jitterRatio ?? 0.25;
  const maxAttempts = options.maxAttempts ?? 6;

  if (attempt >= maxAttempts) {
    return { shouldRetry: false, delayMs: 0 };
  }
  const exp = Math.min(maxMs, baseMs * Math.pow(2, attempt));
  const jitter = exp * jitterRatio * (Math.random() * 2 - 1);
  return { shouldRetry: true, delayMs: Math.max(500, Math.round(exp + jitter)) };
}
