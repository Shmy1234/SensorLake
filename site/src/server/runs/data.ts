import fs from "node:fs";
import path from "node:path";

export type ChunkMeta = {
  offset: number;
  length: number;
  uncompressed_size: number;
  start_ns: number;
  end_ns: number;
};

export type IoReport = {
  bytes_decompressed: number;
  index_bytes_read: number;
  messages_decoded: number;
  payload_bytes_decoded: number;
  recording_bytes_read: number;
};

export type QueryReport = {
  decoded_chunks: number[];
  io: IoReport;
  rows: number;
  topics: string[];
};

export type ResidualRow = {
  t_ms: number;
  "/camera": number | null;
  "/imu": number | null;
  "/lidar": number | null;
};

export type ReplayWindow = {
  start_ms: number;
  period_ms: number;
  count: number;
  tolerance_ms: number;
  offset_corrected: boolean;
  spec: {
    start_ns: number;
    period_ns: number;
    count: number;
    topics: Array<{
      topic: string;
      method: string;
      tolerance_ns: number;
      offset_ns: number;
    }>;
  };
  report: QueryReport;
  missing_counts: Record<string, number>;
  rows: ResidualRow[];
};

export type QueryRun = ReplayWindow & {
  preset: string;
  label: string;
};

export type RecordingRun = {
  id: string;
  label: string;
  seed: number;
  duration_s: number;
  recording_bytes: number;
  sidecar_bytes: number;
  origin_ns: number;
  offsets_ns: Record<string, number>;
  skews_ms: Record<string, number>;
  inspect: {
    chunks: ChunkMeta[];
    index_bytes: number;
    origin_ns: number;
    recording: string;
    recording_bytes: number;
    topics: Array<{
      topic: string;
      messages?: number;
      count?: number;
    }>;
  };
  replay_windows: ReplayWindow[];
  query_runs: QueryRun[];
};

export type BenchCase = {
  identical: boolean;
  rows: number;
  speedup_median: number;
  start_s: number;
  window_s: number;
  indexed: {
    io: IoReport;
    latency_ms: {
      min: number;
      p25: number;
      median: number;
      p75: number;
      max: number;
      n: number;
    };
  };
  naive: {
    io: IoReport;
    latency_ms: {
      min: number;
      p25: number;
      median: number;
      p75: number;
      max: number;
      n: number;
    };
  };
};

export type AlignmentTopicSummary = {
  topic: string;
  unit: string;
  present: number;
  missing: number;
  error: {
    mean: number;
    mean_abs: number;
    p95_abs: number;
    max_abs: number;
    n: number;
  };
  series: number[];
};

export type BenchmarkData = {
  alignment: {
    first_row_offset_ns: number;
    imu_skew_ns: number;
    row_period_ns: number;
    rows: number;
    imu_offset_sweep: Array<{
      delta_ms: number;
      mean_abs: number;
      p95_abs: number;
    }>;
    modes: Array<{
      offset_corrected: boolean;
      topics: AlignmentTopicSummary[];
    }>;
  };
  cases: BenchCase[];
};

export type CatalogEntry = {
  id: string;
  kind: "recording" | "query" | "benchmark";
  feature: "recordings" | "query-lab" | "benchmarks";
  title: string;
  subtitle: string;
  seed?: number;
  duration_s?: number;
  recording_id?: string;
  recording_bytes?: number;
  sidecar_bytes?: number;
  chunks_total?: number;
  sample_chunks_decoded?: number;
  sample_decompressed_bytes?: number;
  camera_missing_total?: number;
  offset_corrected?: boolean;
  decompressed_bytes?: number;
  messages_decoded?: number;
  cases_count?: number;
};

let cachedRecordings: RecordingRun[] | null = null;
let cachedBenchmarks: BenchmarkData | null = null;
let cachedCatalog: CatalogEntry[] | null = null;

function resolveDataFile(name: string): string {
  const candidates = [
    path.join(process.cwd(), "data", "runs", name),
    path.join(process.cwd(), "site", "data", "runs", name),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  throw new Error(`run data file not found: ${name}`);
}

export function loadRecordings(): RecordingRun[] {
  if (!cachedRecordings) {
    cachedRecordings = JSON.parse(
      fs.readFileSync(resolveDataFile("recordings.json"), "utf8"),
    ) as RecordingRun[];
  }
  return cachedRecordings;
}

export function bestWindow({ cases }: BenchmarkData) {
  const best = cases.filter((c) => c.identical).sort((a, b) => b.speedup_median - a.speedup_median)[0];
  if (!best) return { best: null, percent: null };
  const percent = (100 * best.indexed.io.bytes_decompressed / best.naive.io.bytes_decompressed).toFixed(2);
  return { best, percent };
}

export function loadBenchmarks(): BenchmarkData {
  if (!cachedBenchmarks) {
    cachedBenchmarks = JSON.parse(
      fs.readFileSync(resolveDataFile("benchmarks.json"), "utf8"),
    ) as BenchmarkData;
  }
  return cachedBenchmarks;
}

export function loadCatalog(): CatalogEntry[] {
  if (!cachedCatalog) {
    cachedCatalog = JSON.parse(
      fs.readFileSync(resolveDataFile("index.json"), "utf8"),
    ) as CatalogEntry[];
  }
  return cachedCatalog;
}

export function findRecording(id: string): RecordingRun | undefined {
  return loadRecordings().find((rec) => rec.id === id);
}

export function findQueryRun(runId: string): { recording: RecordingRun; query: QueryRun } | undefined {
  for (const rec of loadRecordings()) {
    for (const qr of rec.query_runs) {
      if (`query-${rec.seed}-${qr.preset}` === runId) {
        return { recording: rec, query: qr };
      }
    }
  }
  return undefined;
}

export function planChunksForWindow(
  chunks: ChunkMeta[],
  originNs: number,
  startMs: number,
  durationMs: number,
  toleranceMs: number,
): number[] {
  const winStart = originNs + (startMs - toleranceMs) * 1_000_000;
  const winEnd = originNs + (startMs + durationMs + toleranceMs) * 1_000_000;
  const selected: number[] = [];
  chunks.forEach((chunk, index) => {
    const cStart = chunk.start_ns < originNs ? originNs + chunk.start_ns : chunk.start_ns;
    const cEnd = chunk.end_ns < originNs ? originNs + chunk.end_ns : chunk.end_ns;
    if (cEnd >= winStart && cStart <= winEnd) {
      selected.push(index);
    }
  });
  return selected;
}

export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`;
  }
  if (bytes >= 1024) {
    return `${(bytes / 1024).toFixed(1)} KiB`;
  }
  return `${bytes} B`;
}
