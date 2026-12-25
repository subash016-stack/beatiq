import { isSupabaseMode } from "@/config/env";
import type { BeatIqRepository } from "@/infrastructure/database/repository";
import { LocalRepository } from "@/infrastructure/database/local-adapter";
import { SupabaseRepository } from "@/infrastructure/database/supabase-repository";

let localRepoInstance: LocalRepository | null = null;
let supabaseRepoInstance: SupabaseRepository | null = null;

/**
 * Selects the configured repository adapter strictly from BEATIQ_DATA_MODE.
 * - "local": LocalRepository backed by verified imported CSV dataset + local JSON runtime store.
 * - "supabase": SupabaseRepository backed by PostgreSQL + RLS + private Storage (NEVER silently falls back to local).
 */
export function getRepository(): BeatIqRepository {
  if (isSupabaseMode()) {
    if (!supabaseRepoInstance) {
      supabaseRepoInstance = new SupabaseRepository();
    }
    return supabaseRepoInstance;
  }
  if (!localRepoInstance) {
    localRepoInstance = new LocalRepository();
  }
  return localRepoInstance;
}
