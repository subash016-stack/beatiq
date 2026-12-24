"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import enMessages from "@/messages/en.json";
import taMessages from "@/messages/ta.json";
import type { AuthSession } from "@/types/domain";
import {
  countPendingDrafts,
  listUserOfflineDrafts,
} from "@/infrastructure/offline/db";
import { syncSingleDraft } from "@/lib/sync-draft";

export type Locale = "en" | "ta";
type Messages = typeof enMessages;

const MESSAGES: Record<Locale, Messages> = { en: enMessages, ta: taMessages };

interface LocaleContextValue {
  locale: Locale;
  setLocale: (l: Locale) => void;
  t: Messages;
}

const LocaleContext = createContext<LocaleContextValue | null>(null);

export function useLocale(): LocaleContextValue {
  const ctx = useContext(LocaleContext);
  if (!ctx) throw new Error("useLocale must be used inside AppProviders");
  return ctx;
}

interface SyncContextValue {
  isOnline: boolean;
  pendingCount: number;
  isSyncing: boolean;
  refreshPendingCount: () => Promise<number>;
  syncNow: () => Promise<void>;
}

const SyncContext = createContext<SyncContextValue | null>(null);

export function useOfflineSync(): SyncContextValue {
  const ctx = useContext(SyncContext);
  if (!ctx) throw new Error("useOfflineSync must be used inside AppProviders");
  return ctx;
}

interface AuthContextValue {
  user: AuthSession | null;
  loading: boolean;
  refreshSession: () => Promise<AuthSession | null>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AppProviders");
  return ctx;
}

export function AppProviders({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            retry: 1,
            refetchOnWindowFocus: false,
          },
        },
      })
  );

  const [locale, setLocaleState] = useState<Locale>("en");
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [pendingCount, setPendingCount] = useState<number>(0);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [user, setUser] = useState<AuthSession | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const syncingRef = useRef(false);

  useEffect(() => {
    const saved = window.localStorage.getItem("beatiq_locale");
    if (saved === "ta" || saved === "en") setLocaleState(saved);
    setIsOnline(navigator.onLine);
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }
  }, []);

  const setLocale = useCallback((l: Locale) => {
    setLocaleState(l);
    window.localStorage.setItem("beatiq_locale", l);
  }, []);

  const refreshSession = useCallback(async (): Promise<AuthSession | null> => {
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      if (!res.ok) {
        setUser(null);
        return null;
      }
      const json = (await res.json()) as { ok?: boolean; data?: { user?: AuthSession } };
      const u = json.data?.user ?? null;
      setUser(u);
      return u;
    } catch {
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshSession();
  }, [refreshSession]);

  const refreshPendingCount = useCallback(async (): Promise<number> => {
    if (!user) {
      setPendingCount(0);
      return 0;
    }
    try {
      const c = await countPendingDrafts(user.userId);
      setPendingCount(c);
      return c;
    } catch {
      return 0;
    }
  }, [user]);

  const syncNow = useCallback(async () => {
    if (!user || syncingRef.current || !navigator.onLine) return;
    syncingRef.current = true;
    setIsSyncing(true);
    try {
      const drafts = await listUserOfflineDrafts(user.userId);
      const due = drafts.filter(
        (d) =>
          (d.syncStatus === "PENDING_SYNC" ||
            (d.syncStatus === "FAILED_RETRYABLE" && (!d.nextRetryAt || d.nextRetryAt <= Date.now())))
      );
      for (const d of due) {
        await syncSingleDraft(d);
      }
      await refreshPendingCount();
      await queryClient.invalidateQueries({ queryKey: ["visits"] });
      await queryClient.invalidateQueries({ queryKey: ["follow-ups"] });
      await queryClient.invalidateQueries({ queryKey: ["recommendations"] });
    } finally {
      syncingRef.current = false;
      setIsSyncing(false);
    }
  }, [user, refreshPendingCount, queryClient]);

  useEffect(() => {
    refreshPendingCount();
  }, [refreshPendingCount]);

  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      void syncNow();
    };
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [syncNow]);

  const logout = useCallback(async () => {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    setUser(null);
    setPendingCount(0);
    queryClient.clear();
  }, [queryClient]);

  const localeValue = useMemo(
    () => ({ locale, setLocale, t: MESSAGES[locale] }),
    [locale, setLocale]
  );

  const syncValue = useMemo(
    () => ({ isOnline, pendingCount, isSyncing, refreshPendingCount, syncNow }),
    [isOnline, pendingCount, isSyncing, refreshPendingCount, syncNow]
  );

  const authValue = useMemo(
    () => ({ user, loading, refreshSession, logout }),
    [user, loading, refreshSession, logout]
  );

  return (
    <QueryClientProvider client={queryClient}>
      <LocaleContext.Provider value={localeValue}>
        <AuthContext.Provider value={authValue}>
          <SyncContext.Provider value={syncValue}>{children}</SyncContext.Provider>
        </AuthContext.Provider>
      </LocaleContext.Provider>
    </QueryClientProvider>
  );
}
