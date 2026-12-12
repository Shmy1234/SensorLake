import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { EmptyRecordingState, ErrorState, LoadingState, WorkspaceTabs } from "./App";
import { Benchmarks, BenchmarkSummary } from "./Benchmarks";
import { estimate } from "./estimate";
import { QueryControls, QueryResults } from "./QueryPanel";
import { buildQuerySpec } from "./state";
import { dropoutBands, Timeline } from "./Timeline";
import type { Bench, Overview } from "./types";

const fixtureOverview: Overview = JSON.parse(
  readFileSync(new URL("../public/data/overview.json", import.meta.url), "utf8"),
);
const fixtureBench: Bench = JSON.parse(
  readFileSync(new URL("../public/data/bench.json", import.meta.url), "utf8"),
);

describe("viewer state components", () => {
  it("renders accessible loading, error, and empty recording states", () => {
    const loadingHtml = renderToStaticMarkup(<LoadingState />);
    expect(loadingHtml).toContain('role="status"');
    expect(loadingHtml).toContain('aria-live="polite"');
    expect(loadingHtml).toContain("Loading generated recording");

    const errorHtml = renderToStaticMarkup(
      <ErrorState message="Cannot load bench.json (HTTP 500)." retry={() => undefined} />,
    );
    expect(errorHtml).toContain('role="alert"');
    expect(errorHtml).toContain("Cannot load bench.json (HTTP 500).");
    expect(errorHtml).toContain("Try again");

    const emptyHtml = renderToStaticMarkup(<EmptyRecordingState reload={() => undefined} />);
    expect(emptyHtml).toContain("No topics in this recording");
    expect(emptyHtml).toContain("node demo.mjs --data-only");
    expect(emptyHtml).toContain("Reload data");
  });

  it("renders ARIA tablist semantics with roving tabindex in WorkspaceTabs", () => {
    const html = renderToStaticMarkup(<WorkspaceTabs view="query" change={() => undefined} />);
    expect(html).toContain('role="tablist"');
    expect(html).toContain('id="tab-query"');
    expect(html).toContain('aria-selected="true"');
    expect(html).toContain('aria-controls="panel-query"');
    expect(html).toContain('tabIndex="0"'.toLowerCase());
    expect(html).toContain('tabIndex="-1"'.toLowerCase());
  });
});

describe("timeline dropout handling and query panels", () => {
  it("clamps dropout bands to recording duration and filters zero-width ranges", () => {
    const bands = dropoutBands(
      {
        period_ns: 33_333_333,
        skew_ns: 0,
        dropouts_ns: [
          [-2_000_000_000, 5_000_000_000],
          [55_000_000_000, 65_000_000_000],
          [10_000_000_000, 10_000_000_000],
        ],
      },
      60,
    );
    expect(bands).toHaveLength(2);
    expect(bands[0]?.leftPercent).toBe(0);
    expect(bands[0]?.widthPercent).toBeCloseTo((5 / 60) * 100, 5);
    expect(bands[1]?.leftPercent).toBeCloseTo((55 / 60) * 100, 5);
    expect(bands[1]?.widthPercent).toBeCloseTo((5 / 60) * 100, 5);
    expect(dropoutBands(undefined, 60)).toEqual([]);
    expect(dropoutBands(fixtureOverview.truth?.topics["/camera"], 0)).toEqual([]);
  });

  it("renders Timeline, QueryControls, and QueryResults with accessible markup", () => {
    const settings = { start: 12, span: 2, hz: 10, corrected: true, tolerance: 1 };
    const spec = buildQuerySpec(fixtureOverview, settings);
    const result = estimate(fixtureOverview, spec);

    const timelineHtml = renderToStaticMarkup(
      <Timeline overview={fixtureOverview} start={12} span={2} duration={60} corrected={true} touched={result.touchedChunks} />,
    );
    expect(timelineHtml).toContain("Recording timeline");
    expect(timelineHtml.match(/class="selection"/g)).toHaveLength(1);
    expect(timelineHtml).toContain("Visible topic");
    expect(timelineHtml).toContain("Generated dropout:");
    expect(timelineHtml).toContain("generated dropout intervals.");
    expect(timelineHtml).toContain(`aria-label="${result.chunksTouched} of ${result.chunksTotal} chunks estimated to be decoded."`);
    expect(timelineHtml).toContain(`${result.chunksTouched} / ${result.chunksTotal} <small>chunks touched</small>`);
    expect(timelineHtml.match(/class="chunk touched"/g)).toHaveLength(result.chunksTouched);

    const controlsHtml = renderToStaticMarkup(
      <QueryControls
        settings={settings}
        duration={60}
        update={() => undefined}
        exportQuery={() => undefined}
        dropout={() => undefined}
      />,
    );
    expect(controlsHtml).toContain('aria-valuetext="12.0 s"');
    expect(controlsHtml).toContain("Export query spec");
    expect(controlsHtml).toContain("Jump to a generated dropout");

    const resultsHtml = renderToStaticMarkup(<QueryResults result={result} />);
    expect(resultsHtml).toContain("ESTIMATED");
    expect(resultsHtml).toContain('role="progressbar"');
    expect(resultsHtml).toContain("Estimated alignment coverage per topic");
    expect(resultsHtml).toContain("/camera");
  });
});

describe("benchmark views", () => {
  it("renders benchmark summary, mismatch warning state, and full benchmark tables", () => {
    const summaryHtml = renderToStaticMarkup(
      <BenchmarkSummary bench={fixtureBench} expand={() => undefined} />,
    );
    expect(summaryHtml).toContain("IDENTICAL OUTPUT");
    expect(summaryHtml).toContain("Measured on generated data");
    expect(summaryHtml).toContain("59.9 s span: 74.443 vs 66.985 ms (0.9×)");

    const mismatchBench: Bench = {
      ...fixtureBench,
      cases: fixtureBench.cases.map((entry, index) =>
        index === 0 ? { ...entry, identical: false } : entry,
      ),
    };
    const mismatchSummary = renderToStaticMarkup(
      <BenchmarkSummary
        bench={{ ...mismatchBench, cases: mismatchBench.cases.slice(0, 1) }}
        expand={() => undefined}
      />,
    );
    expect(mismatchSummary).toContain("OUTPUT MISMATCH");

    const fullHtml = renderToStaticMarkup(<Benchmarks bench={fixtureBench} />);
    expect(fullHtml).toContain("Indexed query vs full decode");
    expect(fullHtml).toContain("Clock correction matters");
    expect(fullHtml).toContain("All measured windows");
    expect(fullHtml).toContain('aria-label="Measured query latency table"');
    expect(fullHtml).toContain("Measured query latency across window durations and start offsets");
  });
});
