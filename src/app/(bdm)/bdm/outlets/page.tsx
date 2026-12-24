"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, CalendarPlus, Check, MapPinOff, Search } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  EmptyState,
  Input,
  Select,
  Skeleton,
} from "@/components/ui/primitives";
import { PriorityBadge, TrendBadge } from "@/components/shared/evidence-badges";
import { useAuth, useLocale } from "@/components/shared/providers";
import { formatInrCompact, formatMonthLabel, getMondayOfWeek } from "@/lib/format";
import type { BeatPlan } from "@/types/domain";
import type { OutletListItem } from "@/infrastructure/database/local-repository";

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = (await res.json()) as { data: T };
  return json.data;
}

export default function BdmOutletsPage() {
  const { user } = useAuth();
  const { t } = useLocale();
  const queryClient = useQueryClient();
  const weekStart = getMondayOfWeek();

  const [search, setSearch] = useState("");
  const [outletType, setOutletType] = useState("");
  const [priorityTier, setPriorityTier] = useState("");
  const [trend, setTrend] = useState("");
  const [sortBy, setSortBy] = useState<"priority" | "billing" | "name">("priority");
  const [page, setPage] = useState(1);

  const params = new URLSearchParams({
    sortBy,
    page: String(page),
    pageSize: "20",
  });
  if (search.trim()) params.set("search", search.trim());
  if (outletType) params.set("outletType", outletType);
  if (priorityTier) params.set("priorityTier", priorityTier);
  if (trend) params.set("trend", trend);

  const outletsQuery = useQuery({
    queryKey: ["outlets", params.toString()],
    queryFn: () =>
      fetchJson<{
        items: OutletListItem[];
        total: number;
        page: number;
        pageSize: number;
        dataFreshnessMonth: string;
      }>(`/api/v1/outlets?${params.toString()}`),
    enabled: Boolean(user),
  });

  const beatPlanQuery = useQuery({
    queryKey: ["beat-plan", weekStart],
    queryFn: () => fetchJson<BeatPlan>(`/api/v1/beat-plans?weekStartDate=${weekStart}`),
    enabled: Boolean(user?.bdmId),
  });

  const savePlanMutation = useMutation({
    mutationFn: async (nextCodes: string[]) => {
      const res = await fetch("/api/v1/beat-plans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ weekStartDate: weekStart, outletCodes: nextCodes }),
      });
      if (!res.ok) throw new Error("Could not save beat plan");
      return (await res.json()) as { data: BeatPlan };
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["beat-plan", weekStart] });
    },
  });

  const plannedSet = new Set(beatPlanQuery.data?.outletCodes ?? []);

  function toggleInPlan(code: string) {
    const current = [...plannedSet];
    const next = plannedSet.has(code) ? current.filter((c) => c !== code) : [...current, code];
    savePlanMutation.mutate(next);
  }

  const total = outletsQuery.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / 20));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-bold text-slate-900">Territory Outlets</h1>
          <p className="text-xs text-slate-500">
            {total} outlets in scope · {plannedSet.size} selected in weekly beat plan
          </p>
        </div>
      </div>

      <Card>
        <CardContent className="space-y-3 p-3.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
            <Input
              placeholder="Search outlet name, code (e.g. OA0215), or owner..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="pl-9"
            />
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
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
              <option value="">All Priority</option>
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
            <Select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as "priority" | "billing" | "name")}
            >
              <option value="priority">Sort: Priority</option>
              <option value="billing">Sort: 6M Billing</option>
              <option value="name">Sort: Name</option>
            </Select>
          </div>
        </CardContent>
      </Card>

      {outletsQuery.isLoading ? (
        <div className="space-y-2.5">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : (outletsQuery.data?.items.length ?? 0) === 0 ? (
        <EmptyState
          title="No matching outlets"
          description="Try clearing one of the filters or search terms."
        />
      ) : (
        <div className="space-y-2.5">
          {outletsQuery.data?.items.map(({ outlet, billing, priority }) => {
            const inPlan = plannedSet.has(outlet.externalOutletCode);
            return (
              <Card key={outlet.externalOutletCode}>
                <CardContent className="space-y-2.5 p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-[11px] text-slate-500">
                          {outlet.externalOutletCode}
                        </span>
                        <Badge variant="slate">{outlet.outletType}</Badge>
                        {outlet.coordinatesMissing && (
                          <Badge variant="amber">
                            <MapPinOff className="h-3 w-3" /> No GPS
                          </Badge>
                        )}
                      </div>
                      <Link
                        href={`/bdm/outlets/${outlet.externalOutletCode}`}
                        className="mt-1 block truncate text-sm font-semibold text-slate-900 hover:text-blue-700"
                      >
                        {outlet.displayName}
                      </Link>
                      <p className="text-xs text-slate-500">
                        {outlet.territoryName} · {formatMonthLabel(billing.latestMonth)}:{" "}
                        {billing.latestValue !== null ? formatInrCompact(billing.latestValue) : "Missing"} · 6M:{" "}
                        {formatInrCompact(billing.sixMonthTotalValue)}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <PriorityBadge priority={priority} />
                      <TrendBadge trend={billing.trend} />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {user?.bdmId && (
                      <Button
                        size="sm"
                        variant={inPlan ? "outline" : "ghost"}
                        onClick={() => toggleInPlan(outlet.externalOutletCode)}
                        disabled={savePlanMutation.isPending}
                      >
                        {inPlan ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-700" /> In Plan
                          </>
                        ) : (
                          <>
                            <CalendarPlus className="h-3.5 w-3.5" /> Add to Plan
                          </>
                        )}
                      </Button>
                    )}
                    <Link
                      href={`/bdm/outlets/${outlet.externalOutletCode}`}
                      className="ml-auto"
                    >
                      <Button size="sm" variant="outline">
                        {t.bdm.viewIntel}
                      </Button>
                    </Link>
                    <Link href={`/bdm/outlets/${outlet.externalOutletCode}/visit`}>
                      <Button size="sm" variant="primary">
                        {t.bdm.startVisit}
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Button>
                    </Link>
                  </div>
                </CardContent>
              </Card>
            );
          })}

          <div className="flex items-center justify-between pt-2 text-xs text-slate-600">
            <Button
              size="sm"
              variant="outline"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
            >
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
      )}
    </div>
  );
}
