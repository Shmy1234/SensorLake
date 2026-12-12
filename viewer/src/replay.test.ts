import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { parseOverview, parseReplay } from "./data";
import { ReplayScene } from "./Replay";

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

  it("labels the first recorded frame with its CLI chunk reads and transport controls", () => {
    const frames = parseReplay(readFixture("replay"), overview);
    const html = renderToStaticMarkup(createElement(ReplayScene, { frames, overview }));
    expect(html).toContain("Recorded Rust CLI results on generated data");
    expect(html).toContain("Recorded reads");
    expect(html).toContain(`${frames[0]!.report.decoded_chunks.length} of ${overview.chunks.length} chunks decoded.`);
    expect(html).toContain(`Decoded chunks: ${frames[0]!.report.decoded_chunks.map((index) => index + 1).join(", ")}.`);
    for (const label of [">Play<", ">Step forward<", ">Reset<", `Window 1 of ${frames.length}`]) expect(html).toContain(label);
    expect(html).not.toContain("Estimated selection");
  });
});
