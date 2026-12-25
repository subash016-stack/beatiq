import { NextRequest } from "next/server";
import { AppError, jsonError, jsonOk } from "@/lib/api-response";
import { createRequestId } from "@/lib/logger";
import { resolveServerSession } from "@/infrastructure/auth/resolve-session";
import { getRepository } from "@/infrastructure/database/factory";

export async function GET(req: NextRequest) {
  const requestId = createRequestId();
  try {
    const session = await resolveServerSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Authentication required.", 401);
    const limit = Math.min(30, Math.max(1, Number(req.nextUrl.searchParams.get("limit") ?? 12)));
    const result = await getRepository().listAuthorizedOutlets(session, {
      sortBy: "priority",
      page: 1,
      pageSize: limit,
    });
    return jsonOk(result, { requestId });
  } catch (err) {
    return jsonError(err, requestId, "recommendations.get");
  }
}
