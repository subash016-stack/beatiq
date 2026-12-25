"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  CalendarCheck,
  CheckSquare,
  ClipboardList,
  Globe,
  RefreshCw,
  Store,
  User,
  WifiOff,
} from "lucide-react";
import { useAuth, useLocale, useOfflineSync } from "@/components/shared/providers";
import { cn } from "@/lib/utils";

export default function BdmLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, loading } = useAuth();
  const { locale, setLocale, t } = useLocale();
  const { isOnline, pendingCount, isSyncing, syncNow } = useOfflineSync();

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/login");
    } else if (!loading && user?.role === "MANAGER") {
      // Allow managers to inspect outlet intelligence detail routes if navigated directly,
      // otherwise default them to /manager
      if (!pathname.startsWith("/bdm/outlets/")) {
        router.replace("/manager");
      }
    }
  }, [loading, user, pathname, router]);

  const navItems = [
    { href: "/bdm", label: t.nav.today, icon: CalendarCheck, match: (p: string) => p === "/bdm" },
    {
      href: "/bdm/outlets",
      label: t.nav.outlets,
      icon: Store,
      match: (p: string) => p.startsWith("/bdm/outlets"),
    },
    {
      href: "/bdm/visits",
      label: t.nav.visits,
      icon: ClipboardList,
      match: (p: string) => p.startsWith("/bdm/visits"),
    },
    {
      href: "/bdm/follow-ups",
      label: t.nav.followUps,
      icon: CheckSquare,
      match: (p: string) => p.startsWith("/bdm/follow-ups"),
    },
    {
      href: "/bdm/profile",
      label: t.nav.profile,
      icon: User,
      match: (p: string) => p.startsWith("/bdm/profile"),
    },
  ];

  return (
    <div className="min-h-screen bg-slate-50 pb-20">
      <header className="pt-safe sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-2 px-4 py-2.5">
          <div className="min-w-0">
            <Link href={user?.role === "MANAGER" ? "/manager" : "/bdm"} className="flex items-center gap-2">
              <span className="text-base font-bold tracking-tight text-slate-900">BeatIQ</span>
              {user?.territoryName && (
                <span className="truncate rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                  {user.territoryName}
                </span>
              )}
            </Link>
          </div>

          <div className="flex items-center gap-2">
            {pendingCount > 0 && (
              <button
                type="button"
                onClick={() => void syncNow()}
                disabled={!isOnline || isSyncing}
                className="inline-flex min-h-[32px] items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 text-[11px] font-semibold text-amber-900 disabled:opacity-60"
              >
                <RefreshCw className={cn("h-3 w-3", isSyncing && "animate-spin")} />
                {pendingCount}
              </button>
            )}

            <button
              type="button"
              onClick={() => setLocale(locale === "en" ? "ta" : "en")}
              className="inline-flex min-h-[32px] items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
              aria-label="Toggle language"
            >
              <Globe className="h-3.5 w-3.5 text-slate-500" />
              {locale === "en" ? "தமிழ்" : "EN"}
            </button>
          </div>
        </div>

        {!isOnline && (
          <div className="border-t border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900">
            <div className="mx-auto flex max-w-3xl items-center gap-2">
              <WifiOff className="h-4 w-4 shrink-0" />
              <span>{t.bdm.offlineBanner}</span>
            </div>
          </div>
        )}
      </header>

      <main className="mx-auto max-w-3xl px-4 py-4">{children}</main>

      <nav className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto grid max-w-3xl grid-cols-5">
          {navItems.map((item) => {
            const active = item.match(pathname);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex min-h-[56px] min-w-0 flex-col items-center justify-center gap-0.5 overflow-hidden px-1 text-[10px] font-medium transition-colors sm:text-[11px]",
                  active ? "text-blue-700" : "text-slate-500 hover:text-slate-800"
                )}
              >
                <Icon className={cn("h-5 w-5 shrink-0", active && "text-blue-700")} />
                <span className="max-w-full truncate">{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
