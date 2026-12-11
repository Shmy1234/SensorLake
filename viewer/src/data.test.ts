import { describe, expect, it } from "vitest";
import { bytes, parseOverview, parseBench, exportSpec, initialWindow } from "./data";
import type { Overview } from "./types";
import { readFileSync } from "node:fs";

const overview: Overview = {
  recording: "sample.mcap", origin_ns: "1700000000000000001",
  recording_bytes: 100, index_bytes: 5, topics: [], chunks: [], truth: null,
};

describe("demo boundaries", () => {
  it("accepts an empty recording so the UI can show its empty state", () => {
    expect(parseOverview(overview).topics).toEqual([]);
  });
  it("rejects malformed and unordered timeline data", () => {
    expect(() => parseOverview({ ...overview, chunks: [{}] })).toThrow();
    expect(() => parseOverview({ ...overview, topics: [{ name: "/imu", encoding: "json", messages: 2, log_ns: [10, 0] }] })).toThrow();
  });
  it("rejects incomplete benchmark data", () => {
    expect(() => parseBench({ cases: [] })).toThrow();
  });
  it("rejects negative sizes and missing benchmark display metadata", () => {
    expect(() => parseOverview({ ...overview, recording_bytes: -1 })).toThrow();
    const bench = JSON.parse(readFileSync(new URL("../public/data/bench.json", import.meta.url), "utf8"));
    delete bench.environment.build;
    expect(() => parseBench(bench)).toThrow();
  });
  it("exports absolute nanoseconds without losing precision", () => {
    const text = exportSpec(overview, { start_ns: 100, period_ns: 10, count: 2, topics: [] });
    expect(text).toContain('"start_ns": 1700000000000000101');
  });
  it("bounds invalid shared query parameters", () => {
    expect(initialWindow(new URLSearchParams("start=NaN&span=-5&hz=999"), 60)).toEqual({ start: 12, span: 2, hz: 10 });
    expect(initialWindow(new URLSearchParams("start=59&span=10&hz=20"), 60)).toEqual({ start: 50, span: 10, hz: 20 });
  });
  it("keeps shared rate and span values within the supported controls", () => {
    expect(initialWindow(new URLSearchParams("span=3&hz=15"), 60)).toEqual({ start: 12, span: 2, hz: 10 });
  });
  it("formats byte sizes cleanly in KiB and MiB", () => {
    expect(bytes(512)).toBe("0.5 KiB");
    expect(bytes(1024 * 64)).toBe("64.0 KiB");
    expect(bytes(1_048_576 * 2.5)).toBe("2.50 MiB");
  });
  it("rejects malformed truth dropout bounds and non-finite benchmark sweep points", () => {
    expect(() =>
      parseOverview({
        ...overview,
        truth: {
          seed: 7,
          start_ns: 0,
          duration_ns: 60_000_000_000,
          topics: { "/camera": { period_ns: 33_333_333, skew_ns: 0, dropouts_ns: [[1]] } },
        },
      }),
    ).toThrow();
    const bench = JSON.parse(readFileSync(new URL("../public/data/bench.json", import.meta.url), "utf8"));
    bench.alignment.imu_offset_sweep[0].mean_abs = "bad";
    expect(() => parseBench(bench)).toThrow();
  });
  it("exports CLI-compatible query specs preserving topic methods, offsets, and tolerances", () => {
    const exported = exportSpec(overview, {
      start_ns: 2_500_000_000,
      period_ns: 100_000_000,
      count: 20,
      topics: [
        { topic: "/camera", method: "nearest", tolerance_ns: 40_000_000, offset_ns: -8_000_000 },
        { topic: "/imu", method: "linear", tolerance_ns: 20_000_000, offset_ns: 5_000_000 },
      ],
    });
    expect(exported).toContain('"start_ns": 1700000002500000001');
    const parsed = JSON.parse(exported);
    expect(parsed.count).toBe(20);
    expect(parsed.topics).toHaveLength(2);
    expect(parsed.topics[0]).toMatchObject({ topic: "/camera", method: "nearest", offset_ns: -8_000_000 });
    expect(parsed.topics[1]).toMatchObject({ topic: "/imu", method: "linear", offset_ns: 5_000_000 });
  });
});
