import { NextRequest } from "next/server";
import { z } from "zod";
import { isSupabaseMode } from "@/config/env";
import { AppError, jsonError, jsonOk } from "@/lib/api-response";
import { createRequestId, logEvent } from "@/lib/logger";
import {
  encodeSessionToken,
  SESSION_COOKIE_NAME,
  verifyDemoCredentials,
} from "@/infrastructure/auth/session";
import {
  createUserSupabaseClient,
  getSupabaseServerSession,
} from "@/infrastructure/auth/supabase-client";
import { getRepository } from "@/infrastructure/database/factory";

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export async function POST(req: NextRequest) {
  const requestId = createRequestId();
  try {
    const parsed = loginSchema.parse(await req.json());

    if (isSupabaseMode()) {
      const supabase = await createUserSupabaseClient();
      const { error } = await supabase.auth.signInWithPassword({
        email: parsed.email,
        password: parsed.password,
      });
      if (error) {
        throw new AppError("INVALID_CREDENTIALS", "Invalid email or password.", 401);
      }
      const session = await getSupabaseServerSession();
      if (!session) {
        await supabase.auth.signOut().catch(() => undefined);
        throw new AppError(
          "ACCESS_NOT_PROVISIONED",
          "Account is authenticated but has no BeatIQ profile assigned.",
          403
        );
      }
      logEvent("info", "auth.supabase_login_success", {
        requestId,
        userId: session.userId,
        role: session.role,
        bdmCode: session.bdmCode,
      });
      return jsonOk({ user: session }, { requestId });
    }

    const territoryIds = await getRepository().getAllTerritoryIds();
    const session = verifyDemoCredentials(parsed.email, parsed.password, territoryIds);
    if (!session) {
      throw new AppError("INVALID_CREDENTIALS", "Invalid email or password.", 401);
    }
    const token = encodeSessionToken(session);
    logEvent("info", "auth.login_success", {
      requestId,
      userId: session.userId,
      role: session.role,
      bdmCode: session.bdmCode,
    });

    const isHttps =
      req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() === "https" ||
      req.nextUrl.protocol === "https:";
    const res = jsonOk({ user: session }, { requestId });
    res.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: isHttps,
      path: "/",
      maxAge: 60 * 60 * 12,
    });
    return res;
  } catch (err) {
    return jsonError(err, requestId, "auth.login");
  }
}
