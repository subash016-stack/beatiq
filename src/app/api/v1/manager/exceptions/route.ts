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
    if (session.role !== "MANAGER") {
      throw new AppError("FORBIDDEN_ROLE", "Manager access required.", 403);
    }
    const status = req.nextUrl.searchParams.get("status") ?? undefined;
    const all = await getRepository().listVisits(session, status ? { status } : undefined);
    const items = status
      ? all
      : all.sort((a, b) => {
          const rank = (s: string) =>
            s === "NEEDS_REVIEW" ? 0 : s === "EVIDENCE_LIMITED" ? 1 : s === "EVIDENCE_CONSISTENT" ? 2 : 3;
          return rank(a.verificationStatus) - rank(b.verificationStatus);
        });
    return jsonOk({ items, total: items.length }, { requestId });
  } catch (err) {
    return jsonError(err, requestId, "manager.exceptions");
  }
}
