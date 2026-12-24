import { NextRequest } from "next/server";
import { z } from "zod";
import { AppError, jsonError, jsonOk } from "@/lib/api-response";
import { createRequestId } from "@/lib/logger";
import { getServerSession } from "@/infrastructure/auth/session";
import { updateFollowUp } from "@/infrastructure/database/local-repository";

const patchSchema = z.object({
  status: z.enum(["OPEN", "IN_PROGRESS", "COMPLETED", "CANCELLED"]),
  outcomeNote: z.string().max(500).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const requestId = createRequestId();
  try {
    const session = await getServerSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Authentication required.", 401);
    const { id } = await context.params;
    const parsed = patchSchema.parse(await req.json());
    const updated = updateFollowUp(session, id, parsed);
    return jsonOk(updated, { requestId });
  } catch (err) {
    return jsonError(err, requestId, "follow_ups.patch");
  }
}
