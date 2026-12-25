import { jsonError, jsonOk } from "@/lib/api-response";
import { createRequestId } from "@/lib/logger";
import { getRepository } from "@/infrastructure/database/factory";

export async function GET() {
  const requestId = createRequestId();
  try {
    const health = await getRepository().getHealthInfo();
    return jsonOk(
      {
        status: "healthy",
        service: "BeatIQ",
        ...health,
        timestamp: new Date().toISOString(),
      },
      { requestId }
    );
  } catch (err) {
    return jsonError(err, requestId, "health");
  }
}
