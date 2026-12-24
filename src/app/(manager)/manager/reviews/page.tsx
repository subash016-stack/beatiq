"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, MapPin, ShieldCheck } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  EmptyState,
  Input,
  Skeleton,
} from "@/components/ui/primitives";
import { SignalBadge, VerificationBadge } from "@/components/shared/evidence-badges";
import { useAuth } from "@/components/shared/providers";
import { formatDateTimeIst } from "@/lib/format";
import type { AppVisitRecord } from "@/types/domain";

export default function ManagerReviewsPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [notesById, setNotesById] = useState<Record<string, string>>({});

  const query = useQuery({
    queryKey: ["manager-exceptions"],
    queryFn: async () => {
      const res = await fetch("/api/v1/manager/exceptions");
      if (!res.ok) throw new Error("Could not load visits for review");
      const json = (await res.json()) as { data: { items: AppVisitRecord[] } };
      return json.data.items;
    },
    enabled: user?.role === "MANAGER",
  });

  const reviewMutation = useMutation({
    mutationFn: async (input: {
      visitId: string;
      decision: "APPROVED" | "NEEDS_FOLLOW_UP" | "LOCATION_APPROVED" | "DISMISSED";
      notes: string;
    }) => {
      const res = await fetch(`/api/v1/manager/exceptions/${input.visitId}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision: input.decision, notes: input.notes }),
      });
      if (!res.ok) throw new Error("Could not submit review decision");
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["manager-exceptions"] });
      void queryClient.invalidateQueries({ queryKey: ["manager-overview"] });
    },
  });

  const items = query.data ?? [];

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Visit Evidence Review Queue
        </h1>
        <p className="text-xs text-slate-600">
          Exceptions are heuristic signals — review supporting photo, GPS uncertainty, timestamps, and duplicate hashes before making a decision. BeatIQ never automatically accuses a BDM of fraud.
        </p>
      </div>

      {query.isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<ShieldCheck className="h-8 w-8" />}
          title="No submitted BeatIQ visits yet"
          description="Sign in as a BDM (e.g. Prakash M in Madurai) and submit a visit to see multi-signal evidence appear here for review."
        />
      ) : (
        <div className="space-y-4">
          {items.map((v) => {
            const ev = v.evidence[0];
            const hasProposal = ev?.proposedOutletLat != null && ev?.proposedOutletLng != null;
            return (
              <Card key={v.id}>
                <CardHeader>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={`/bdm/outlets/${v.outletCode}`}
                          className="text-base font-semibold text-slate-900 hover:text-blue-700"
                        >
                          {v.outletName} ({v.outletCode})
                        </Link>
                        <Badge variant="slate">{v.territoryName}</Badge>
                      </div>
                      <p className="text-xs text-slate-500">
                        {v.bdmName} ({v.bdmCode}) · Client check-in:{" "}
                        {formatDateTimeIst(v.clientCheckedInAt)} · Server received:{" "}
                        {formatDateTimeIst(v.serverReceivedAt)}
                      </p>
                    </div>
                    <VerificationBadge status={v.verificationStatus} />
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid gap-4 md:grid-cols-3">
                    <div className="md:col-span-1">
                      {ev?.previewDataUrl ? (
                        <div className="space-y-1.5">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={ev.previewDataUrl}
                            alt={`Storefront photo for ${v.outletCode}`}
                            className="aspect-video w-full rounded-lg border border-slate-200 object-cover"
                          />
                          <div className="text-[11px] text-slate-500">
                            Source: {ev.captureSource} · SHA-256:{" "}
                            <span className="font-mono">{ev.imageHashSha256?.slice(0, 12) ?? "—"}</span>
                          </div>
                          {ev.duplicateOfVisitId && (
                            <div className="flex items-start gap-1.5 rounded bg-rose-50 p-2 text-[11px] text-rose-800">
                              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                              Exact duplicate SHA-256 matched visit {ev.duplicateOfVisitId.slice(0, 8)}…
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="flex aspect-video items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 text-xs text-slate-500">
                          No storefront photograph uploaded
                        </div>
                      )}
                    </div>

                    <div className="space-y-3 md:col-span-2">
                      <div className="grid gap-2 sm:grid-cols-2">
                        {v.signals.map((sig, i) => (
                          <div
                            key={i}
                            className="rounded-lg border border-slate-100 bg-slate-50 p-2.5 text-xs"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-slate-800">{sig.signal}</span>
                              <SignalBadge status={sig.status} />
                            </div>
                            <p className="mt-1 text-[11px] text-slate-600">{sig.summary}</p>
                          </div>
                        ))}
                      </div>

                      {ev && (
                        <div className="flex flex-wrap gap-3 text-xs text-slate-600">
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3.5 w-3.5" />
                            {ev.latitude !== null && ev.longitude !== null
                              ? `${ev.latitude.toFixed(5)}, ${ev.longitude.toFixed(5)} (±${ev.gpsAccuracyMeters ?? "?"}m)`
                              : "GPS not captured"}
                          </span>
                          {ev.outletDistanceMeters !== null && (
                            <span>
                              Distance: <strong>{Math.round(ev.outletDistanceMeters)}m</strong>
                            </span>
                          )}
                          {hasProposal && (
                            <Badge variant="blue">
                              Proposed master coords: {ev.proposedOutletLat?.toFixed(5)},{" "}
                              {ev.proposedOutletLng?.toFixed(5)}
                            </Badge>
                          )}
                        </div>
                      )}

                      {v.outcome.notes && (
                        <div className="rounded-lg border border-slate-200 bg-white p-2.5 text-xs text-slate-800">
                          <strong>BDM Note:</strong> {v.outcome.notes}
                        </div>
                      )}
                      {v.exceptionReason && (
                        <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
                          <strong>Exception Reason:</strong> {v.exceptionReason}
                        </div>
                      )}

                      {v.reviewDecision && (
                        <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-2.5 text-xs text-emerald-900">
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                          <div>
                            <strong>{v.reviewDecision.decision}</strong> by{" "}
                            {v.reviewDecision.reviewedByName} ({formatDateTimeIst(v.reviewDecision.reviewedAt)})
                            {v.reviewDecision.notes ? ` — ${v.reviewDecision.notes}` : ""}
                          </div>
                        </div>
                      )}

                      <div className="space-y-2 border-t border-slate-100 pt-3">
                        <Input
                          placeholder="Reviewer note (optional)..."
                          value={notesById[v.id] ?? ""}
                          onChange={(e) =>
                            setNotesById((prev) => ({ ...prev, [v.id]: e.target.value }))
                          }
                          className="min-h-[38px] text-xs"
                        />
                        <div className="flex flex-wrap gap-2">
                          <Button
                            size="sm"
                            variant="primary"
                            disabled={reviewMutation.isPending}
                            onClick={() =>
                              reviewMutation.mutate({
                                visitId: v.id,
                                decision: "APPROVED",
                                notes: notesById[v.id] ?? "",
                              })
                            }
                          >
                            Approve Visit
                          </Button>
                          {hasProposal && (
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={reviewMutation.isPending}
                              onClick={() =>
                                reviewMutation.mutate({
                                  visitId: v.id,
                                  decision: "LOCATION_APPROVED",
                                  notes:
                                    notesById[v.id] ||
                                    "Approved proposed master outlet coordinates.",
                                })
                              }
                            >
                              Approve Master Location
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={reviewMutation.isPending}
                            onClick={() =>
                              reviewMutation.mutate({
                                visitId: v.id,
                                decision: "NEEDS_FOLLOW_UP",
                                notes: notesById[v.id] ?? "",
                              })
                            }
                          >
                            Request Follow-up
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={reviewMutation.isPending}
                            onClick={() =>
                              reviewMutation.mutate({
                                visitId: v.id,
                                decision: "DISMISSED",
                                notes: notesById[v.id] ?? "",
                              })
                            }
                          >
                            Dismiss Flag
                          </Button>
                        </div>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
