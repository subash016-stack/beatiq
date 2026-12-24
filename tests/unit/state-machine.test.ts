import { describe, expect, it } from "vitest";
import {
  canTransitionBusinessStatus,
  canTransitionSyncStatus,
  computeRetryDelayMs,
} from "@/modules/visits/state-machine";

describe("visit lifecycle state machine", () => {
  it("enforces valid business state transitions", () => {
    expect(canTransitionBusinessStatus("PLANNED", "CHECKED_IN")).toBe(true);
    expect(canTransitionBusinessStatus("CHECKED_IN", "SUBMITTED")).toBe(true);
    expect(canTransitionBusinessStatus("SUBMITTED", "CHECKED_IN")).toBe(false);
    expect(canTransitionBusinessStatus("CANCELLED", "SUBMITTED")).toBe(false);
  });

  it("keeps sync transitions separate and bounded", () => {
    expect(canTransitionSyncStatus("LOCAL_DRAFT", "PENDING_SYNC")).toBe(true);
    expect(canTransitionSyncStatus("SYNCING", "FAILED_RETRYABLE")).toBe(true);
    expect(canTransitionSyncStatus("SYNCED", "PENDING_SYNC")).toBe(false);

    const first = computeRetryDelayMs(0, { baseMs: 1000, jitterRatio: 0, maxAttempts: 4 });
    expect(first.shouldRetry).toBe(true);
    expect(first.delayMs).toBe(1000);

    const capped = computeRetryDelayMs(4, { baseMs: 1000, maxAttempts: 4 });
    expect(capped.shouldRetry).toBe(false);
  });
});
