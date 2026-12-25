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
    const sp = req.nextUrl.searchParams;
    const items = await getRepository().listVisits(session, {
      outletCode: sp.get("outletCode") ?? undefined,
      status: sp.get("status") ?? undefined,
    });
    return jsonOk({ items, total: items.length }, { requestId });
  } catch (err) {
    return jsonError(err, requestId, "visits.list");
  }
}
