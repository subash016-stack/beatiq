"use client";

import React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, FileSpreadsheet } from "lucide-react";
import { Badge, Card, CardContent, CardHeader, Skeleton } from "@/components/ui/primitives";
import { useAuth } from "@/components/shared/providers";
import type { ManagerOverviewData } from "../page";

export default function ManagerDataQualityPage() {
  const { user } = useAuth();
  const query = useQuery({
    queryKey: ["manager-overview"],
    queryFn: async () => {
      const res = await fetch("/api/v1/manager/overview");
      if (!res.ok) throw new Error("Failed to load data quality report");
      const json = (await res.json()) as { data: ManagerOverviewData };
      return json.data;
    },
    enabled: user?.role === "MANAGER",
  });

  if (query.isLoading) return <Skeleton className="h-96 w-full" />;
  const dq = query.data?.dataQuality;
  if (!dq) return null;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Dataset Quality & Provenance
        </h1>
        <p className="text-xs text-slate-600">
          Live profile computed directly from the supplied Intersect CSVs. Full report written to{" "}
          <code className="rounded bg-slate-100 px-1 py-0.5 font-mono">docs/DATA-QUALITY.md</code>.
        </p>
      </div>

      {/* Source Files */}
      <Card>
        <CardHeader>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <FileSpreadsheet className="h-4 w-4 text-slate-500" /> Supplied Source Files
          </h2>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {dq.sourceFiles.map((f) => (
            <div key={f.name} className="rounded-lg border border-slate-200 p-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono font-semibold text-slate-900">{f.name}</span>
                {f.present ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                ) : (
                  <AlertTriangle className="h-4 w-4 text-amber-600" />
                )}
              </div>
              <div className="mt-1 text-slate-600">
                {f.present ? `${f.rowCount} rows` : "Not supplied"}
              </div>
              {f.note && (
                <div className={`mt-1 text-[11px] ${f.present ? "text-slate-600" : "text-amber-800"}`}>
                  {f.note}
                </div>
              )}
            </div>
          ))}
        </CardContent>
      </Card>

      {/* Quality Counters */}
      <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-4">
        {dq.bdms && (
          <Card>
            <CardHeader>
              <h2 className="text-sm font-semibold text-slate-900">bdms.csv</h2>
            </CardHeader>
            <CardContent className="space-y-1.5 text-xs text-slate-700">
              <Row label="Source" value={dq.bdms.source === "csv" ? "Authoritative CSV" : "Derived fallback"} />
              <Row label="Total / Unique Codes" value={`${dq.bdms.total} / ${dq.bdms.uniqueCodes}`} />
              <Row label="Missing Phones" value={dq.bdms.missingPhone} warn={dq.bdms.missingPhone > 0} />
              <Row label="Invalid Phones" value={dq.bdms.invalidPhone} warn={dq.bdms.invalidPhone > 0} />
              <Row label="Missing Joined Date" value={dq.bdms.missingJoinedDate} warn={dq.bdms.missingJoinedDate > 0} />
              <Row label="Territory Aliases" value={dq.bdms.normalizedAliases.length} />
              <Row
                label="Cross-Territory Visits"
                value={`${dq.bdms.crossTerritoryVisitsCount} (${dq.bdms.outletsWithCrossTerritoryVisits} outlets)`}
                warn={dq.bdms.crossTerritoryVisitsCount > 0}
              />
              <Row
                label="Unmatched Visit BDMs"
                value={dq.bdms.unmatchedVisitBdmCodes.length}
                warn={dq.bdms.unmatchedVisitBdmCodes.length > 0}
              />
            </CardContent>
          </Card>
        )}
        <Card>
          <CardHeader>
            <h2 className="text-sm font-semibold text-slate-900">outlets.csv</h2>
          </CardHeader>
          <CardContent className="space-y-1.5 text-xs text-slate-700">
            <Row label="Total / Unique Codes" value={`${dq.outlets.total} / ${dq.outlets.uniqueCodes}`} />
            <Row label="Missing Names" value={dq.outlets.missingName} warn />
            <Row label="Missing Phones" value={dq.outlets.missingPhone} warn />
            <Row label='Invalid Phone ("0")' value={dq.outlets.invalidPhoneZero} warn />
            <Row label="Missing Credit Days" value={dq.outlets.missingCreditDays} />
            <Row label="Missing GPS Pairs" value={dq.outlets.missingCoordinates} warn />
            <Row label="Blank Status" value={dq.outlets.blankStatus} />
            <Row
              label="Shared-Coordinate Groups"
              value={`${dq.outlets.sharedCoordinateGroups} (${dq.outlets.sharedCoordinateOutlets} outlets)`}
              warn
            />
            <Row label="Raw Town Spellings" value={`${dq.outlets.rawTownVariantCount} → 12 territories`} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <h2 className="text-sm font-semibold text-slate-900">billing-monthly.csv</h2>
          </CardHeader>
          <CardContent className="space-y-1.5 text-xs text-slate-700">
            <Row label="Total Rows" value={dq.billing.totalRows} />
            <Row label="Unique Billed Outlets" value={dq.billing.uniqueOutletsWithBilling} />
            <Row label="Outlets with NO Billing Rows" value={dq.billing.outletsWithNoBilling} warn />
            <Row label="Duplicate Outlet-Month" value={dq.billing.duplicateOutletMonth} />
            <Row label="Invalid Foreign Keys" value={dq.billing.invalidOutletReferences} />
            <Row label="Explicit Zero Rows (0, 0)" value={dq.billing.zeroRows} warn />
            <Row label="Negative Rows" value={dq.billing.negativeRows} />
            <Row label="Billing Coverage" value={`${dq.billing.months[0]} → ${dq.billing.months[dq.billing.months.length - 1]}`} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <h2 className="text-sm font-semibold text-slate-900">visit-log.csv (Legacy)</h2>
          </CardHeader>
          <CardContent className="space-y-1.5 text-xs text-slate-700">
            <Row label="Total Rows / Unique IDs" value={`${dq.visits.totalRows} / ${dq.visits.uniqueVisitIds}`} />
            <Row label="Unvisited Outlets" value={dq.visits.unvisitedOutlets} />
            <Row label="Missing Remarks" value={dq.visits.missingRemarks} warn />
            <Row label="Missing Duration" value={dq.visits.missingDuration} warn />
            <Row label="Missing Purpose" value={dq.visits.missingPurpose} />
            <Row label="Ambiguous Dates (≤12/≤12)" value={dq.visits.ambiguousDatesAssumingDmy} warn />
            <Row label="Off-Hours Check-ins" value={dq.visits.anomalousCheckInHoursCount} warn />
            <Row label="Shop Closed / Owner Away" value={`${dq.visits.shopClosedRemarks} / ${dq.visits.ownerUnavailableRemarks}`} />
            <Row label="Multi-BDM Outlets" value={dq.visits.outletsVisitedByMultipleBdms} />
          </CardContent>
        </Card>
      </div>

      {/* Verified Demo Candidates */}
      <Card>
        <CardHeader>
          <h2 className="text-sm font-semibold text-slate-900">
            Verified Real Demo Candidates (from supplied CSVs)
          </h2>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2">
          {dq.demoCandidates.map((dc) => (
            <div key={dc.outletCode} className="rounded-lg border border-slate-200 p-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <Link
                  href={`/bdm/outlets/${dc.outletCode}`}
                  className="font-semibold text-slate-900 hover:text-blue-700 hover:underline"
                >
                  {dc.outletName} ({dc.outletCode})
                </Link>
                <Badge variant="blue">{dc.label}</Badge>
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">
                {dc.town} · {dc.type}
              </div>
              <p className="mt-1.5 text-slate-700">{dc.reason}</p>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* Limitations */}
      <Card>
        <CardHeader>
          <h2 className="text-sm font-semibold text-slate-900">Honest Data Limitations</h2>
        </CardHeader>
        <CardContent>
          <ul className="list-disc space-y-1 pl-5 text-xs text-slate-700">
            {dq.limitations.map((lim, i) => (
              <li key={i}>{lim}</li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}

function Row({ label, value, warn }: { label: string; value: string | number; warn?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-2 border-b border-slate-50 py-1 last:border-0">
      <span className="text-slate-600">{label}</span>
      <span className={`font-semibold ${warn ? "text-amber-800" : "text-slate-900"}`}>{value}</span>
    </div>
  );
}
