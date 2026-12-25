"use client";

import React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Badge, Card, CardContent, Skeleton } from "@/components/ui/primitives";
import { useAuth } from "@/components/shared/providers";
import type { ManagerOverviewData } from "../page";

export default function ManagerTerritoriesPage() {
  const { user } = useAuth();
  const query = useQuery({
    queryKey: ["manager-overview"],
    queryFn: async () => {
      const res = await fetch("/api/v1/manager/overview");
      if (!res.ok) throw new Error("Failed to load territories");
      const json = (await res.json()) as { data: ManagerOverviewData };
      return json.data;
    },
    enabled: user?.role === "MANAGER",
  });

  if (query.isLoading) {
    return <Skeleton className="h-96 w-full" />;
  }

  const territories = query.data?.territories ?? [];

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Territory Coverage</h1>
        <p className="text-xs text-slate-600">
          {query.data?.dataQuality.outlets.rawTownVariantCount ?? 40} raw town spellings normalized into{" "}
          {territories.length || 12} Tamil Nadu territories.{" "}
          {query.data?.dataQuality.bdms?.source === "csv"
            ? "Authoritative BDM master loaded from bdms.csv."
            : "BDMs derived from visit-log.csv (bdms.csv not supplied)."}
        </p>
      </div>

      <Card>
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full min-w-[760px] text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Territory</th>
                <th className="px-4 py-3 font-semibold">
                  {query.data?.dataQuality.bdms?.source === "csv" ? "Assigned BDM" : "Derived BDM"}
                </th>
                <th className="px-4 py-3 text-right font-semibold">Outlets</th>
                <th className="px-4 py-3 text-right font-semibold">Active Latest</th>
                <th className="px-4 py-3 text-right font-semibold">Declining</th>
                <th className="px-4 py-3 text-right font-semibold">No Recent Billing</th>
                <th className="px-4 py-3 text-right font-semibold">Legacy Visits*</th>
                <th className="px-4 py-3 text-right font-semibold">New App Visits</th>
                <th className="px-4 py-3 text-right font-semibold">Needs Review</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {territories.map((t) => (
                <tr key={t.territoryId} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-semibold text-slate-900">
                    <Link
                      href={`/manager/outlets?territoryId=${t.territoryId}`}
                      className="hover:text-blue-700 hover:underline"
                    >
                      {t.territoryName}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-slate-700">{t.bdmName}</td>
                  <td className="px-4 py-3 text-right font-medium text-slate-900">{t.totalOutlets}</td>
                  <td className="px-4 py-3 text-right text-emerald-700">{t.activeLatestMonth}</td>
                  <td className="px-4 py-3 text-right text-amber-700">{t.decliningCount}</td>
                  <td className="px-4 py-3 text-right text-rose-700">{t.noRecentBilling}</td>
                  <td className="px-4 py-3 text-right text-slate-500">{t.legacyVisits}</td>
                  <td className="px-4 py-3 text-right font-semibold text-blue-700">
                    {t.newAppVisits}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {t.needsReview > 0 ? (
                      <Badge variant="rose">{t.needsReview}</Badge>
                    ) : (
                      <span className="text-slate-400">0</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
      <p className="text-[11px] text-slate-500">
        * Legacy visits are historical rows from visit-log.csv and are not verified by BeatIQ multi-signal evidence.
      </p>
    </div>
  );
}
