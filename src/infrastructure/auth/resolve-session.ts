import { isSupabaseMode } from "@/config/env";
import { getServerSession as getLocalServerSession } from "@/infrastructure/auth/session";
import { getSupabaseServerSession } from "@/infrastructure/auth/supabase-client";
import type { AuthSession } from "@/types/domain";

/**
 * Single server-side auth resolver.
 * - In BEATIQ_DATA_MODE=supabase: verifies strictly via Supabase Auth + DB `profiles` (NO fallback to local demo cookies).
 * - In BEATIQ_DATA_MODE=local: verifies HMAC-signed HttpOnly local evaluation session cookie.
 */
export async function resolveServerSession(): Promise<AuthSession | null> {
  if (isSupabaseMode()) {
    return getSupabaseServerSession();
  }
  return getLocalServerSession();
}
