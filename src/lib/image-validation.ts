import crypto from "crypto";
import { EVIDENCE_CONFIG } from "@/config/business-rules";
import { AppError } from "@/lib/api-response";

export interface ValidatedImageUpload {
  buffer: Buffer;
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  fileSizeBytes: number;
  sha256Hex: string;
  extension: "jpg" | "png" | "webp";
}

function detectImageMimeFromMagicBytes(buf: Buffer): ValidatedImageUpload["mimeType"] | null {
  if (buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "image/jpeg";
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return "image/png";
  }
  // WebP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

/**
 * Validates uploaded evidence image content strictly on the server:
 * - Decodes base64 safely (rejects malformed data URLs)
 * - Enforces byte size limit from server configuration
 * - Verifies actual image file signature (magic bytes), NOT client-declared MIME type
 * - Computes authoritative SHA-256 hash server-side
 */
export function validateAndHashImageUpload(params: {
  dataUrl: string;
  declaredMimeType?: string;
  maxBytes?: number;
}): ValidatedImageUpload {
  const maxBytes = params.maxBytes ?? EVIDENCE_CONFIG.maxUploadBytes;
  const trimmed = params.dataUrl.trim();
  const base64Part = trimmed.includes(",") ? (trimmed.split(",")[1] ?? "") : trimmed;
  if (!base64Part || !/^[A-Za-z0-9+/=\s]+$/.test(base64Part)) {
    throw new AppError("INVALID_IMAGE_DATA", "Uploaded photo payload is not valid base64.", 400);
  }

  const buffer = Buffer.from(base64Part, "base64");
  if (buffer.length === 0) {
    throw new AppError("EMPTY_IMAGE", "Uploaded photo is empty.", 400);
  }
  if (buffer.length > maxBytes) {
    throw new AppError(
      "IMAGE_TOO_LARGE",
      `Uploaded photo exceeds the ${Math.round(maxBytes / (1024 * 1024))}MB limit.`,
      413
    );
  }

  const detectedMime = detectImageMimeFromMagicBytes(buffer);
  if (!detectedMime) {
    throw new AppError(
      "INVALID_IMAGE_FORMAT",
      "Uploaded file content does not match a valid JPEG, PNG, or WebP image.",
      400
    );
  }

  if (params.declaredMimeType && params.declaredMimeType !== detectedMime) {
    throw new AppError(
      "MIME_TYPE_MISMATCH",
      `Declared image type (${params.declaredMimeType}) does not match actual content (${detectedMime}).`,
      400
    );
  }

  const sha256Hex = crypto.createHash("sha256").update(buffer).digest("hex");
  const extension = detectedMime === "image/png" ? "png" : detectedMime === "image/webp" ? "webp" : "jpg";
  return {
    buffer,
    mimeType: detectedMime,
    fileSizeBytes: buffer.length,
    sha256Hex,
    extension,
  };
}

/**
 * Generates a stable private object storage path scoped to BDM identity and visit UUID.
 */
export function buildEvidenceStoragePath(params: {
  bdmCode: string;
  visitId: string;
  extension: "jpg" | "png" | "webp";
}): string {
  const safeBdm = params.bdmCode.replace(/[^A-Za-z0-9_-]/g, "");
  const safeVisit = params.visitId.replace(/[^A-Za-z0-9-]/g, "");
  return `${safeBdm}/${safeVisit}/storefront.${params.extension}`;
}
