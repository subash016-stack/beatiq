import { NextRequest } from "next/server";
import { z } from "zod";
import { AppError, jsonError, jsonOk } from "@/lib/api-response";
import { createRequestId } from "@/lib/logger";
import { getServerSession } from "@/infrastructure/auth/session";
import { getBeatPlan, saveBeatPlan } from "@/infrastructure/database/local-repository";
import { getMondayOfWeek } from "@/lib/format";

const beatPlanSchema = z.object({
  weekStartDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).default(() => getMondayOfWeek()),
  outletCodes: z.array(z.string().min(1)).max(50),
  overrideReasons: z.record(z.string(), z.string().max(300)).optional(),
});

export async function GET(req: NextRequest) {
  const requestId = createRequestId();
  try {
    const session = await getServerSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Authentication required.", 401);
    const week = req.nextUrl.searchParams.get("weekStartDate") || getMondayOfWeek();
    const plan = getBeatPlan(session, week);
    return jsonOk(plan, { requestId });
  } catch (err) {
    return jsonError(err, requestId, "beat_plans.get");
  }
}

export async function POST(req: NextRequest) {
  const requestId = createRequestId();
  try {
    const session = await getServerSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Authentication required.", 401);
    const parsed = beatPlanSchema.parse(await req.json());
    const saved = saveBeatPlan(session, parsed);
    return jsonOk(saved, { requestId });
  } catch (err) {
    return jsonError(err, requestId, "beat_plans.save");
  }
}
