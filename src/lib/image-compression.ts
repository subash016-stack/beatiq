/**
 * Client-side storefront photograph compression and SHA-256 hashing.
 * Reduces bandwidth on mobile field networks and computes an exact digest for duplicate detection.
 */

export interface CompressedPhotoResult {
  dataUrl: string;
  mimeType: "image/jpeg";
  fileSizeBytes: number;
  width: number;
  height: number;
  sha256Hex: string;
}

export async function computeBlobSha256Hex(buffer: ArrayBuffer): Promise<string> {
  if (typeof crypto === "undefined" || !crypto.subtle) {
    return "";
  }
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function estimateBase64Bytes(dataUrl: string): number {
  const idx = dataUrl.indexOf(",");
  const b64 = idx >= 0 ? dataUrl.slice(idx + 1) : dataUrl;
  const padding = b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor((b64.length * 3) / 4) - padding);
}

function dataUrlToArrayBuffer(dataUrl: string): ArrayBuffer {
  const idx = dataUrl.indexOf(",");
  const b64 = idx >= 0 ? dataUrl.slice(idx + 1) : dataUrl;
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes.buffer;
}

export async function compressImageToJpeg(
  source: File | Blob,
  options: { maxDimension?: number; quality?: number } = {}
): Promise<CompressedPhotoResult> {
  const maxDim = options.maxDimension ?? 1280;
  const quality = options.quality ?? 0.72;

  const objectUrl = URL.createObjectURL(source);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not decode image file."));
      el.src = objectUrl;
    });

    let { width, height } = img;
    if (width > maxDim || height > maxDim) {
      const scale = Math.min(maxDim / width, maxDim / height);
      width = Math.max(1, Math.round(width * scale));
      height = Math.max(1, Math.round(height * scale));
    }

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas context unavailable.");
    ctx.drawImage(img, 0, 0, width, height);

    let dataUrl = canvas.toDataURL("image/jpeg", quality);
    let fileSizeBytes = estimateBase64Bytes(dataUrl);
    // Secondary compression pass if still > 900KB
    if (fileSizeBytes > 900_000) {
      dataUrl = canvas.toDataURL("image/jpeg", 0.55);
      fileSizeBytes = estimateBase64Bytes(dataUrl);
    }

    const sha256Hex = await computeBlobSha256Hex(dataUrlToArrayBuffer(dataUrl));
    return {
      dataUrl,
      mimeType: "image/jpeg",
      fileSizeBytes,
      width,
      height,
      sha256Hex,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function compressVideoFrameToJpeg(
  video: HTMLVideoElement,
  options: { maxDimension?: number; quality?: number } = {}
): Promise<CompressedPhotoResult> {
  const maxDim = options.maxDimension ?? 1280;
  const quality = options.quality ?? 0.72;
  let width = video.videoWidth || 1280;
  let height = video.videoHeight || 720;
  if (width > maxDim || height > maxDim) {
    const scale = Math.min(maxDim / width, maxDim / height);
    width = Math.max(1, Math.round(width * scale));
    height = Math.max(1, Math.round(height * scale));
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas context unavailable.");
  ctx.drawImage(video, 0, 0, width, height);
  const dataUrl = canvas.toDataURL("image/jpeg", quality);
  const fileSizeBytes = estimateBase64Bytes(dataUrl);
  const sha256Hex = await computeBlobSha256Hex(dataUrlToArrayBuffer(dataUrl));
  return {
    dataUrl,
    mimeType: "image/jpeg",
    fileSizeBytes,
    width,
    height,
    sha256Hex,
  };
}
