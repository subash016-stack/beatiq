import { NextRequest } from "next/server";
import { AppError, jsonError, jsonOk } from "@/lib/api-response";
import { createRequestId } from "@/lib/logger";
import { getServerSession } from "@/infrastructure/auth/session";
import { listAuthorizedOutlets } from "@/infrastructure/database/local-repository";

export async function GET(req: NextRequest) {
  const requestId = createRequestId();
  try {
    const session = await getServerSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Authentication required.", 401);
    const limit = Math.min(30, Math.max(1, Number(req.nextUrl.searchParams.get("limit") ?? 12)));
    const result = listAuthorizedOutlets(session, { sortBy: "priority", page: 1, pageSize: limit });
    return jsonOk(result, { requestId });
  } catch (err) {
    return jsonError(err, requestId, "recommendations.get");
  }
}
