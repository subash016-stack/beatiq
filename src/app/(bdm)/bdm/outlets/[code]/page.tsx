"use client";

import React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Info,
  MapPin,
  MapPinOff,
  Phone,
  Users,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Badge, Button, Card, CardContent, CardHeader, Skeleton } from "@/components/ui/primitives";
import {
  FollowUpStatusBadge,
  PriorityBadge,
  TrendBadge,
  VerificationBadge,
} from "@/components/shared/evidence-badges";
import { useLocale } from "@/components/shared/providers";
import { formatDateIst, formatInr, formatInrCompact, formatMonthLabel } from "@/lib/format";
import type {
  AppVisitRecord,
  BillingIntelligence,
  ChecklistDefinition,
  FollowUpRecord,
  LegacyVisitRecord,
  Outlet,
  PrioritySnapshot,
} from "@/types/domain";

interface OutletIntelResponse {
  outlet: Outlet;
  billing: BillingIntelligence;
  priority: PrioritySnapshot;
  checklist: ChecklistDefinition;
  legacyVisits: LegacyVisitRecord[];
  appVisits: AppVisitRecord[];
  followUps: FollowUpRecord[];
  sharedOutlets: Array<{ externalOutletCode: string; displayName: string; territoryName: string }>;
}

export default function OutletIntelligencePage() {
  const params = useParams<{ code: string }>();
  const code = params.code;
  const { locale, t } = useLocale();

  const intelQuery = useQuery({
    queryKey: ["outlet-intel", code],
    queryFn: async () => {
      const res = await fetch(`/api/v1/outlets/${encodeURIComponent(code)}/intelligence`);
      if (!res.ok) {
        const err = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
        throw new Error(err?.error?.message ?? `HTTP ${res.status}`);
      }
      const json = (await res.json()) as { data: OutletIntelResponse };
      return json.data;
    },
    enabled: Boolean(code),
  });

  if (intelQuery.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-44 w-full" />
        <Skeleton className="h-64 w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  if (intelQuery.isError || !intelQuery.data) {
    return (
      <div className="space-y-3">
        <Link href="/bdm/outlets" className="inline-flex items-center gap-1 text-xs font-medium text-blue-700">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to outlets
        </Link>
        <Card className="border-rose-200 bg-rose-50">
          <CardContent className="p-4 text-sm text-rose-800">
            {intelQuery.error instanceof Error
              ? intelQuery.error.message
              : "Could not load outlet intelligence."}
          </CardContent>
        </Card>
      </div>
    );
  }

  const { outlet, billing, priority, checklist, legacyVisits, appVisits, followUps, sharedOutlets } =
    intelQuery.data;

  const statusContradiction =
    (outlet.normalizedStatus === "dormant" || outlet.normalizedStatus === "inactive") &&
    (billing.latestValue ?? 0) > 0;

  const activeNoBillingContradiction =
    outlet.normalizedStatus === "active" && billing.trend === "NO_RECENT_BILLING";

  const chartData = billing.months.map((m) => ({
    month: formatMonthLabel(m.month),
    valueLakhs: m.value !== null ? Number((m.value / 100_000).toFixed(2)) : 0,
    status: m.status,
    rawValue: m.value,
    units: m.units,
  }));

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <Link
          href="/bdm/outlets"
          className="inline-flex min-h-[36px] items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" /> Outlets
        </Link>
        <Link href={`/bdm/outlets/${outlet.externalOutletCode}/visit`}>
          <Button variant="primary" size="md">
            {t.bdm.startVisit}
            <ArrowRight className="h-4 w-4" />
          </Button>
        </Link>
      </div>

      {/* Outlet Header Card */}
      <Card>
        <CardContent className="space-y-3 p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-mono text-xs text-slate-500">{outlet.externalOutletCode}</span>
                <Badge variant="slate">{outlet.outletType}</Badge>
                <Badge variant={outlet.normalizedStatus === "active" ? "emerald" : "amber"}>
                  Master Status: {outlet.rawStatus || "Blank"}
                </Badge>
              </div>
              <h1 className="mt-1.5 text-xl font-bold text-slate-900">{outlet.displayName}</h1>
              <p className="text-xs text-slate-600">
                {outlet.territoryName} (raw: <span className="font-mono">{outlet.rawTown}</span>) · Credit:{" "}
                {outlet.creditType === "COD"
                  ? "COD"
                  : outlet.creditType === "DAYS"
                    ? `${outlet.creditDays} days`
                    : "Unknown"}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 sm:flex-col sm:items-end">
              <PriorityBadge priority={priority} />
              <TrendBadge trend={billing.trend} />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 border-t border-slate-100 pt-3 text-xs text-slate-700 sm:grid-cols-3">
            <div className="flex items-center gap-1.5">
              <Users className="h-3.5 w-3.5 text-slate-400" />
              <span>Owner: {outlet.ownerName || "Unknown"}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <Phone className="h-3.5 w-3.5 text-slate-400" />
              <span>{outlet.phone ?? (outlet.phoneInvalid ? "Invalid (0)" : "Not recorded")}</span>
            </div>
            <div className="flex items-center gap-1.5">
              {outlet.coordinatesMissing ? (
                <>
                  <MapPinOff className="h-3.5 w-3.5 text-amber-600" />
                  <span className="text-amber-800">Master GPS missing</span>
                </>
              ) : (
                <>
                  <MapPin className="h-3.5 w-3.5 text-emerald-600" />
                  <span className="font-mono text-[11px]">
                    {outlet.latitude?.toFixed(5)}, {outlet.longitude?.toFixed(5)}
                  </span>
                </>
              )}
            </div>
          </div>

          {(statusContradiction || activeNoBillingContradiction) && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <span>
                {statusContradiction
                  ? `Data discrepancy: Master status is "${outlet.rawStatus}", yet ${formatMonthLabel(billing.latestMonth)} billing was ${formatInr(billing.latestValue)}.`
                  : `Data discrepancy: Master status is "${outlet.rawStatus}", yet no billing records exist for the latest ${billing.consecutiveMissingRecentMonths} month(s).`}
              </span>
            </div>
          )}

          {sharedOutlets.length > 0 && (
            <div className="flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-900">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-blue-700" />
              <div>
                <strong>Shared GPS Coordinates (Adjacent Shop):</strong> Shares exact coordinates with{" "}
                {sharedOutlets.map((s) => `${s.externalOutletCode} (${s.displayName})`).join(", ")}.
                GPS alone is insufficient here — capture a clear storefront photo showing the nameboard.
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Billing Intelligence Chart */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">{t.bdm.salesPerformance}</h2>
              <p className="text-[11px] text-slate-500">
                Source: billing-monthly.csv (freshness through {formatMonthLabel(billing.dataFreshnessMonth)})
              </p>
            </div>
            <div className="text-right text-xs">
              <div className="font-semibold text-slate-900">
                6M Total: {formatInrCompact(billing.sixMonthTotalValue)}
              </div>
              <div className="text-[11px] text-slate-500">
                MoM:{" "}
                {billing.momChangePct !== null ? (
                  <span
                    className={
                      billing.momChangePct < 0
                        ? "font-semibold text-rose-700"
                        : "font-semibold text-emerald-700"
                    }
                  >
                    {billing.momChangePct > 0 ? "+" : ""}
                    {billing.momChangePct}%
                  </span>
                ) : (
                  "Unavailable"
                )}
              </div>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: "#475569" }} />
                <YAxis
                  tick={{ fontSize: 11, fill: "#475569" }}
                  tickFormatter={(v) => `₹${v}L`}
                />
                <Tooltip
                  formatter={(value: number, _name: string, props: { payload?: { status?: string; rawValue?: number | null; units?: number | null } }) => {
                    const p = props?.payload;
                    if (p?.status === "MISSING_RECORD") return ["No CSV row (missing)", "Billing"];
                    if (p?.status === "CONFIRMED_ZERO") return ["₹0 (confirmed zero row)", "Billing"];
                    return [`${formatInr(p?.rawValue ?? value * 100_000)} (${p?.units ?? 0} units)`, "Billing"];
                  }}
                />
                <Bar dataKey="valueLakhs" radius={[6, 6, 0, 0]} isAnimationActive={false}>
                  {chartData.map((entry, idx) => (
                    <Cell
                      key={`cell-${idx}`}
                      fill={
                        entry.status === "BILLED"
                          ? "#1d4ed8"
                          : entry.status === "CONFIRMED_ZERO"
                            ? "#f59e0b"
                            : "#e2e8f0"
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center text-[11px] sm:grid-cols-6">
            {billing.months.map((m) => (
              <div
                key={m.month}
                className={`rounded-lg border px-2 py-1.5 ${
                  m.status === "BILLED"
                    ? "border-blue-100 bg-blue-50/60"
                    : m.status === "CONFIRMED_ZERO"
                      ? "border-amber-200 bg-amber-50"
                      : "border-dashed border-slate-300 bg-slate-50"
                }`}
              >
                <div className="font-medium text-slate-600">{formatMonthLabel(m.month).split(" ")[0]}</div>
                <div className="mt-0.5 font-semibold text-slate-900">
                  {m.status === "BILLED"
                    ? formatInrCompact(m.value)
                    : m.status === "CONFIRMED_ZERO"
                      ? "₹0 (Row)"
                      : "No Row"}
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-3 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-sm bg-blue-700" /> Billed
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-sm bg-amber-500" /> Confirmed Zero Row
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-sm border border-dashed border-slate-400 bg-slate-200" /> Missing CSV Record
            </span>
          </div>
          <p className="text-[11px] text-slate-500">
            Note: Credit terms ({outlet.rawCreditDays || "blank"}) do not indicate outstanding payment balances.
          </p>
        </CardContent>
      </Card>

      {/* Explainable Priority Breakdown */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Why Visit This Outlet?</h2>
              <p className="text-[11px] text-slate-500">
                Heuristic scoring {priority.scoringVersion}
                {priority.weightsRedistributed ? " · Weights redistributed for unavailable factors" : ""}
              </p>
            </div>
            <PriorityBadge priority={priority} />
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="space-y-2">
            {priority.factors.map((f) => (
              <div key={f.key} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-800">
                    {f.label}{" "}
                    <span className="text-[11px] font-normal text-slate-500">
                      (weight {Math.round(f.effectiveWeight * 100)}%)
                    </span>
                  </span>
                  <span className="font-semibold text-slate-900">
                    {f.available ? `${Math.round(f.rawScore ?? 0)} / 100` : "N/A"}
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full rounded-full ${
                      !f.available
                        ? "bg-slate-300"
                        : (f.rawScore ?? 0) >= 70
                          ? "bg-rose-500"
                          : (f.rawScore ?? 0) >= 40
                            ? "bg-amber-500"
                            : "bg-emerald-500"
                    }`}
                    style={{ width: `${f.available ? Math.min(100, Math.max(2, f.rawScore ?? 0)) : 0}%` }}
                  />
                </div>
                <p className="text-[11px] text-slate-500">{f.detail}</p>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Checklist Preview */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                {locale === "ta" ? checklist.titleTa : checklist.title}
              </h2>
              <p className="text-[11px] text-slate-500">
                {locale === "ta" ? checklist.objectiveTa : checklist.objective}
              </p>
            </div>
            <Badge variant="blue">{checklist.items.length} / 5 items</Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-2">
          {checklist.items.map((item, idx) => (
            <div key={item.id} className="flex items-start gap-2.5 rounded-lg bg-slate-50 p-2.5 text-xs">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-900 text-[10px] font-bold text-white">
                {idx + 1}
              </span>
              <span className="text-slate-800">{locale === "ta" ? item.promptTa : item.prompt}</span>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* Active Follow-ups */}
      {followUps.length > 0 && (
        <Card>
          <CardHeader>
            <h2 className="text-sm font-semibold text-slate-900">Commitments & Follow-ups</h2>
          </CardHeader>
          <CardContent className="space-y-2">
            {followUps.map((f) => (
              <div key={f.id} className="flex items-start justify-between gap-2 rounded-lg border border-slate-100 p-3 text-xs">
                <div>
                  <div className="font-medium text-slate-900">{f.description}</div>
                  <div className="mt-1 flex items-center gap-1 text-[11px] text-slate-500">
                    <Clock className="h-3 w-3" /> Due {formatDateIst(f.dueDate)}
                  </div>
                </div>
                <FollowUpStatusBadge status={f.status} />
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* New App Visits vs Legacy Historical Visits */}
      {appVisits.length > 0 && (
        <Card>
          <CardHeader>
            <h2 className="text-sm font-semibold text-slate-900">
              Verified BeatIQ Visits ({appVisits.length})
            </h2>
          </CardHeader>
          <CardContent className="space-y-2">
            {appVisits.map((v) => (
              <div key={v.id} className="rounded-lg border border-slate-100 p-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-medium text-slate-900">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                    {formatDateIst(v.submittedAt)} · {v.bdmName}
                  </div>
                  <VerificationBadge status={v.verificationStatus} />
                </div>
                {v.outcome.notes && <p className="mt-1.5 text-slate-700">{v.outcome.notes}</p>}
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900">
              Historical Visit Log ({legacyVisits.length})
            </h2>
            <Badge variant="slate">Legacy · Unverified</Badge>
          </div>
          <p className="text-[11px] text-slate-500">
            Imported from visit-log.csv. Separated from newly captured BeatIQ evidence visits.
          </p>
        </CardHeader>
        <CardContent className="space-y-2">
          {legacyVisits.length === 0 ? (
            <p className="text-xs text-slate-500">No historical visits recorded in visit-log.csv.</p>
          ) : (
            legacyVisits.slice(0, 8).map((lv) => (
              <div key={lv.id} className="rounded-lg border border-slate-100 bg-slate-50/70 p-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <span className="font-medium text-slate-800">
                    {formatDateIst(lv.visitDate)} · {lv.bdmName} ({lv.bdmCode})
                  </span>
                  <span className="text-[11px] text-slate-500">
                    {lv.checkIn ?? "No time"} · {lv.durationMins ? `${lv.durationMins}m` : "No duration"}
                  </span>
                </div>
                <div className="mt-1 text-[11px] text-slate-600">
                  Purpose: {lv.purpose ?? "Missing"} · Remarks: {lv.remarks ?? "Missing"}
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <div className="sticky bottom-20 z-20 pt-2">
        <Link href={`/bdm/outlets/${outlet.externalOutletCode}/visit`}>
          <Button variant="primary" size="lg" className="w-full shadow-lg">
            {t.bdm.startVisit} · {outlet.externalOutletCode}
            <ArrowRight className="h-4 w-4" />
          </Button>
        </Link>
      </div>
    </div>
  );
}
