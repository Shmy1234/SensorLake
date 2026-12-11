import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { estimate } from "./estimate";
import { planTopic, type TopicRequest } from "./planner";
import type { Overview, ReferenceReport } from "./types";

const request = (method: "nearest" | "linear", tolerance_ns: number, offset_ns = 0): TopicRequest => ({
  topic: "/t",
  method,
  tolerance_ns,
  offset_ns,
});

describe("planner", () => {
  it("prefers the earlier sample on a tie", () => {
    expect(planTopic(request("nearest", 10), [0, 10], [5]).picks).toEqual([{ kind: "nearest", sample: 0 }]);
  });

  it("is missing beyond the tolerance and present on the edge", () => {
    const plan = planTopic(request("nearest", 4), [0, 10], [4, 5, 6]);
    expect(plan.present).toBe(2);
    expect(plan.missing).toEqual([1]);
  });

  it("counts a sample that serves several rows as reused", () => {
    const plan = planTopic(request("nearest", 100), [0], [0, 10, 20]);
    expect(plan.reused).toBe(2);
  });

  it("applies the offset before aligning", () => {
    const plan = planTopic(request("nearest", 0, -5), [5, 15], [0, 10]);
    expect(plan.present).toBe(2);
  });

  it("interpolates only between two samples within tolerance", () => {
    const plan = planTopic(request("linear", 6), [0, 10], [0, 5, 20]);
    expect(plan.picks[0]).toEqual({ kind: "linear", before: 0, after: 0 });
    expect(plan.picks[1]).toEqual({ kind: "linear", before: 0, after: 1 });
    expect(plan.picks[2]).toEqual({ kind: "missing" });
  });

  it("never counts linear interpolated rows as reused even at high output rates", () => {
    const plan = planTopic(request("linear", 100), [0, 100], [10, 20, 30, 40]);
    expect(plan.present).toBe(4);
    expect(plan.missing).toEqual([]);
    expect(plan.reused).toBe(0);
  });

  it("estimates zero chunks and zero bytes when a window has zero coverage", () => {
    const overview: Overview = JSON.parse(
      readFileSync(new URL("../public/data/overview.json", import.meta.url), "utf8"),
    );
    const result = estimate(overview, {
      start_ns: 90_000_000_000,
      period_ns: 100_000_000,
      count: 5,
      topics: [{ topic: "/camera", method: "nearest", tolerance_ns: 40_000_000, offset_ns: 0 }],
    });
    expect(result.chunksTouched).toBe(0);
    expect(result.bytesDecompressed).toBe(0);
    expect(result.topics[0]?.plan.present).toBe(0);
    expect(result.topics[0]?.plan.missing).toEqual([0, 1, 2, 3, 4]);
  });
});

describe("parity with the sensorlake command line", () => {
  it("reproduces the reference report for the shipped spec", () => {
    const read = (name: string) => readFileSync(new URL(`../public/data/${name}`, import.meta.url), "utf8");
    const overview: Overview = JSON.parse(read("overview.json"));
    const reference: ReferenceReport = JSON.parse(read("reference.json"));
    const result = estimate(overview, reference.spec);
    for (const outcome of result.topics) {
      const expected = reference.report.topics[outcome.name];
      expect(outcome.plan.present).toBe(expected?.present);
      expect(outcome.plan.missing).toEqual(expected?.missing);
      expect(outcome.plan.reused).toBe(expected?.reused);
    }
    expect(result.topics.length).toBe(Object.keys(reference.report.topics).length);
  });
});
