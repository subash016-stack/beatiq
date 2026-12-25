import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { getEnv } from "@/config/env";
import type { AuthSession, UserRole } from "@/types/domain";

/**
 * Creates a request-scoped Supabase client authenticated as the current user.
 * Respects PostgreSQL Row Level Security (RLS) policies — NEVER uses the service-role key.
 */
export async function createUserSupabaseClient() {
  const env = getEnv();
  if (!env.NEXT_PUBLIC_SUPABASE_URL || !env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    throw new Error(
      "Supabase user client requires NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY."
    );
  }
  const cookieStore = await cookies();
  return createServerClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet: Array<{ name: string; value: string; options?: Record<string, unknown> }>) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options as Parameters<typeof cookieStore.set>[2]);
          }
        } catch {
          // Server Component read-only cookie context — middleware/route handlers handle writes
        }
      },
    },
  });
}

/**
 * Resolves a verified AuthSession from Supabase Auth + the database `profiles` table.
 * Publicly registered users WITHOUT an explicit `profiles` row are denied internal access.
 */
export async function getSupabaseServerSession(): Promise<AuthSession | null> {
  const supabase = await createUserSupabaseClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) return null;

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("auth_user_id, bdm_id, role, full_name, permitted_territory_ids")
    .eq("auth_user_id", user.id)
    .maybeSingle();

  if (profileError || !profile) return null;

  let bdmCode: string | null = null;
  let territoryId: string | null = null;
  let territoryName: string | null = null;

  if (profile.bdm_id) {
    const { data: bdm } = await supabase
      .from("bdms")
      .select("external_bdm_code, territory_id, territories(name)")
      .eq("id", profile.bdm_id)
      .maybeSingle();
    if (bdm) {
      bdmCode = bdm.external_bdm_code;
      territoryId = bdm.territory_id;
      const terrRel = bdm.territories as { name?: string } | Array<{ name?: string }> | null;
      territoryName = Array.isArray(terrRel)
        ? (terrRel[0]?.name ?? null)
        : (terrRel?.name ?? null);
    }
  }

  return {
    userId: user.id,
    email: user.email ?? "",
    name: profile.full_name,
    role: profile.role as UserRole,
    bdmId: profile.bdm_id ?? null,
    bdmCode,
    territoryId,
    territoryName,
    permittedTerritoryIds: Array.isArray(profile.permitted_territory_ids)
      ? profile.permitted_territory_ids
      : territoryId
        ? [territoryId]
        : [],
  };
}
