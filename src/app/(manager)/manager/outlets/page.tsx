"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { MapPinOff, Search } from "lucide-react";
import { Badge, Button, Card, CardContent, Input, Select, Skeleton } from "@/components/ui/primitives";
import { PriorityBadge, TrendBadge } from "@/components/shared/evidence-badges";
import { useAuth } from "@/components/shared/providers";
import { formatInrCompact, formatMonthLabel } from "@/lib/format";
import type { OutletListItem } from "@/infrastructure/database/local-repository";

export default function ManagerOutletsPage() {
  const { user } = useAuth();
  const [search, setSearch] = useState("");
  const [territoryId, setTerritoryId] = useState("");
  const [outletType, setOutletType] = useState("");
  const [priorityTier, setPriorityTier] = useState("");
  const [trend, setTrend] = useState("");
  const [page, setPage] = useState(1);

  React.useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const tid = sp.get("territoryId");
    if (tid) setTerritoryId(tid);
  }, []);

  const params = new URLSearchParams({
    sortBy: "priority",
    page: String(page),
    pageSize: "25",
  });
  if (search.trim()) params.set("search", search.trim());
  if (territoryId) params.set("territoryId", territoryId);
  if (outletType) params.set("outletType", outletType);
  if (priorityTier) params.set("priorityTier", priorityTier);
  if (trend) params.set("trend", trend);

  const query = useQuery({
    queryKey: ["manager-outlets", params.toString()],
    queryFn: async () => {
      const res = await fetch(`/api/v1/outlets?${params.toString()}`);
      if (!res.ok) throw new Error("Could not load outlets");
      const json = (await res.json()) as {
        data: { items: OutletListItem[]; total: number; dataFreshnessMonth: string };
      };
      return json.data;
    },
    enabled: user?.role === "MANAGER",
  });

  const total = query.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / 25));

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Outlet Intelligence</h1>
        <p className="text-xs text-slate-600">
          {total} outlets across all Tamil Nadu territories
        </p>
      </div>

      <Card>
        <CardContent className="grid gap-2 p-3.5 sm:grid-cols-4">
          <div className="relative sm:col-span-1">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
            <Input
              placeholder="Search name, code, town..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="pl-9"
            />
          </div>
          <Select
            value={outletType}
            onChange={(e) => {
              setOutletType(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Types</option>
            <option value="General Trade">General Trade</option>
            <option value="Mobile Specialist">Mobile Specialist</option>
            <option value="Premium Reseller">Premium Reseller</option>
            <option value="Multi-Yard">Multi-Yard</option>
          </Select>
          <Select
            value={priorityTier}
            onChange={(e) => {
              setPriorityTier(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Priorities</option>
            <option value="HIGH">High</option>
            <option value="MEDIUM">Medium</option>
            <option value="LOW">Low</option>
          </Select>
          <Select
            value={trend}
            onChange={(e) => {
              setTrend(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Trends</option>
            <option value="DECLINING">Declining</option>
            <option value="NO_RECENT_BILLING">No Recent Billing</option>
            <option value="NO_HISTORY">No History</option>
            <option value="STABLE">Stable</option>
            <option value="GROWING">Growing</option>
          </Select>
        </CardContent>
      </Card>

      {query.isLoading ? (
        <Skeleton className="h-96 w-full" />
      ) : (
        <Card>
          <CardContent className="overflow-x-auto p-0">
            <table className="w-full min-w-[760px] text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Outlet</th>
                  <th className="px-4 py-3 font-semibold">Territory</th>
                  <th className="px-4 py-3 font-semibold">Type / Status</th>
                  <th className="px-4 py-3 text-right font-semibold">
                    {formatMonthLabel(query.data?.dataFreshnessMonth ?? "2026-07")}
                  </th>
                  <th className="px-4 py-3 text-right font-semibold">6M Total</th>
                  <th className="px-4 py-3 font-semibold">Trend</th>
                  <th className="px-4 py-3 font-semibold">Priority</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(query.data?.items ?? []).map(({ outlet, billing, priority }) => (
                  <tr key={outlet.externalOutletCode} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <Link
                        href={`/bdm/outlets/${outlet.externalOutletCode}`}
                        className="font-semibold text-slate-900 hover:text-blue-700 hover:underline"
                      >
                        {outlet.displayName}
                      </Link>
                      <div className="flex items-center gap-1.5 font-mono text-[11px] text-slate-500">
                        {outlet.externalOutletCode}
                        {outlet.coordinatesMissing && (
                          <span className="inline-flex items-center gap-0.5 text-amber-700">
                            <MapPinOff className="h-3 w-3" /> no GPS
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-700">{outlet.territoryName}</td>
                    <td className="px-4 py-3">
                      <div className="text-slate-800">{outlet.outletType}</div>
                      <Badge variant={outlet.normalizedStatus === "active" ? "emerald" : "slate"}>
                        {outlet.normalizedStatus}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right font-medium text-slate-900">
                      {billing.latestValue !== null ? formatInrCompact(billing.latestValue) : "Missing"}
                    </td>
                    <td className="px-4 py-3 text-right text-slate-700">
                      {formatInrCompact(billing.sixMonthTotalValue)}
                    </td>
                    <td className="px-4 py-3">
                      <TrendBadge trend={billing.trend} />
                    </td>
                    <td className="px-4 py-3">
                      <PriorityBadge priority={priority} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      <div className="flex items-center justify-between text-xs text-slate-600">
        <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
          Previous
        </Button>
        <span>
          Page {page} of {totalPages}
        </span>
        <Button
          size="sm"
          variant="outline"
          disabled={page >= totalPages}
          onClick={() => setPage((p) => p + 1)}
        >
          Next
        </Button>
      </div>
    </div>
  );
}
