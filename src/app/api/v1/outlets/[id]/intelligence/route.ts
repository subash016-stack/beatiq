import { NextRequest } from "next/server";
import { AppError, jsonError, jsonOk } from "@/lib/api-response";
import { createRequestId } from "@/lib/logger";
import { resolveServerSession } from "@/infrastructure/auth/resolve-session";
import { getRepository } from "@/infrastructure/database/factory";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const requestId = createRequestId();
  try {
    const session = await resolveServerSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Authentication required.", 401);
    const { id } = await context.params;
    const data = await getRepository().getOutletIntelligence(session, id);
    return jsonOk(data, { requestId });
  } catch (err) {
    return jsonError(err, requestId, "outlets.intelligence");
  }
}
