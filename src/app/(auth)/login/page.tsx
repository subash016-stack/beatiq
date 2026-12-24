"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Lock, Shield, User } from "lucide-react";
import { Button, Card, CardContent, CardHeader, Input, Badge } from "@/components/ui/primitives";
import { useAuth } from "@/components/shared/providers";

const DEMO_USERS = [
  {
    label: "Regional Manager",
    sub: "All 12 Tamil Nadu territories · Reviews & Data Quality",
    email: "manager@beatiq.demo",
    role: "MANAGER" as const,
  },
  {
    label: "Prakash M (BDM002)",
    sub: "Madurai · Demo outlet OA0215 (-74.5% MoM decline)",
    email: "prakash.mdu@beatiq.demo",
    role: "BDM" as const,
  },
  {
    label: "Praveen K (BDM010)",
    sub: "Tirunelveli · Demo outlets OA0096 & OA0007 (shared wall)",
    email: "praveen.nellai@beatiq.demo",
    role: "BDM" as const,
  },
  {
    label: "Dhanush P (BDM005)",
    sub: "Vellore · Demo outlet OA0043 (Dormant status vs billing)",
    email: "dhanush.vellore@beatiq.demo",
    role: "BDM" as const,
  },
  {
    label: "Sundar R (BDM001)",
    sub: "Chennai territory",
    email: "sundar.chennai@beatiq.demo",
    role: "BDM" as const,
  },
];

export default function LoginPage() {
  const router = useRouter();
  const { refreshSession } = useAuth();
  const [email, setEmail] = useState("prakash.mdu@beatiq.demo");
  const [password, setPassword] = useState("BeatIQ@2026");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        data?: { user?: { role?: "BDM" | "MANAGER" } };
        error?: { message?: string };
      } | null;

      if (!res.ok || !json?.ok) {
        setError(json?.error?.message ?? "Unable to sign in. Check credentials.");
        return;
      }

      const session = await refreshSession();
      const target = (session?.role ?? json.data?.user?.role) === "MANAGER" ? "/manager" : "/bdm";
      router.replace(target);
      router.refresh();
    } catch {
      setError("Network error while signing in.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 py-10">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center">
          <h1 className="text-3xl font-bold tracking-tight text-slate-900">BeatIQ</h1>
          <p className="mt-1 text-sm text-slate-600">
            Right Outlet. Right Conversation. Reliable Evidence.
          </p>
        </div>

        <Card>
          <CardHeader>
            <h2 className="text-base font-semibold text-slate-900">Sign in</h2>
            <p className="text-xs text-slate-500">
              Territory-scoped access for Intersect BDMs and Regional Managers.
            </p>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              {error && (
                <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700" htmlFor="email">
                  Email
                </label>
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700" htmlFor="password">
                  Password
                </label>
                <Input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>

              <Button type="submit" className="w-full" disabled={submitting}>
                <Lock className="h-4 w-4" />
                {submitting ? "Signing in..." : "Sign in"}
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              Evaluation Demo Accounts
            </h3>
            <p className="text-xs text-slate-500">
              Tap to prefill. Default demo password: <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px]">BeatIQ@2026</code>
            </p>
          </CardHeader>
          <CardContent className="space-y-2 p-3 sm:p-4">
            {DEMO_USERS.map((u) => {
              const active = email === u.email;
              return (
                <button
                  key={u.email}
                  type="button"
                  onClick={() => {
                    setEmail(u.email);
                    setPassword("BeatIQ@2026");
                    setError(null);
                  }}
                  className={`flex w-full items-start justify-between gap-3 rounded-lg border p-3 text-left transition-colors ${
                    active
                      ? "border-blue-600 bg-blue-50/60"
                      : "border-slate-200 bg-white hover:bg-slate-50"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-sm font-medium text-slate-900">
                      {u.role === "MANAGER" ? (
                        <Shield className="h-3.5 w-3.5 text-blue-700" />
                      ) : (
                        <User className="h-3.5 w-3.5 text-slate-600" />
                      )}
                      {u.label}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">{u.sub}</p>
                  </div>
                  <Badge variant={u.role === "MANAGER" ? "blue" : "slate"}>{u.role}</Badge>
                </button>
              );
            })}
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
