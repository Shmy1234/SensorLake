import { describe, expect, it } from "vitest";
import { parseOverview, parseBench, exportSpec, initialWindow } from "./data";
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
});
