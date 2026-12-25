"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Clock } from "lucide-react";
import {
  Button,
  Card,
  CardContent,
  EmptyState,
  Input,
  Skeleton,
} from "@/components/ui/primitives";
import { FollowUpStatusBadge } from "@/components/shared/evidence-badges";
import { useAuth } from "@/components/shared/providers";
import { formatDateIst } from "@/lib/format";
import type { FollowUpRecord } from "@/types/domain";

export default function BdmFollowUpsPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [notesById, setNotesById] = useState<Record<string, string>>({});

  const followUpsQuery = useQuery({
    queryKey: ["follow-ups"],
    queryFn: async () => {
      const res = await fetch("/api/v1/follow-ups");
      if (!res.ok) throw new Error("Could not load follow-ups");
      const json = (await res.json()) as { data: { items: FollowUpRecord[] } };
      return json.data;
    },
    enabled: Boolean(user),
  });

  const patchMutation = useMutation({
    mutationFn: async (input: {
      id: string;
      status: FollowUpRecord["status"];
      outcomeNote?: string;
    }) => {
      const res = await fetch(`/api/v1/follow-ups/${input.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: input.status, outcomeNote: input.outcomeNote }),
      });
      if (!res.ok) throw new Error("Failed to update follow-up");
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["follow-ups"] });
      void queryClient.invalidateQueries({ queryKey: ["recommendations"] });
    },
  });

  const today = new Date().toISOString().slice(0, 10);
  const items = Array.isArray(followUpsQuery.data?.items) ? followUpsQuery.data.items : [];

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-bold text-slate-900">Commitments & Follow-ups</h1>
        <p className="text-xs text-slate-500">
          Completing a follow-up records the action; outlet reactivation requires subsequent billing data.
        </p>
      </div>

      {followUpsQuery.isLoading ? (
        <Skeleton className="h-28 w-full" />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<CheckCircle2 className="h-8 w-8" />}
          title="No follow-ups recorded yet"
          description="When you record a follow-up date during a visit, it appears here automatically."
        />
      ) : (
        <div className="space-y-3">
          {items.map((fu) => {
            const overdue =
              (fu.status === "OPEN" || fu.status === "IN_PROGRESS") && fu.dueDate < today;
            const isOpen = fu.status === "OPEN" || fu.status === "IN_PROGRESS";
            return (
              <Card key={fu.id}>
                <CardContent className="space-y-2.5 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <Link
                        href={`/bdm/outlets/${fu.outletCode}`}
                        className="text-sm font-semibold text-slate-900 hover:text-blue-700"
                      >
                        {fu.outletName} ({fu.outletCode})
                      </Link>
                      <p className="mt-1 text-xs text-slate-700">{fu.description}</p>
                      <div className="mt-1 flex items-center gap-1 text-[11px] text-slate-500">
                        <Clock className="h-3 w-3" /> Due {formatDateIst(fu.dueDate)} ·{" "}
                        {fu.actionType.replace(/_/g, " ")}
                      </div>
                    </div>
                    <FollowUpStatusBadge status={fu.status} isOverdue={overdue} />
                  </div>

                  {fu.outcomeNote && (
                    <div className="rounded bg-slate-50 p-2 text-xs text-slate-700">
                      Outcome: {fu.outcomeNote}
                    </div>
                  )}

                  {isOpen && (
                    <div className="space-y-2 pt-1">
                      <Input
                        placeholder="Short completion outcome note..."
                        value={notesById[fu.id] ?? ""}
                        onChange={(e) =>
                          setNotesById((prev) => ({ ...prev, [fu.id]: e.target.value }))
                        }
                        className="min-h-[38px] text-xs"
                      />
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          variant="primary"
                          disabled={patchMutation.isPending}
                          onClick={() =>
                            patchMutation.mutate({
                              id: fu.id,
                              status: "COMPLETED",
                              outcomeNote: notesById[fu.id]?.trim() || "Completed during follow-up",
                            })
                          }
                        >
                          Mark Completed
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={patchMutation.isPending}
                          onClick={() =>
                            patchMutation.mutate({
                              id: fu.id,
                              status: "CANCELLED",
                              outcomeNote: notesById[fu.id]?.trim() || "Cancelled",
                            })
                          }
                        >
                          Cancel
                        </Button>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
