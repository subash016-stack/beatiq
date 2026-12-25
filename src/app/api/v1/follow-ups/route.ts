import { AppError, jsonError, jsonOk } from "@/lib/api-response";
import { createRequestId } from "@/lib/logger";
import { resolveServerSession } from "@/infrastructure/auth/resolve-session";
import { getRepository } from "@/infrastructure/database/factory";

export async function GET() {
  const requestId = createRequestId();
  try {
    const session = await resolveServerSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Authentication required.", 401);
    const items = await getRepository().listFollowUps(session);
    return jsonOk({ items, total: items.length }, { requestId });
  } catch (err) {
    return jsonError(err, requestId, "follow_ups.list");
  }
}
