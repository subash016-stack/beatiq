import { createClient } from "@supabase/supabase-js";
import { getEnv } from "@/config/env";

/**
 * Privileged service-role Supabase client — bypasses RLS!
 * Restrict strictly to server-only administrative scripts/operations:
 * - Creating evaluator demo users
 * - Generating short-lived signed URLs after explicit RBAC checks
 * - Reading aggregate health counts
 * NEVER import this module into Client Components or expose SUPABASE_SERVICE_ROLE_KEY.
 */
export function createAdminSupabaseClient() {
  if (typeof window !== "undefined") {
    throw new Error("createAdminSupabaseClient must never run in the browser.");
  }
  const env = getEnv();
  if (!env.NEXT_PUBLIC_SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error(
      "Admin Supabase client requires NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY."
    );
  }
  return createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
