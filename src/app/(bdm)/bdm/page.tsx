"use client";

import React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Clock,
  MapPinOff,
  RefreshCw,
} from "lucide-react";
import { Badge, Button, Card, CardContent, Skeleton } from "@/components/ui/primitives";
import { PriorityBadge, TrendBadge, FollowUpStatusBadge } from "@/components/shared/evidence-badges";
import { useAuth, useLocale, useOfflineSync } from "@/components/shared/providers";
import { formatDateIst, formatInrCompact, formatMonthLabel, getMondayOfWeek } from "@/lib/format";
import type { AppVisitRecord, BeatPlan, FollowUpRecord } from "@/types/domain";
import type { OutletListItem } from "@/infrastructure/database/local-repository";

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = (await res.json()) as { data: T };
  return json.data;
}

export default function BdmTodayPage() {
  const { user } = useAuth();
  const { t } = useLocale();
  const { isOnline, pendingCount, isSyncing, syncNow } = useOfflineSync();
  const weekStart = getMondayOfWeek();

  const recsQuery = useQuery({
    queryKey: ["recommendations"],
    queryFn: () =>
      fetchJson<{ items: OutletListItem[]; total: number; dataFreshnessMonth: string }>(
        "/api/v1/recommendations?limit=8"
      ),
    enabled: Boolean(user),
  });

  const beatPlanQuery = useQuery({
    queryKey: ["beat-plan", weekStart],
    queryFn: () => fetchJson<BeatPlan>(`/api/v1/beat-plans?weekStartDate=${weekStart}`),
    enabled: Boolean(user?.bdmId),
  });

  const followUpsQuery = useQuery({
    queryKey: ["follow-ups"],
    queryFn: () => fetchJson<{ items: FollowUpRecord[] }>("/api/v1/follow-ups"),
    enabled: Boolean(user),
  });

  const visitsQuery = useQuery({
    queryKey: ["visits"],
    queryFn: () => fetchJson<{ items: AppVisitRecord[] }>("/api/v1/visits"),
    enabled: Boolean(user),
  });

  const todayIso = new Date().toISOString().slice(0, 10);
  const openFollowUps = (followUpsQuery.data?.items ?? []).filter(
    (f) => f.status === "OPEN" || f.status === "IN_PROGRESS"
  );
  const submittedVisits = visitsQuery.data?.items ?? [];
  const plannedCodes = beatPlanQuery.data?.outletCodes ?? [];
  const freshness = recsQuery.data?.dataFreshnessMonth ?? "2026-07";

  return (
    <div className="space-y-5">
      <section className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">
            {user?.name ?? "BDM"}
          </h1>
          <p className="mt-0.5 text-xs text-slate-600">
            {user?.territoryName ?? "Territory"} · {t.bdm.billingFreshness}{" "}
            <span className="font-semibold text-slate-800">{formatMonthLabel(freshness)}</span>
          </p>
        </div>
        <Link href="/bdm/outlets">
          <Button size="sm" variant="outline">
            <CalendarDays className="h-4 w-4" />
            Plan Week ({plannedCodes.length})
          </Button>
        </Link>
      </section>

      {pendingCount > 0 && (
        <Card className="border-amber-300 bg-amber-50">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-3.5">
            <div className="flex items-center gap-2.5 text-sm text-amber-950">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
              <span>
                <strong>{pendingCount}</strong> unsynced visit draft(s) saved safely on this device.
              </span>
            </div>
            <Button
              size="sm"
              variant="primary"
              disabled={!isOnline || isSyncing}
              onClick={() => void syncNow()}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? "animate-spin" : ""}`} />
              {t.bdm.syncNow}
            </Button>
          </CardContent>
        </Card>
      )}

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card>
          <CardContent className="p-3.5">
            <div className="text-[11px] font-medium text-slate-500">Planned This Week</div>
            <div className="mt-1 text-2xl font-bold text-slate-900">{plannedCodes.length}</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3.5">
            <div className="text-[11px] font-medium text-slate-500">{t.bdm.pendingFollowUps}</div>
            <div className="mt-1 text-2xl font-bold text-slate-900">{openFollowUps.length}</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3.5">
            <div className="text-[11px] font-medium text-slate-500">{t.bdm.completedVisits}</div>
            <div className="mt-1 text-2xl font-bold text-slate-900">{submittedVisits.length}</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3.5">
            <div className="text-[11px] font-medium text-slate-500">{t.bdm.pendingSync}</div>
            <div className={`mt-1 text-2xl font-bold ${pendingCount > 0 ? "text-amber-700" : "text-emerald-700"}`}>
              {pendingCount}
            </div>
          </CardContent>
        </Card>
      </section>

      {plannedCodes.length > 0 && (
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">{t.bdm.todaysVisits} (Beat Plan)</h2>
            <Link href="/bdm/outlets" className="text-xs font-medium text-blue-700 hover:underline">
              Edit plan
            </Link>
          </div>
          <div className="flex flex-wrap gap-2">
            {plannedCodes.map((code) => (
              <Link
                key={code}
                href={`/bdm/outlets/${code}`}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 text-xs font-medium text-blue-900 hover:bg-blue-100"
              >
                <CheckCircle2 className="h-3.5 w-3.5 text-blue-700" />
                {code}
              </Link>
            ))}
          </div>
        </section>
      )}

      {openFollowUps.length > 0 && (
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">{t.bdm.pendingFollowUps}</h2>
            <Link href="/bdm/follow-ups" className="text-xs font-medium text-blue-700 hover:underline">
              View all
            </Link>
          </div>
          <div className="space-y-2">
            {openFollowUps.slice(0, 3).map((fu) => {
              const overdue = fu.dueDate < todayIso;
              return (
                <Card key={fu.id}>
                  <CardContent className="flex items-start justify-between gap-3 p-3.5">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={`/bdm/outlets/${fu.outletCode}`}
                          className="text-sm font-semibold text-slate-900 hover:text-blue-700"
                        >
                          {fu.outletName}
                        </Link>
                        <FollowUpStatusBadge status={fu.status} isOverdue={overdue} />
                      </div>
                      <p className="mt-1 text-xs text-slate-600">{fu.description}</p>
                      <div className="mt-1.5 flex items-center gap-1 text-[11px] text-slate-500">
                        <Clock className="h-3 w-3" />
                        Due {formatDateIst(fu.dueDate)}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </section>
      )}

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">{t.bdm.recommended}</h2>
            <p className="text-[11px] text-slate-500">
              Ranked deterministically from Intersect billing & legacy visit history
            </p>
          </div>
          <Link href="/bdm/outlets" className="text-xs font-medium text-blue-700 hover:underline">
            All outlets ({recsQuery.data?.total ?? "—"})
          </Link>
        </div>

        {recsQuery.isLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-32 w-full" />
            <Skeleton className="h-32 w-full" />
            <Skeleton className="h-32 w-full" />
          </div>
        ) : recsQuery.isError ? (
          <Card className="border-rose-200 bg-rose-50">
            <CardContent className="p-4 text-xs text-rose-800">
              Could not load recommendations. If offline, open a previously visited outlet or check saved drafts under Visits.
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-3">
            {(recsQuery.data?.items ?? []).map((item) => {
              const { outlet, billing, priority, lastLegacyVisit, openFollowUpCount } = item;
              return (
                <Card key={outlet.externalOutletCode} className="overflow-hidden">
                  <CardContent className="space-y-3 p-4">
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
                          {outlet.sharedCoordinatesWith.length > 0 && (
                            <Badge variant="blue">Shared Wall</Badge>
                          )}
                        </div>
                        <h3 className="mt-1 truncate text-base font-semibold text-slate-900">
                          {outlet.displayName}
                        </h3>
                        <p className="text-xs text-slate-500">
                          {outlet.territoryName} · Status: {outlet.normalizedStatus}
                          {openFollowUpCount > 0 ? ` · ${openFollowUpCount} open follow-up(s)` : ""}
                        </p>
                      </div>
                      <PriorityBadge priority={priority} />
                    </div>

                    <div className="grid grid-cols-2 gap-x-3 gap-y-2 rounded-lg bg-slate-50 p-2.5 text-xs sm:grid-cols-3">
                      <div>
                        <div className="text-[10px] uppercase text-slate-500">
                          {formatMonthLabel(billing.latestMonth)}
                        </div>
                        <div className="font-semibold text-slate-900">
                          {billing.latestValue !== null ? formatInrCompact(billing.latestValue) : "Missing"}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] uppercase text-slate-500">Last Visit</div>
                        <div className="font-medium text-slate-800">
                          {item.lastAppVisit
                            ? formatDateIst(item.lastAppVisit.submittedAt)
                            : lastLegacyVisit?.visitDate
                              ? `${formatDateIst(lastLegacyVisit.visitDate)}*`
                              : "None"}
                        </div>
                      </div>
                      <div className="col-span-2 sm:col-span-1">
                        <div className="text-[10px] uppercase text-slate-500">Trend</div>
                        <div className="mt-0.5">
                          <TrendBadge trend={billing.trend} />
                        </div>
                      </div>
                    </div>

                    {priority.explanations.length > 0 && (
                      <ul className="space-y-1 text-xs text-slate-700">
                        {priority.explanations.slice(0, 2).map((exp, idx) => (
                          <li key={idx} className="flex items-start gap-1.5">
                            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-blue-600" />
                            <span>{exp}</span>
                          </li>
                        ))}
                      </ul>
                    )}

                    <div className="flex items-center gap-2 pt-1">
                      <Link href={`/bdm/outlets/${outlet.externalOutletCode}`} className="flex-1">
                        <Button variant="outline" size="md" className="w-full">
                          {t.bdm.viewIntel}
                        </Button>
                      </Link>
                      <Link href={`/bdm/outlets/${outlet.externalOutletCode}/visit`} className="flex-1">
                        <Button variant="primary" size="md" className="w-full">
                          {t.bdm.startVisit}
                          <ArrowRight className="h-4 w-4" />
                        </Button>
                      </Link>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
            <p className="text-center text-[11px] text-slate-500">
              * Dates marked with an asterisk are historical legacy visit logs (unverified).
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
