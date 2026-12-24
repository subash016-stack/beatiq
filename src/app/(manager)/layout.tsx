"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  CheckSquare,
  Database,
  LayoutDashboard,
  LogOut,
  Map,
  ShieldAlert,
  Store,
} from "lucide-react";
import { useAuth } from "@/components/shared/providers";
import { cn } from "@/lib/utils";

const MANAGER_NAV = [
  { href: "/manager", label: "Overview", icon: LayoutDashboard, exact: true },
  { href: "/manager/territories", label: "Territories", icon: Map, exact: false },
  { href: "/manager/outlets", label: "Outlets", icon: Store, exact: false },
  { href: "/manager/reviews", label: "Visit Review", icon: ShieldAlert, exact: false },
  { href: "/manager/follow-ups", label: "Follow-ups", icon: CheckSquare, exact: false },
  { href: "/manager/data-quality", label: "Data Quality", icon: Database, exact: false },
];

export default function ManagerLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, loading, logout } = useAuth();

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/login");
    } else if (!loading && user?.role !== "MANAGER") {
      router.replace("/bdm");
    }
  }, [loading, user, router]);

  async function handleLogout() {
    await logout();
    router.replace("/login");
  }

  return (
    <div className="min-h-screen bg-slate-50 md:flex">
      {/* Desktop Sidebar */}
      <aside className="hidden w-60 shrink-0 flex-col border-r border-slate-200 bg-white md:flex">
        <div className="border-b border-slate-100 px-5 py-4">
          <div className="text-lg font-bold tracking-tight text-slate-900">BeatIQ</div>
          <div className="text-[11px] font-medium text-slate-500">Manager Intelligence</div>
        </div>
        <nav className="flex-1 space-y-1 p-3">
          {MANAGER_NAV.map((item) => {
            const active = item.exact
              ? pathname === item.href
              : pathname.startsWith(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex min-h-[42px] items-center gap-2.5 rounded-lg px-3 text-sm font-medium transition-colors",
                  active
                    ? "bg-slate-900 text-white"
                    : "text-slate-700 hover:bg-slate-100"
                )}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="border-t border-slate-100 p-4">
          <div className="truncate text-xs font-semibold text-slate-900">{user?.name ?? "Manager"}</div>
          <div className="truncate text-[11px] text-slate-500">{user?.email ?? ""}</div>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="mt-3 flex min-h-[38px] w-full items-center justify-center gap-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <LogOut className="h-3.5 w-3.5" /> Sign Out
          </button>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        {/* Mobile Header */}
        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white md:hidden">
          <div className="flex items-center justify-between px-4 py-2.5">
            <div>
              <span className="text-base font-bold text-slate-900">BeatIQ</span>
              <span className="ml-2 text-xs text-slate-500">Manager</span>
            </div>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs text-slate-700"
            >
              <LogOut className="h-3.5 w-3.5" /> Out
            </button>
          </div>
          <div className="flex gap-1 overflow-x-auto border-t border-slate-100 px-2 py-1.5">
            {MANAGER_NAV.map((item) => {
              const active = item.exact
                ? pathname === item.href
                : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "shrink-0 rounded-full px-3 py-1.5 text-xs font-medium",
                    active ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-700"
                  )}
                >
                  {item.label}
                </Link>
              );
            })}
          </div>
        </header>

        <main className="mx-auto max-w-6xl p-4 sm:p-6">{children}</main>
      </div>
    </div>
  );
}
