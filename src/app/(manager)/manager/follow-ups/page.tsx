"use client";

import React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { CheckSquare, Clock } from "lucide-react";
import { Card, CardContent, EmptyState, Skeleton } from "@/components/ui/primitives";
import { FollowUpStatusBadge } from "@/components/shared/evidence-badges";
import { useAuth } from "@/components/shared/providers";
import { formatDateIst } from "@/lib/format";
import type { FollowUpRecord } from "@/types/domain";

export default function ManagerFollowUpsPage() {
  const { user } = useAuth();
  const query = useQuery({
    queryKey: ["manager-follow-ups"],
    queryFn: async () => {
      const res = await fetch("/api/v1/follow-ups");
      if (!res.ok) throw new Error("Failed to load follow-ups");
      const json = (await res.json()) as { data: { items: FollowUpRecord[] } };
      return json.data.items;
    },
    enabled: user?.role === "MANAGER",
  });

  const today = new Date().toISOString().slice(0, 10);
  const items = query.data ?? [];

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Territory Commitments & Follow-ups
        </h1>
        <p className="text-xs text-slate-600">
          Generated from confirmed BDM visit outcomes across Tamil Nadu.
        </p>
      </div>

      {query.isLoading ? (
        <Skeleton className="h-48 w-full" />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<CheckSquare className="h-8 w-8" />}
          title="No follow-ups recorded yet"
          description="Follow-ups are created automatically whenever a BDM submits a visit with a follow-up commitment date."
        />
      ) : (
        <Card>
          <CardContent className="overflow-x-auto p-0">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Outlet</th>
                  <th className="px-4 py-3 font-semibold">BDM</th>
                  <th className="px-4 py-3 font-semibold">Commitment</th>
                  <th className="px-4 py-3 font-semibold">Due Date</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((fu) => {
                  const overdue =
                    (fu.status === "OPEN" || fu.status === "IN_PROGRESS") && fu.dueDate < today;
                  return (
                    <tr key={fu.id}>
                      <td className="px-4 py-3 font-medium text-slate-900">
                        <Link
                          href={`/bdm/outlets/${fu.outletCode}`}
                          className="hover:text-blue-700 hover:underline"
                        >
                          {fu.outletName} ({fu.outletCode})
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-slate-700">{fu.assignedBdmCode}</td>
                      <td className="px-4 py-3 text-slate-700">
                        <div>{fu.description}</div>
                        {fu.outcomeNote && (
                          <div className="mt-0.5 text-[11px] text-slate-500">
                            Outcome: {fu.outcomeNote}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3 text-slate-400" />
                          {formatDateIst(fu.dueDate)}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <FollowUpStatusBadge status={fu.status} isOverdue={overdue} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
