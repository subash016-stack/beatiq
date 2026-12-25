import { redirect } from "next/navigation";
import { resolveServerSession } from "@/infrastructure/auth/resolve-session";
import Link from "next/link";
import { ArrowRight, CheckCircle2, MapPin, ShieldCheck, WifiOff } from "lucide-react";

export default async function HomePage() {
  const session = await resolveServerSession();
  if (session?.role === "MANAGER") redirect("/manager");
  if (session?.role === "BDM") redirect("/bdm");

  return (
    <main className="min-h-screen bg-slate-50">
      <div className="mx-auto flex max-w-4xl flex-col px-5 py-12 sm:py-20">
        <div className="inline-flex w-fit items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700">
          <span className="h-2 w-2 rounded-full bg-blue-600" />
          Intersect Tamil Nadu · Field Sales Intelligence
        </div>

        <h1 className="mt-6 text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl">
          BeatIQ
        </h1>
        <p className="mt-2 text-lg font-medium text-slate-700">
          Right Outlet. Right Conversation. Reliable Evidence.
        </p>
        <p className="mt-4 max-w-2xl text-sm leading-6 text-slate-600">
          Built for Business Development Managers first — turning real Intersect billing and
          visit history into prioritized beat plans, focused 5-item checklists, offline-resilient
          multi-signal evidence capture, and exception-driven management review.
        </p>

        <div className="mt-8 flex flex-wrap gap-3">
          <Link
            href="/login"
            className="inline-flex min-h-[48px] items-center gap-2 rounded-lg bg-slate-900 px-6 text-sm font-medium text-white transition-colors hover:bg-slate-800"
          >
            Sign in to BeatIQ <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="mt-12 grid gap-4 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <MapPin className="h-5 w-5 text-blue-700" />
            <h2 className="mt-3 text-sm font-semibold text-slate-900">
              Explainable Outlet Prioritization
            </h2>
            <p className="mt-1 text-xs leading-5 text-slate-600">
              Deterministic scoring combining billing decline, inactivity, visit overdue gap,
              historical value, and follow-up urgency — built directly from the supplied CSV data.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <CheckCircle2 className="h-5 w-5 text-emerald-700" />
            <h2 className="mt-3 text-sm font-semibold text-slate-900">
              Context-Aware ≤5-Item Checklists
            </h2>
            <p className="mt-1 text-xs leading-5 text-slate-600">
              Automatically adapts EN/TA conversation prompts by outlet category and billing trend,
              hard-capped at five items on both client and server.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <ShieldCheck className="h-5 w-5 text-slate-800" />
            <h2 className="mt-3 text-sm font-semibold text-slate-900">
              Multi-Signal Evidence Verification
            </h2>
            <p className="mt-1 text-xs leading-5 text-slate-600">
              Because adjacent shops share GPS walls, BeatIQ pairs uncertainty-aware Haversine
              proximity with compressed storefront photos, SHA-256 duplicate checks, and exception review.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <WifiOff className="h-5 w-5 text-amber-700" />
            <h2 className="mt-3 text-sm font-semibold text-slate-900">
              Offline-First Reliability
            </h2>
            <p className="mt-1 text-xs leading-5 text-slate-600">
              Visits are saved locally in IndexedDB with client UUID idempotency keys, exponential
              backoff retries, and safe per-user partitioning on shared devices.
            </p>
          </div>
        </div>
      </div>
    </main>
  );
}
