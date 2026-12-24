import Dexie, { type Table } from "dexie";
import type { ChecklistResponse, VisitOutcome, VisitSyncStatus } from "@/types/domain";

export interface OfflineVisitDraft {
  visitId: string; // Client UUID idempotency key
  userId: string; // Partitioned by authenticated user for shared-device safety
  outletCode: string;
  outletName: string;
  checklistVersion: string;
  checklistCondition: string;
  checklistTotalItems: number;
  clientCheckedInAt: string;
  clientCheckedOutAt: string | null;
  exceptionReason: string | null;
  overrideReason: string | null;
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
    capturedAt: string | null;
  } | null;
  syncStatus: VisitSyncStatus;
  retryCount: number;
  lastError: string | null;
  nextRetryAt: number | null;
  createdAt: string;
  updatedAt: string;
}

class BeatIqOfflineDatabase extends Dexie {
  drafts!: Table<OfflineVisitDraft, string>;

  constructor() {
    super("beatiq_offline_v1");
    this.version(1).stores({
      drafts: "visitId, userId, outletCode, syncStatus, updatedAt",
    });
  }
}

let dbInstance: BeatIqOfflineDatabase | null = null;

export function getOfflineDb(): BeatIqOfflineDatabase | null {
  if (typeof window === "undefined") return null;
  if (!dbInstance) {
    dbInstance = new BeatIqOfflineDatabase();
  }
  return dbInstance;
}

export async function saveOfflineDraft(draft: OfflineVisitDraft): Promise<void> {
  const db = getOfflineDb();
  if (!db) return;
  await db.drafts.put({ ...draft, updatedAt: new Date().toISOString() });
}

export async function listUserOfflineDrafts(userId: string): Promise<OfflineVisitDraft[]> {
  const db = getOfflineDb();
  if (!db) return [];
  return db.drafts.where("userId").equals(userId).reverse().sortBy("updatedAt");
}

export async function deleteOfflineDraft(visitId: string): Promise<void> {
  const db = getOfflineDb();
  if (!db) return;
  await db.drafts.delete(visitId);
}

export async function countPendingDrafts(userId: string): Promise<number> {
  const db = getOfflineDb();
  if (!db) return 0;
  const all = await db.drafts.where("userId").equals(userId).toArray();
  return all.filter((d) => d.syncStatus !== "SYNCED").length;
}
