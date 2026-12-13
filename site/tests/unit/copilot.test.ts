import { describe, expect, it } from "vitest";
import { buildGroundedStubAnswer, getDailyLimit } from "@/server/ai/copilot";

describe("sensorlake copilot", () => {
  it("drafts a query spec with citations from real run data", () => {
    const reply = buildGroundedStubAnswer(
      "Draft a 2.0 s query spec at 10 Hz starting at 12 s",
      "rec-seed-7-60s",
    );
    expect(reply.querySpec).not.toBeNull();
    expect(reply.citations.length).toBeGreaterThanOrEqual(2);
    expect(reply.answer).toContain("10 Hz");
  });

  it("explains alignment residuals and camera gaps", () => {
    const reply = buildGroundedStubAnswer(
      "Explain why IMU alignment residuals drop when offset_ns is supplied",
      "rec-seed-7-60s",
    );
    expect(reply.answer).toContain("/imu");
    expect(reply.answer).toContain("missing");
  });

  it("enforces expected daily limits", () => {
    expect(getDailyLimit(false)).toBe(20);
    expect(getDailyLimit(true)).toBeGreaterThan(0);
  });
});
