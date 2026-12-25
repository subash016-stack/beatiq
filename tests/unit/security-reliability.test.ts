import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildEvidenceStoragePath,
  validateAndHashImageUpload,
} from "@/lib/image-validation";
import { assertStrongSessionSecret, getEnv, resetEnvCache } from "@/config/env";
import { computeRetryDelayMs } from "@/modules/visits/state-machine";

// Minimal valid 1x1 JPEG bytes (magic FF D8 FF E0...)
const VALID_JPEG_B64 = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x01, 0x00, 0x48,
  0x00, 0x48, 0x00, 0x00, 0xff, 0xd9,
]).toString("base64");

// Minimal valid PNG magic header
const VALID_PNG_B64 = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]).toString("base64");

describe("security & reliability guards", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    resetEnvCache();
  });

  it("validates actual image magic bytes and rejects spoofed MIME types", () => {
    const okJpg = validateAndHashImageUpload({
      dataUrl: `data:image/jpeg;base64,${VALID_JPEG_B64}`,
      declaredMimeType: "image/jpeg",
    });
    expect(okJpg.mimeType).toBe("image/jpeg");
    expect(okJpg.extension).toBe("jpg");
    expect(okJpg.sha256Hex).toMatch(/^[a-f0-9]{64}$/);

    // PNG bytes claiming to be JPEG must fail
    expect(() =>
      validateAndHashImageUpload({
        dataUrl: `data:image/jpeg;base64,${VALID_PNG_B64}`,
        declaredMimeType: "image/jpeg",
      })
    ).toThrow(/does not match actual content/i);

    // Arbitrary text disguised as JPEG must fail
    const fakeBytes = Buffer.from("<html><script>alert(1)</script></html>").toString("base64");
    expect(() =>
      validateAndHashImageUpload({
        dataUrl: `data:image/jpeg;base64,${fakeBytes}`,
        declaredMimeType: "image/jpeg",
      })
    ).toThrow(/valid JPEG, PNG, or WebP/i);

    // Oversized payload must fail
    expect(() =>
      validateAndHashImageUpload({
        dataUrl: `data:image/jpeg;base64,${VALID_JPEG_B64}`,
        declaredMimeType: "image/jpeg",
        maxBytes: 10,
      })
    ).toThrow(/limit/i);
  });

  it("builds safe BDM-scoped private storage paths without traversal", () => {
    const p = buildEvidenceStoragePath({
      bdmCode: "BDM002/../admin",
      visitId: "11111111-1111-4111-8111-111111111111",
      extension: "jpg",
    });
    expect(p).toBe("BDM002admin/11111111-1111-4111-8111-111111111111/storefront.jpg");
    expect(p.includes("..")).toBe(false);
  });

  it("fails fast in supabase mode when required env vars are missing", () => {
    vi.stubEnv("BEATIQ_DATA_MODE", "supabase");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");
    resetEnvCache();
    expect(() => getEnv()).toThrow(/NEXT_PUBLIC_SUPABASE_URL/);
  });

  it("refuses insecure default or short session secrets in production mode", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("BEATIQ_ALLOW_INSECURE_LOCAL_SECRET", "");
    expect(() =>
      assertStrongSessionSecret("beatiq-local-dev-secret-change-in-production-2026")
    ).toThrow(/default or <32-character/);
    expect(() => assertStrongSessionSecret("too-short-secret")).toThrow(
      /default or <32-character/
    );
    expect(() =>
      assertStrongSessionSecret("a-very-strong-random-production-secret-over-32-chars")
    ).not.toThrow();
  });

  it("bounds offline retry attempts with exponential backoff", () => {
    const d0 = computeRetryDelayMs(0, { baseMs: 1000, maxMs: 8000, jitterRatio: 0, maxAttempts: 3 });
    const d1 = computeRetryDelayMs(1, { baseMs: 1000, maxMs: 8000, jitterRatio: 0, maxAttempts: 3 });
    const d3 = computeRetryDelayMs(3, { baseMs: 1000, maxMs: 8000, jitterRatio: 0, maxAttempts: 3 });
    expect(d0).toEqual({ shouldRetry: true, delayMs: 1000 });
    expect(d1).toEqual({ shouldRetry: true, delayMs: 2000 });
    expect(d3).toEqual({ shouldRetry: false, delayMs: 0 });
  });
});
