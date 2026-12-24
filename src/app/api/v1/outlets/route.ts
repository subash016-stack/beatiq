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

    const sp = req.nextUrl.searchParams;
    const result = listAuthorizedOutlets(session, {
      search: sp.get("search") ?? undefined,
      territoryId: sp.get("territoryId") ?? undefined,
      outletType: sp.get("outletType") ?? undefined,
      priorityTier: sp.get("priorityTier") ?? undefined,
      trend: sp.get("trend") ?? undefined,
      sortBy: (sp.get("sortBy") as "priority" | "billing" | "name") || "priority",
      page: Number(sp.get("page") ?? 1),
      pageSize: Number(sp.get("pageSize") ?? 25),
    });
    return jsonOk(result, { requestId });
  } catch (err) {
    return jsonError(err, requestId, "outlets.list");
  }
}
