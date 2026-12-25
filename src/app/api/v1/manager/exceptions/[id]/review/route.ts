import { NextRequest } from "next/server";
import { z } from "zod";
import { AppError, jsonError, jsonOk } from "@/lib/api-response";
import { createRequestId, logEvent } from "@/lib/logger";
import { resolveServerSession } from "@/infrastructure/auth/resolve-session";
import { getRepository } from "@/infrastructure/database/factory";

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
    const session = await resolveServerSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Authentication required.", 401);
    const { id } = await context.params;
    const parsed = reviewSchema.parse(await req.json());
    const updated = await getRepository().reviewVisitException(session, id, parsed);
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
