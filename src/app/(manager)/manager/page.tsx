"use client";

import React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ArrowRight } from "lucide-react";
import { Badge, Button, Card, CardContent, CardHeader, Skeleton } from "@/components/ui/primitives";
import { useAuth } from "@/components/shared/providers";
import { formatInrCompact, formatMonthLabel, formatNumber } from "@/lib/format";
import type { DataQualitySummary } from "@/types/domain";

export interface ManagerOverviewData {
  dataFreshnessMonth: string;
  kpis: {
    totalOutlets: number;
    highPriorityCount: number;
    highPriorityVisitedCount: number;
    decliningCount: number;
    noRecentBillingCount: number;
    missingCoordsCount: number;
    unvisitedCount: number;
    legacyVisitsTotal: number;
    newlySubmittedVisits: number;
    needsReviewCount: number;
    openFollowUpsCount: number;
    overdueFollowUpsCount: number;
    commitmentsCount: number;
  };
  monthlyBillingSeries: Array<{
    month: string;
    activeOutlets: number;
    totalValueInr: number;
    units: number;
  }>;
  territories: Array<{
    territoryId: string;
    territoryName: string;
    bdmName: string;
    totalOutlets: number;
    activeLatestMonth: number;
    decliningCount: number;
    noRecentBilling: number;
    legacyVisits: number;
    newAppVisits: number;
    needsReview: number;
  }>;
  dataQuality: DataQualitySummary;
}

export default function ManagerOverviewPage() {
  const { user } = useAuth();
  const query = useQuery({
    queryKey: ["manager-overview"],
    queryFn: async () => {
      const res = await fetch("/api/v1/manager/overview");
      if (!res.ok) throw new Error("Failed to load overview");
      const json = (await res.json()) as { data: ManagerOverviewData };
      return json.data;
    },
    enabled: user?.role === "MANAGER",
  });

  if (query.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-56" />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  if (query.isError || !query.data) {
    return (
      <Card className="border-rose-200 bg-rose-50">
        <CardContent className="p-4 text-sm text-rose-800">
          Could not load manager overview.
        </CardContent>
      </Card>
    );
  }

  const { kpis, monthlyBillingSeries, dataFreshnessMonth } = query.data;
  const chartData = monthlyBillingSeries.map((m) => ({
    month: formatMonthLabel(m.month).split(" ")[0],
    activeOutlets: m.activeOutlets,
    valueCr: Number((m.totalValueInr / 10_000_000).toFixed(2)),
    units: m.units,
  }));

  const cards = [
    {
      label: "Total Registered Outlets",
      value: formatNumber(kpis.totalOutlets),
      sub: `${kpis.missingCoordsCount} missing master GPS`,
      tone: "text-slate-900",
    },
    {
      label: "High-Priority Outlets",
      value: formatNumber(kpis.highPriorityCount),
      sub: `${kpis.highPriorityVisitedCount} covered by BeatIQ visits`,
      tone: "text-rose-700",
    },
    {
      label: "Declining Billing (MoM ≤ -20%)",
      value: formatNumber(kpis.decliningCount),
      sub: `Through ${formatMonthLabel(dataFreshnessMonth)}`,
      tone: "text-amber-700",
    },
    {
      label: "No Recent / No Billing History",
      value: formatNumber(kpis.noRecentBillingCount),
      sub: "Needs field diagnosis",
      tone: "text-rose-700",
    },
    {
      label: "Newly Submitted BeatIQ Visits",
      value: formatNumber(kpis.newlySubmittedVisits),
      sub: `${kpis.needsReviewCount} requiring evidence review`,
      tone: "text-blue-700",
    },
    {
      label: "Legacy Historical Visits",
      value: formatNumber(kpis.legacyVisitsTotal),
      sub: "Unverified (visit-log.csv)",
      tone: "text-slate-600",
    },
    {
      label: "Open Follow-ups",
      value: formatNumber(kpis.openFollowUpsCount),
      sub: `${kpis.overdueFollowUpsCount} overdue`,
      tone: kpis.overdueFollowUpsCount > 0 ? "text-rose-700" : "text-slate-900",
    },
    {
      label: "Confirmed Order Commitments",
      value: formatNumber(kpis.commitmentsCount),
      sub: "Captured in BeatIQ visits",
      tone: "text-emerald-700",
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Management Overview
          </h1>
          <p className="text-xs text-slate-600">
            All Tamil Nadu territories · Billing data through{" "}
            <span className="font-semibold">{formatMonthLabel(dataFreshnessMonth)}</span> · Historical
            visits strictly separated from new BeatIQ evidence.
          </p>
        </div>
        <div className="flex gap-2">
          <Link href="/manager/reviews">
            <Button variant="primary" size="sm">
              Review Queue ({kpis.needsReviewCount})
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </Link>
        </div>
      </div>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cards.map((c) => (
          <Card key={c.label}>
            <CardContent className="p-4">
              <div className="text-[11px] font-medium text-slate-500">{c.label}</div>
              <div className={`mt-1 text-2xl font-bold ${c.tone}`}>{c.value}</div>
              <div className="mt-0.5 text-[11px] text-slate-500">{c.sub}</div>
            </CardContent>
          </Card>
        ))}
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">
                Active Billing Outlets by Month
              </h2>
              <Badge variant="amber">457 → 279 (-39%)</Badge>
            </div>
            <p className="text-[11px] text-slate-500">
              Unique outlets with billing value &gt; ₹0 (billing-monthly.csv)
            </p>
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="month" tick={{ fontSize: 12, fill: "#475569" }} />
                <YAxis tick={{ fontSize: 12, fill: "#475569" }} domain={[0, 500]} />
                <Tooltip />
                <Line
                  type="monotone"
                  dataKey="activeOutlets"
                  name="Active Outlets"
                  stroke="#e11d48"
                  strokeWidth={2.5}
                  dot={{ r: 4 }}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <h2 className="text-sm font-semibold text-slate-900">
              Monthly Billing Value (₹ Crores)
            </h2>
            <p className="text-[11px] text-slate-500">
              Latest month total: {formatInrCompact(monthlyBillingSeries[monthlyBillingSeries.length - 1]?.totalValueInr ?? 0)}
            </p>
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="month" tick={{ fontSize: 12, fill: "#475569" }} />
                <YAxis tick={{ fontSize: 12, fill: "#475569" }} tickFormatter={(v) => `₹${v}Cr`} />
                <Tooltip formatter={(val: number) => [`₹${val} Cr`, "Billing Value"]} />
                <Bar dataKey="valueCr" fill="#1d4ed8" radius={[6, 6, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
