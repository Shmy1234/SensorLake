import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseOverview, parseReplay } from "./data";

const readFixture = (name: string) =>
  JSON.parse(readFileSync(new URL(`../public/data/${name}.json`, import.meta.url), "utf8"));
const overview = parseOverview(readFixture("overview"));

describe("recorded query replay", () => {
  it("crosses a generated camera gap and recovers with the CLI's chunk reads", () => {
    const frames = parseReplay(readFixture("replay"), overview);
    const cameraMissing = frames.map((frame) => frame.report.topics["/camera"]?.missing.length);
    expect(cameraMissing[0]).toBe(0);
    expect(cameraMissing).toContain(10);
    expect(cameraMissing.at(-1)).toBe(0);
    expect(new Set(frames.map((frame) => frame.report.decoded_chunks.join(","))).size).toBeGreaterThan(1);
  });

  it("rejects foreign recordings and reports with inconsistent chunk reads", () => {
    const fixture = readFixture("replay");
    expect(() => parseReplay({ ...fixture, seed: fixture.seed + 1 }, overview)).toThrow("different recording");
    fixture.frames[0].report.decoded_chunks = [];
    expect(() => parseReplay(fixture, overview)).toThrow("decompression total");
  });
});
