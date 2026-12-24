import crypto from "crypto";

export function createRequestId(): string {
  return crypto.randomUUID();
}

export function logEvent(
  level: "info" | "warn" | "error",
  event: string,
  meta: Record<string, unknown> = {}
): void {
  const sanitized: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(meta)) {
    const lk = k.toLowerCase();
    if (
      lk.includes("password") ||
      lk.includes("secret") ||
      lk.includes("token") ||
      lk.includes("authorization") ||
      lk.includes("cookie")
    ) {
      sanitized[k] = "[REDACTED]";
    } else {
      sanitized[k] = v;
    }
  }
  const entry = {
    ts: new Date().toISOString(),
    level,
    event,
    ...sanitized,
  };
  const line = JSON.stringify(entry);
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}
