"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, RefreshCw, Trash2, WifiOff } from "lucide-react";
import { Badge, Button, Card, CardContent, EmptyState, Skeleton } from "@/components/ui/primitives";
import { SignalBadge, SyncBadge, VerificationBadge } from "@/components/shared/evidence-badges";
import { useAuth, useOfflineSync } from "@/components/shared/providers";
import {
  deleteOfflineDraft,
  listUserOfflineDrafts,
  type OfflineVisitDraft,
} from "@/infrastructure/offline/db";
import { syncSingleDraft } from "@/lib/sync-draft";
import { formatDateTimeIst } from "@/lib/format";
import type { AppVisitRecord } from "@/types/domain";

export default function BdmVisitsPage() {
  const { user } = useAuth();
  const { isOnline, refreshPendingCount } = useOfflineSync();
  const queryClient = useQueryClient();
  const [drafts, setDrafts] = useState<OfflineVisitDraft[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadDrafts = useCallback(async () => {
    if (!user) return;
    const all = await listUserOfflineDrafts(user.userId);
    setDrafts(all.filter((d) => d.syncStatus !== "SYNCED"));
  }, [user]);

  useEffect(() => {
    void loadDrafts();
  }, [loadDrafts]);

  const visitsQuery = useQuery({
    queryKey: ["visits"],
    queryFn: async () => {
      const res = await fetch("/api/v1/visits");
      if (!res.ok) throw new Error("Failed to load visits");
      const json = (await res.json()) as { data: { items: AppVisitRecord[] } };
      return json.data;
    },
    enabled: Boolean(user),
  });

  async function handleRetry(draft: OfflineVisitDraft) {
    setBusyId(draft.visitId);
    try {
      await syncSingleDraft(draft);
      await loadDrafts();
      await refreshPendingCount();
      await queryClient.invalidateQueries({ queryKey: ["visits"] });
      await queryClient.invalidateQueries({ queryKey: ["follow-ups"] });
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(visitId: string) {
    await deleteOfflineDraft(visitId);
    await loadDrafts();
    await refreshPendingCount();
  }

  const submitted = Array.isArray(visitsQuery.data?.items) ? visitsQuery.data.items : [];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-lg font-bold text-slate-900">Visits & Offline Drafts</h1>
        <p className="text-xs text-slate-500">
          Offline synchronization state is tracked separately from visit verification status.
        </p>
      </div>

      {/* Offline / Unsynced Drafts */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">
            Local Device Drafts ({drafts.length})
          </h2>
          {!isOnline && (
            <Badge variant="amber">
              <WifiOff className="h-3 w-3" /> Offline
            </Badge>
          )}
        </div>

        {drafts.length === 0 ? (
          <Card>
            <CardContent className="p-4 text-xs text-slate-500">
              No pending offline drafts on this device.
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-2.5">
            {drafts.map((d) => (
              <Card key={d.visitId} className="border-amber-200">
                <CardContent className="space-y-2 p-3.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="font-mono text-[11px] text-slate-500">{d.outletCode}</div>
                      <div className="text-sm font-semibold text-slate-900">{d.outletName}</div>
                      <div className="text-[11px] text-slate-500">
                        Saved {formatDateTimeIst(d.updatedAt)} · Retries: {d.retryCount}
                      </div>
                    </div>
                    <SyncBadge status={d.syncStatus} />
                  </div>
                  {d.lastError && (
                    <div className="rounded bg-rose-50 p-2 text-[11px] text-rose-800">
                      {d.lastError}
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="primary"
                      disabled={!isOnline || busyId === d.visitId}
                      onClick={() => void handleRetry(d)}
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${busyId === d.visitId ? "animate-spin" : ""}`}
                      />
                      Retry Sync
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void handleDelete(d.visitId)}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-rose-600" /> Discard
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </section>

      {/* Submitted Server Visits */}
      <section className="space-y-2.5">
        <h2 className="text-sm font-semibold text-slate-900">
          Submitted BeatIQ Visits ({submitted.length})
        </h2>

        {visitsQuery.isLoading ? (
          <Skeleton className="h-28 w-full" />
        ) : submitted.length === 0 ? (
          <EmptyState
            icon={<CheckCircle2 className="h-8 w-8" />}
            title="No submitted visits yet"
            description="Start a visit from Today or Outlets to capture checklist responses, GPS, and storefront evidence."
            action={
              <Link href="/bdm">
                <Button size="sm" variant="primary">
                  View Recommended Outlets
                </Button>
              </Link>
            }
          />
        ) : (
          <div className="space-y-3">
            {submitted.map((v) => (
              <Card key={v.id}>
                <CardContent className="space-y-2.5 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="font-mono text-[11px] text-slate-500">
                        {v.outletCode} · UUID {v.id.slice(0, 8)}…
                      </div>
                      <Link
                        href={`/bdm/outlets/${v.outletCode}`}
                        className="text-sm font-semibold text-slate-900 hover:text-blue-700"
                      >
                        {v.outletName}
                      </Link>
                      <div className="text-[11px] text-slate-500">
                        Received {formatDateTimeIst(v.serverReceivedAt)}
                      </div>
                    </div>
                    <VerificationBadge status={v.verificationStatus} />
                  </div>

                  {v.outcome.notes && <p className="text-xs text-slate-700">{v.outcome.notes}</p>}

                  <div className="flex flex-wrap gap-1.5">
                    {v.signals.map((sig, i) => (
                      <div key={i} className="inline-flex items-center gap-1 rounded bg-slate-50 px-2 py-1 text-[10px]">
                        <span className="font-medium text-slate-700">{sig.signal}:</span>
                        <SignalBadge status={sig.status} />
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
