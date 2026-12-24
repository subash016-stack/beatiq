import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { createRequestId, logEvent } from "@/lib/logger";
import type { ApiEnvelope, ApiErrorEnvelope } from "@/types/domain";

export class AppError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status: number = 400,
    public readonly details?: unknown
  ) {
    super(message);
    this.name = "AppError";
  }
}

export function jsonOk<T>(
  data: T,
  options: { status?: number; requestId?: string; meta?: Record<string, unknown> } = {}
): NextResponse<ApiEnvelope<T>> {
  const requestId = options.requestId ?? createRequestId();
  return NextResponse.json(
    {
      ok: true,
      data,
      requestId,
      ...(options.meta ? { meta: options.meta } : {}),
    },
    { status: options.status ?? 200 }
  );
}

export function jsonError(
  err: unknown,
  requestId: string = createRequestId(),
  context = "api"
): NextResponse<ApiErrorEnvelope> {
  if (err instanceof AppError) {
    logEvent("warn", `${context}.error`, {
      requestId,
      code: err.code,
      status: err.status,
      message: err.message,
    });
    return NextResponse.json(
      {
        ok: false,
        error: { code: err.code, message: err.message, details: err.details },
        requestId,
      },
      { status: err.status }
    );
  }

  if (err instanceof ZodError) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Request validation failed.",
          details: err.flatten().fieldErrors,
        },
        requestId,
      },
      { status: 400 }
    );
  }

  logEvent("error", `${context}.unexpected_error`, {
    requestId,
    message: err instanceof Error ? err.message : String(err),
  });

  return NextResponse.json(
    {
      ok: false,
      error: {
        code: "INTERNAL_ERROR",
        message: "An unexpected error occurred.",
      },
      requestId,
    },
    { status: 500 }
  );
}
