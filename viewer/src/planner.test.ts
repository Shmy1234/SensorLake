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
