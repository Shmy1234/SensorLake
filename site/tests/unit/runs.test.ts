import { describe, expect, it } from "vitest";
import {
  bestWindow,
  findQueryRun,
  findRecording,
  formatBytes,
  loadBenchmarks,
  loadCatalog,
  loadRecordings,
  planChunksForWindow,
} from "@/server/runs/data";

describe("run library data", () => {
  it("loads all four seeded recordings from Rust CLI output", () => {
    const recordings = loadRecordings();
    expect(recordings.length).toBe(4);
    expect(recordings[0].id).toBe("rec-seed-7-60s");
    expect(recordings[0].inspect.chunks.length).toBeGreaterThan(50);
    expect(recordings[0].replay_windows.length).toBe(5);
  });

  it("reports only verified speedups and handles missing matches", () => {
    const data = loadBenchmarks();
    expect(bestWindow(data).best?.speedup_median.toFixed(1)).toBe("47.9");
    const cases = data.cases.map((c) => ({ ...c, identical: false }));
    expect(bestWindow({ ...data, cases }).best).toBeNull();
    expect(bestWindow({ ...data, cases: [] }).best).toBeNull();
  });

  it("loads benchmark cases and alignment sweep", () => {
    const bench = loadBenchmarks();
    expect(bench.cases.length).toBeGreaterThan(0);
    expect(bench.cases.every((c) => c.identical)).toBe(true);
    expect(bench.alignment.imu_offset_sweep.length).toBeGreaterThan(5);
  });

  it("resolves recordings, query runs, and catalog entries", () => {
    expect(findRecording("rec-seed-7-60s")?.seed).toBe(7);
    expect(findQueryRun("query-7-short-20hz-corrected")?.query.offset_corrected).toBe(true);
    expect(loadCatalog().length).toBeGreaterThanOrEqual(17);
  });

  it("plans overlapping chunks for a time window and formats bytes", () => {
    const rec = findRecording("rec-seed-7-60s")!;
    const selected = planChunksForWindow(rec.inspect.chunks, rec.origin_ns, 2000, 500, 40);
    expect(selected.length).toBeGreaterThan(0);
    expect(selected.length).toBeLessThan(5);
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(91697)).toBe("89.5 KiB");
    expect(formatBytes(16 * 1024 * 1024)).toBe("16.00 MiB");
  });
});
