import type { OfflineVisitDraft } from "@/infrastructure/offline/db";
import { saveOfflineDraft } from "@/infrastructure/offline/db";
import { computeRetryDelayMs } from "@/modules/visits/state-machine";

export type SyncOutcome =
  | { ok: true; idempotentReplay: boolean; visitId: string; verificationStatus: string }
  | { ok: false; permanent: boolean; status: number; message: string };

export async function syncSingleDraft(draft: OfflineVisitDraft): Promise<SyncOutcome> {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return {
      ok: false,
      permanent: false,
      status: 0,
      message: "Device is offline. Draft remains safely stored on this device.",
    };
  }

  await saveOfflineDraft({
    ...draft,
    syncStatus: "SYNCING",
    lastError: null,
  });

  try {
    const res = await fetch(`/api/v1/visits/${draft.visitId}/finalize`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        outletCode: draft.outletCode,
        checklistVersion: draft.checklistVersion,
        checklistCondition: draft.checklistCondition,
        checklistTotalItems: draft.checklistTotalItems,
        clientCheckedInAt: draft.clientCheckedInAt,
        clientCheckedOutAt: draft.clientCheckedOutAt ?? new Date().toISOString(),
        exceptionReason: draft.exceptionReason,
        overrideReason: draft.overrideReason,
        responses: draft.responses,
        outcome: draft.outcome,
        gps: draft.gps,
        photo: draft.photo
          ? {
              dataUrl: draft.photo.dataUrl,
              mimeType: draft.photo.mimeType,
              captureSource: draft.photo.captureSource,
              fileSizeBytes: draft.photo.fileSizeBytes,
              capturedAt: draft.photo.capturedAt,
            }
          : null,
      }),
    });

    const json = (await res.json().catch(() => null)) as {
      ok?: boolean;
      data?: { visit?: { verificationStatus?: string }; idempotentReplay?: boolean };
      error?: { message?: string; code?: string };
    } | null;

    if (res.ok && json?.ok) {
      await saveOfflineDraft({
        ...draft,
        syncStatus: "SYNCED",
        // Remove heavy photo payload locally after confirmed server persistence
        photo: null,
        lastError: null,
        nextRetryAt: null,
      });
      return {
        ok: true,
        idempotentReplay: Boolean(json.data?.idempotentReplay),
        visitId: draft.visitId,
        verificationStatus: json.data?.visit?.verificationStatus ?? "NOT_ASSESSED",
      };
    }

    const message =
      res.status === 401
        ? "Session expired — sign in again to safely sync this draft."
        : (json?.error?.message ?? `Submission failed (HTTP ${res.status}).`);
    // Permanent client/validation/conflict errors should NOT retry indefinitely
    const permanent = res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429;
    if (permanent) {
      await saveOfflineDraft({
        ...draft,
        syncStatus: "FAILED_PERMANENT",
        lastError: message,
        nextRetryAt: null,
      });
      return { ok: false, permanent: true, status: res.status, message };
    }

    const nextAttempt = draft.retryCount + 1;
    const retry = computeRetryDelayMs(nextAttempt);
    await saveOfflineDraft({
      ...draft,
      syncStatus: retry.shouldRetry ? "FAILED_RETRYABLE" : "FAILED_PERMANENT",
      retryCount: nextAttempt,
      lastError: retry.shouldRetry
        ? message
        : `${message} Max automatic retry attempts reached.`,
      nextRetryAt: retry.shouldRetry ? Date.now() + retry.delayMs : null,
    });
    return { ok: false, permanent: !retry.shouldRetry, status: res.status, message };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Network request failed.";
    const nextAttempt = draft.retryCount + 1;
    const retry = computeRetryDelayMs(nextAttempt);
    await saveOfflineDraft({
      ...draft,
      syncStatus: retry.shouldRetry ? "FAILED_RETRYABLE" : "FAILED_PERMANENT",
      retryCount: nextAttempt,
      lastError: message,
      nextRetryAt: retry.shouldRetry ? Date.now() + retry.delayMs : null,
    });
    return { ok: false, permanent: !retry.shouldRetry, status: 0, message };
  }
}
