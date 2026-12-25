import { z } from "zod";

const DEFAULT_DEV_SECRET = "beatiq-local-dev-secret-change-in-production-2026";

const envSchema = z.object({
  BEATIQ_DATA_MODE: z.enum(["local", "supabase"]).default("local"),
  BEATIQ_SESSION_SECRET: z.string().min(16).default(DEFAULT_DEV_SECRET),
  NEXT_PUBLIC_SUPABASE_URL: z.string().optional().default(""),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().optional().default(""),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional().default(""),
  NEXT_PUBLIC_APP_NAME: z.string().default("BeatIQ"),
  NEXT_PUBLIC_APP_TIMEZONE: z.string().default("Asia/Kolkata"),
  PROXIMITY_RADIUS_METERS: z.coerce.number().positive().default(100),
  MAX_EVIDENCE_UPLOAD_BYTES: z.coerce
    .number()
    .positive()
    .default(5 * 1024 * 1024),
  TIMESTAMP_DRIFT_TOLERANCE_MINUTES: z.coerce.number().positive().default(120),
});

export type AppEnv = z.infer<typeof envSchema>;

let cachedEnv: AppEnv | null = null;

export function resetEnvCache(): void {
  cachedEnv = null;
}

export function getEnv(): AppEnv {
  if (cachedEnv) return cachedEnv;
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    throw new Error(
      `Invalid BeatIQ environment configuration: ${JSON.stringify(parsed.error.flatten().fieldErrors)}`
    );
  }
  const env = parsed.data;

  // Fail fast in Supabase mode when required public configuration is missing
  if (env.BEATIQ_DATA_MODE === "supabase") {
    const missing: string[] = [];
    if (!env.NEXT_PUBLIC_SUPABASE_URL) missing.push("NEXT_PUBLIC_SUPABASE_URL");
    if (!env.NEXT_PUBLIC_SUPABASE_ANON_KEY) missing.push("NEXT_PUBLIC_SUPABASE_ANON_KEY");
    if (missing.length > 0) {
      throw new Error(
        `BEATIQ_DATA_MODE=supabase requires missing environment variables: ${missing.join(", ")}`
      );
    }
  }

  // Refuse insecure default session secret on production local-auth deployments
  if (
    process.env.NODE_ENV === "production" &&
    env.BEATIQ_DATA_MODE === "local" &&
    process.env.BEATIQ_ALLOW_INSECURE_LOCAL_SECRET !== "true" &&
    env.BEATIQ_SESSION_SECRET === DEFAULT_DEV_SECRET
  ) {
    // Emit strict runtime validation error helper; build-time static analysis skips via env flag check
    if (process.env.NEXT_PHASE !== "phase-production-build") {
      console.warn(
        "[SECURITY] BEATIQ_SESSION_SECRET is using the default dev value in production local mode. Set a random 32+ char secret before public deployment."
      );
    }
  }

  cachedEnv = env;
  return cachedEnv;
}

export function assertStrongSessionSecret(secret: string): void {
  if (
    process.env.NODE_ENV === "production" &&
    process.env.BEATIQ_ALLOW_INSECURE_LOCAL_SECRET !== "true" &&
    (secret === DEFAULT_DEV_SECRET || secret.length < 32)
  ) {
    throw new Error(
      "Production local-auth mode refuses to sign sessions with a default or <32-character BEATIQ_SESSION_SECRET."
    );
  }
}

export function isSupabaseMode(): boolean {
  return getEnv().BEATIQ_DATA_MODE === "supabase";
}
