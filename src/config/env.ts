import { z } from "zod";

const envSchema = z.object({
  BEATIQ_DATA_MODE: z.enum(["local", "supabase"]).default("local"),
  BEATIQ_SESSION_SECRET: z
    .string()
    .min(16)
    .default("beatiq-local-dev-secret-change-in-production-2026"),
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

export function getEnv(): AppEnv {
  if (cachedEnv) return cachedEnv;
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    console.warn("Invalid environment variables, falling back to safe defaults:", parsed.error.flatten().fieldErrors);
    cachedEnv = envSchema.parse({});
    return cachedEnv;
  }
  cachedEnv = parsed.data;
  return cachedEnv;
}

export function isSupabaseMode(): boolean {
  const env = getEnv();
  return (
    env.BEATIQ_DATA_MODE === "supabase" &&
    Boolean(env.NEXT_PUBLIC_SUPABASE_URL) &&
    Boolean(env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
  );
}
