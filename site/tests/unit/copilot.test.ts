import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildGroundedStubAnswer, consumeAiQuota, getDailyLimit } from "@/server/ai/copilot";
import { checkRateLimit } from "@/server/auth";
import { ensureDbReady, schema } from "@/server/db";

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

  it("enforces daily limits atomically under concurrent bursts", async () => {
    expect(getDailyLimit(false)).toBe(20);
    const db = await ensureDbReady();
    const uid = `u-cap-${crypto.randomUUID()}`;
    await db.insert(schema.user).values({
      id: uid,
      name: "Quota Tester",
      email: `${uid}@sensorlake.test`,
    });

    const results = await Promise.all(
      Array.from({ length: 25 }, () => consumeAiQuota(uid, false)),
    );
    const allowed = results.filter((r) => r.allowed);
    const rejected = results.filter((r) => !r.allowed);
    expect(allowed.length).toBe(20);
    expect(rejected.length).toBe(5);
  });

  it("enforces IP rate limits atomically under concurrent requests", async () => {
    const ip = `198.51.100.${crypto.randomInt(1, 250)}`;
    const bucket = `test-bucket-${crypto.randomUUID()}`;
    const results = await Promise.all(
      Array.from({ length: 8 }, () => checkRateLimit(bucket, ip, 5)),
    );
    expect(results.filter((r) => r.allowed).length).toBe(5);
    expect(results.filter((r) => !r.allowed).length).toBe(3);
  });
});
