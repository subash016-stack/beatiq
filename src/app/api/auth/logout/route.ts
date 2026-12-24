import { NextRequest } from "next/server";
import { jsonOk } from "@/lib/api-response";
import { SESSION_COOKIE_NAME } from "@/infrastructure/auth/session";

export async function POST(req: NextRequest) {
  const isHttps =
    req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() === "https" ||
    req.nextUrl.protocol === "https:";
  const res = jsonOk({ loggedOut: true });
  res.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps,
    path: "/",
    maxAge: 0,
  });
  return res;
}
