import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { nextTabView, panelId, tabId } from "./navigation";
import {
  applySearchParams,
  buildQuerySpec,
  clampWindowUpdate,
  firstDropoutStart,
  formatCaseLabel,
  formatDecompressedShare,
  formatLatencySpread,
  formatSpeedup,
  parseBenchCase,
  parseSettings,
  parseTheme,
  parseView,
  toggleTheme,
} from "./state";
import type { Bench, Overview } from "./types";

const fixtureOverview: Overview = JSON.parse(
  readFileSync(new URL("../public/data/overview.json", import.meta.url), "utf8"),
);
const fixtureBench: Bench = JSON.parse(
  readFileSync(new URL("../public/data/bench.json", import.meta.url), "utf8"),
);

function parseHexColor(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  const full = clean.length === 3 ? clean.split("").map((ch) => ch + ch).join("") : clean;
  return [
    Number.parseInt(full.slice(0, 2), 16),
    Number.parseInt(full.slice(2, 4), 16),
    Number.parseInt(full.slice(4, 6), 16),
  ];
}

function luminance([r, g, b]: [number, number, number]): number {
  const [R, G, B] = [r, g, b].map((channel) => {
    const scaled = channel / 255;
    return scaled <= 0.03928 ? scaled / 12.92 : Math.pow((scaled + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * (R ?? 0) + 0.7152 * (G ?? 0) + 0.0722 * (B ?? 0);
}

function contrastRatio(first: string, second: string): number {
  const l1 = luminance(parseHexColor(first));
  const l2 = luminance(parseHexColor(second));
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

describe("URL state sharing and theme helpers", () => {
  it("parses valid view and theme query parameters with safe fallbacks", () => {
    expect(parseView(new URLSearchParams("view=query"))).toBe("query");
    expect(parseView(new URLSearchParams("view=benchmarks"))).toBe("benchmarks");
    expect(parseView(new URLSearchParams("view=replay"))).toBe("replay");
    expect(parseView(new URLSearchParams("view=unknown"))).toBe("overview");
    expect(parseTheme(new URLSearchParams("theme=light"))).toBe("light");
    expect(parseTheme(new URLSearchParams("theme=sepia"))).toBe("dark");
    expect(parseTheme(new URLSearchParams(), "light")).toBe("light");
    expect(parseTheme(new URLSearchParams("theme=dark"), "light")).toBe("dark");
  });

  it("toggles between dark and light themes", () => {
    expect(toggleTheme("dark")).toBe("light");
    expect(toggleTheme("light")).toBe("dark");
  });

  it("serializes and preserves shared URL query parameters", () => {
    const first = applySearchParams("", { view: "query", theme: "light", corrected: false, hz: 20 });
    const params = new URLSearchParams(first);
    expect(params.get("view")).toBe("query");
    expect(params.get("theme")).toBe("light");
    expect(params.get("corrected")).toBe("0");
    expect(params.get("hz")).toBe("20");

    const updated = applySearchParams(first, { start: 18.5, corrected: true });
    const merged = new URLSearchParams(updated);
    expect(merged.get("view")).toBe("query");
    expect(merged.get("start")).toBe("18.5");
    expect(merged.get("corrected")).toBe("1");
  });

  it("parses window settings and clamps invalid tolerances or benchmark cases", () => {
    expect(parseSettings(new URLSearchParams("start=10&span=5&hz=20&tolerance=1.5&corrected=0"), 60)).toEqual({
      start: 10,
      span: 5,
      hz: 20,
      tolerance: 1.5,
      corrected: false,
    });
    expect(parseSettings(new URLSearchParams("tolerance=9&corrected=1"), 60).tolerance).toBe(1);
    expect(parseSettings(new URLSearchParams("tolerance="), 60).tolerance).toBe(1);
    expect(parseBenchCase(new URLSearchParams("case=3"), 10)).toBe(3);
    expect(parseBenchCase(new URLSearchParams("case=99"), 10)).toBe(0);
    expect(parseBenchCase(new URLSearchParams("case=-1"), 10)).toBe(0);
    expect(parseBenchCase(new URLSearchParams("case=1.5"), 10)).toBe(0);
  });

  it("clamps window updates so the selected span stays within recording bounds", () => {
    const base = { start: 55, span: 2, hz: 10, corrected: true, tolerance: 1 };
    expect(clampWindowUpdate(base, { span: 10 }, 60).start).toBe(50);
    expect(clampWindowUpdate(base, { start: -4 }, 60).start).toBe(0);
  });
});

describe("keyboard tab navigation", () => {
  it("moves across overview, query, replay, and benchmarks tabs with wrapping", () => {
    expect(nextTabView("overview", "ArrowRight")).toBe("query");
    expect(nextTabView("query", "ArrowDown")).toBe("replay");
    expect(nextTabView("replay", "ArrowRight")).toBe("benchmarks");
    expect(nextTabView("benchmarks", "ArrowRight")).toBe("overview");
    expect(nextTabView("overview", "ArrowLeft")).toBe("benchmarks");
    expect(nextTabView("benchmarks", "ArrowUp")).toBe("replay");
    expect(nextTabView("query", "Home")).toBe("overview");
    expect(nextTabView("overview", "End")).toBe("benchmarks");
    expect(nextTabView("overview", "Enter")).toBeNull();
    expect(tabId("query")).toBe("tab-query");
    expect(panelId("benchmarks")).toBe("panel-benchmarks");
  });
});

describe("query spec building, dropout jumping, and benchmark formatting", () => {
  it("builds a query spec with known clock offsets toggled on or off", () => {
    const corrected = buildQuerySpec(fixtureOverview, {
      start: 12,
      span: 2,
      hz: 20,
      corrected: true,
      tolerance: 1.5,
    });
    const uncorrected = buildQuerySpec(fixtureOverview, {
      start: 12,
      span: 2,
      hz: 20,
      corrected: false,
      tolerance: 1.5,
    });
    expect(corrected.count).toBe(40);
    expect(corrected.period_ns).toBe(50_000_000);
    expect(corrected.topics.find((topic) => topic.topic === "/imu")?.method).toBe("linear");
    expect(corrected.topics.find((topic) => topic.topic === "/imu")?.tolerance_ns).toBe(30_000_000);
    expect(corrected.topics.find((topic) => topic.topic === "/imu")?.offset_ns).toBe(
      -(fixtureOverview.truth?.topics["/imu"]?.skew_ns ?? 0),
    );
    expect(uncorrected.topics.every((topic) => topic.offset_ns === 0)).toBe(true);
  });

  it("computes clamped start times for generated camera dropouts", () => {
    const jump = firstDropoutStart(fixtureOverview, 2, 60);
    expect(jump).not.toBeNull();
    expect(jump ?? -1).toBeGreaterThanOrEqual(0);
    expect(jump ?? 99).toBeLessThanOrEqual(58);
    expect(firstDropoutStart({ ...fixtureOverview, truth: null }, 2, 60)).toBeNull();
  });

  it("formats benchmark comparison percentages, IQRs, speedups, and labels", () => {
    const sample = fixtureBench.cases[0];
    expect(sample).toBeDefined();
    if (!sample) return;
    expect(formatDecompressedShare(sample.indexed.io.bytes_decompressed, sample.naive.io.bytes_decompressed)).toMatch(
      /^\d+\.\d{2}%$/,
    );
    expect(formatDecompressedShare(50, 0)).toBe("5000.00%");
    expect(formatLatencySpread(1.2346, 2.3456)).toBe("1.235–2.346 ms");
    expect(formatSpeedup(sample.speedup_median)).toBe(`${sample.speedup_median.toFixed(1)}×`);
    expect(formatCaseLabel(sample)).toBe(`${sample.window_s.toFixed(1)} s window at ${sample.start_s.toFixed(3)} s`);
  });

  it("maintains WCAG AA 4.5:1 contrast across dark and light token palettes", () => {
    const css = readFileSync(new URL("./tokens.css", import.meta.url), "utf8");
    const [darkBlock = "", lightBlock = ""] = css.split(':root[data-theme="light"]');
    for (const block of [darkBlock, lightBlock]) {
      const vars: Record<string, string> = {};
      for (const match of block.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{3,6})(?![0-9a-fA-F])/g)) {
        const key = match[1];
        const value = match[2];
        if (key && value) vars[key] = value;
      }
      for (const bg of ["canvas", "surface", "surface-raised", "surface-inset", "interactive-hover"]) {
        for (const fg of ["text", "text-muted", "brand", "success", "warning", "danger"]) {
          const fgColor = vars[fg];
          const bgColor = vars[bg];
          expect(fgColor && bgColor ? contrastRatio(fgColor, bgColor) : 0).toBeGreaterThanOrEqual(4.5);
        }
      }
      for (const mark of ["camera", "imu", "lidar", "missing", "border-strong"]) {
        expect(contrastRatio(vars[mark] ?? "#000", vars["surface-inset"] ?? "#000")).toBeGreaterThanOrEqual(3);
      }
      expect(contrastRatio(vars["on-brand"] ?? "#000", vars["brand"] ?? "#fff")).toBeGreaterThanOrEqual(4.5);
    }
  });
});
