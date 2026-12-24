import { AppError, jsonError, jsonOk } from "@/lib/api-response";
import { createRequestId } from "@/lib/logger";
import { getServerSession } from "@/infrastructure/auth/session";
import { getManagerOverview } from "@/infrastructure/database/local-repository";

export async function GET() {
  const requestId = createRequestId();
  try {
    const session = await getServerSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Authentication required.", 401);
    const overview = getManagerOverview(session);
    return jsonOk(overview, { requestId });
  } catch (err) {
    return jsonError(err, requestId, "manager.overview");
  }
}
