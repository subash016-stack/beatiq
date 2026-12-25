import { NextRequest } from "next/server";
import { z } from "zod";
import { EVIDENCE_CONFIG, REASON_CATEGORIES } from "@/config/business-rules";
import { AppError, jsonError, jsonOk } from "@/lib/api-response";
import { createRequestId, logEvent } from "@/lib/logger";
import { resolveServerSession } from "@/infrastructure/auth/resolve-session";
import { getRepository } from "@/infrastructure/database/factory";

const checklistResponseSchema = z.object({
  questionId: z.string().min(1),
  questionSnapshot: z.string().min(1),
  response: z.enum(["YES", "NO", "NA"]),
  note: z.string().max(500).optional(),
  reasonCategory: z.enum(REASON_CATEGORIES).optional(),
});

const finalizeSchema = z.object({
  outletCode: z.string().min(1),
  checklistVersion: z.string().min(1).default("v1.0.0"),
  checklistCondition: z.string().min(1).default("STABLE"),
  checklistTotalItems: z.number().int().min(1).max(5),
  clientCheckedInAt: z.string().nullable().default(null),
  clientCheckedOutAt: z.string().nullable().default(null),
  exceptionReason: z.string().max(400).nullable().default(null),
  overrideReason: z.string().max(300).nullable().optional(),
  responses: z.array(checklistResponseSchema).max(5),
  outcome: z.object({
    ownerAvailable: z.boolean().nullable().default(null),
    mainIssue: z.enum(REASON_CATEGORIES).nullable().default(null),
    supportRequired: z.string().max(400).nullable().default(null),
    orderDiscussed: z.boolean().nullable().default(null),
    confirmedOrderCommitment: z.string().max(400).nullable().default(null),
    paymentDiscussion: z.string().max(400).nullable().default(null),
    reportedPaymentAmountInr: z.number().nonnegative().nullable().default(null),
    followUpRequired: z.boolean().default(false),
    followUpDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().default(null),
    notes: z.string().max(2000).default(""),
  }),
  gps: z.object({
    latitude: z.number().min(-90).max(90).nullable().default(null),
    longitude: z.number().min(-180).max(180).nullable().default(null),
    accuracyMeters: z.number().nonnegative().nullable().default(null),
    capturedAt: z.string().nullable().default(null),
    proposedOutletLat: z.number().min(-90).max(90).nullable().optional(),
    proposedOutletLng: z.number().min(-180).max(180).nullable().optional(),
  }),
  photo: z
    .object({
      dataUrl: z.string().min(20),
      mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]),
      captureSource: z.enum(["camera", "file_upload"]),
      fileSizeBytes: z.number().int().positive().max(EVIDENCE_CONFIG.maxUploadBytes),
      clientHashSha256: z.string().optional(),
      capturedAt: z.string().nullable().default(null),
    })
    .nullable()
    .optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const requestId = createRequestId();
  const startedAt = Date.now();
  try {
    const session = await resolveServerSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Authentication required.", 401);

    const { id } = await context.params;
    const uuidParsed = z.string().uuid().safeParse(id);
    if (!uuidParsed.success) {
      throw new AppError("INVALID_VISIT_ID", "Visit ID must be a valid UUID.", 400);
    }

    const parsed = finalizeSchema.parse(await req.json());
    const result = await getRepository().finalizeVisitIdempotent(session, {
      visitId: uuidParsed.data,
      ...parsed,
    });

    logEvent("info", "visits.finalize", {
      requestId,
      visitId: uuidParsed.data,
      bdmCode: session.bdmCode,
      outletCode: parsed.outletCode,
      verificationStatus: result.visit.verificationStatus,
      idempotentReplay: result.idempotentReplay,
      durationMs: Date.now() - startedAt,
    });

    return jsonOk(result, {
      requestId,
      status: result.idempotentReplay ? 200 : 201,
    });
  } catch (err) {
    return jsonError(err, requestId, "visits.finalize");
  }
}
