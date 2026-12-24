import { NextRequest } from "next/server";
import { z } from "zod";
import { AppError, jsonError, jsonOk } from "@/lib/api-response";
import { createRequestId, logEvent } from "@/lib/logger";
import {
  encodeSessionToken,
  SESSION_COOKIE_NAME,
  verifyDemoCredentials,
} from "@/infrastructure/auth/session";
import { getAllTerritoryIds } from "@/infrastructure/database/local-repository";

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export async function POST(req: NextRequest) {
  const requestId = createRequestId();
  try {
    const body = await req.json();
    const parsed = loginSchema.parse(body);
    const session = verifyDemoCredentials(
      parsed.email,
      parsed.password,
      getAllTerritoryIds()
    );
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
