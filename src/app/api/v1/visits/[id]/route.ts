import { NextRequest } from "next/server";
import { AppError, jsonError, jsonOk } from "@/lib/api-response";
import { createRequestId } from "@/lib/logger";
import { getServerSession } from "@/infrastructure/auth/session";
import { getVisitById } from "@/infrastructure/database/local-repository";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const requestId = createRequestId();
  try {
    const session = await getServerSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Authentication required.", 401);
    const { id } = await context.params;
    const visit = getVisitById(session, id);
    return jsonOk(visit, { requestId });
  } catch (err) {
    return jsonError(err, requestId, "visits.get");
  }
}
