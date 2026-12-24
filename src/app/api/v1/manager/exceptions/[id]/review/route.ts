import { NextRequest } from "next/server";
import { z } from "zod";
import { AppError, jsonError, jsonOk } from "@/lib/api-response";
import { createRequestId, logEvent } from "@/lib/logger";
import { getServerSession } from "@/infrastructure/auth/session";
import { reviewVisitException } from "@/infrastructure/database/local-repository";

const reviewSchema = z.object({
  decision: z.enum(["APPROVED", "NEEDS_FOLLOW_UP", "LOCATION_APPROVED", "DISMISSED"]),
  notes: z.string().max(600).default(""),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const requestId = createRequestId();
  try {
    const session = await getServerSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Authentication required.", 401);
    const { id } = await context.params;
    const parsed = reviewSchema.parse(await req.json());
    const updated = reviewVisitException(session, id, parsed);
    logEvent("info", "manager.exception_reviewed", {
      requestId,
      visitId: id,
      decision: parsed.decision,
      managerId: session.userId,
    });
    return jsonOk(updated, { requestId });
  } catch (err) {
    return jsonError(err, requestId, "manager.review");
  }
}
