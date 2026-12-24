"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Globe, LogOut, RefreshCw, ShieldCheck, User } from "lucide-react";
import { Badge, Button, Card, CardContent, CardHeader } from "@/components/ui/primitives";
import { useAuth, useLocale, useOfflineSync } from "@/components/shared/providers";

export default function BdmProfilePage() {
  const router = useRouter();
  const { user, logout } = useAuth();
  const { locale, setLocale } = useLocale();
  const { isOnline, pendingCount, isSyncing, syncNow } = useOfflineSync();
  const [confirmLogout, setConfirmLogout] = useState(false);

  async function handleLogout() {
    if (pendingCount > 0 && !confirmLogout) {
      setConfirmLogout(true);
      return;
    }
    await logout();
    router.replace("/login");
  }

  return (
    <div className="space-y-4">
      <h1 className="text-lg font-bold text-slate-900">Profile & Settings</h1>

      <Card>
        <CardContent className="flex items-start gap-3 p-4">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-slate-900 text-white">
            <User className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="text-base font-semibold text-slate-900">{user?.name ?? "—"}</div>
            <div className="text-xs text-slate-500">{user?.email ?? "—"}</div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <Badge variant="blue">{user?.role ?? "BDM"}</Badge>
              {user?.bdmCode && <Badge variant="slate">{user.bdmCode}</Badge>}
              {user?.territoryName && <Badge variant="emerald">{user.territoryName}</Badge>}
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Globe className="h-4 w-4 text-slate-500" /> Language / மொழி
          </h2>
        </CardHeader>
        <CardContent className="flex gap-2">
          <Button
            variant={locale === "en" ? "primary" : "outline"}
            onClick={() => setLocale("en")}
            className="flex-1"
          >
            English
          </Button>
          <Button
            variant={locale === "ta" ? "primary" : "outline"}
            onClick={() => setLocale("ta")}
            className="flex-1"
          >
            தமிழ் (Tamil)
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <ShieldCheck className="h-4 w-4 text-slate-500" /> Offline Storage & Sync
          </h2>
        </CardHeader>
        <CardContent className="space-y-3 text-xs text-slate-700">
          <div className="flex items-center justify-between">
            <span>Network status</span>
            <Badge variant={isOnline ? "emerald" : "amber"}>{isOnline ? "Online" : "Offline"}</Badge>
          </div>
          <div className="flex items-center justify-between">
            <span>Unsynced drafts (this user only)</span>
            <Badge variant={pendingCount > 0 ? "amber" : "emerald"}>{pendingCount}</Badge>
          </div>
          <p className="text-[11px] text-slate-500">
            Offline drafts are partitioned by authenticated user ID in IndexedDB so shared devices never expose another BDM&apos;s drafts.
          </p>
          {pendingCount > 0 && (
            <Button
              size="sm"
              variant="secondary"
              disabled={!isOnline || isSyncing}
              onClick={() => void syncNow()}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? "animate-spin" : ""}`} />
              Sync Pending Drafts
            </Button>
          )}
        </CardContent>
      </Card>

      {confirmLogout && (
        <Card className="border-amber-300 bg-amber-50">
          <CardContent className="flex items-start gap-2.5 p-4 text-xs text-amber-950">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <div>
              You have <strong>{pendingCount}</strong> unsynced draft(s). They remain safely stored on this device under your account, and won&apos;t be visible to other users. Click Sign Out again to confirm.
            </div>
          </CardContent>
        </Card>
      )}

      <Button variant="outline" className="w-full" onClick={() => void handleLogout()}>
        <LogOut className="h-4 w-4" />
        {confirmLogout ? "Confirm Sign Out" : "Sign Out"}
      </Button>
    </div>
  );
}
