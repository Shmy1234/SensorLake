export interface TopicOverview {
  name: string;
  encoding: string;
  messages: number;
  log_ns: number[];
}

export interface ChunkInfo {
  offset: number;
  length: number;
  start_ns: number;
  end_ns: number;
  uncompressed_size: number;
}

export interface TopicTruth {
  period_ns: number;
  skew_ns: number;
  dropouts_ns: [number, number][];
}

export interface Truth {
  seed: number;
  start_ns: number;
  duration_ns: number;
  topics: Record<string, TopicTruth>;
}

export interface Overview {
  origin_ns: string;
  recording: string | null;
  recording_bytes: number;
  index_bytes: number;
  topics: TopicOverview[];
  chunks: ChunkInfo[];
  truth: Truth | null;
}

export interface Spread {
  n: number;
  median: number;
  p25: number;
  p75: number;
  min: number;
  max: number;
}

export interface Io {
  recording_bytes_read: number;
  index_bytes_read: number;
  bytes_decompressed: number;
  messages_decoded: number;
  payload_bytes_decoded: number;
}

export interface EngineResult {
  latency_ms: Spread;
  io: Io;
}

export interface BenchCase {
  window_s: number;
  start_s: number;
  rows: number;
  identical: boolean;
  speedup_median: number;
  indexed: EngineResult;
  naive: EngineResult;
}

export interface ErrorSummary {
  n: number;
  mean: number;
  mean_abs: number;
  p95_abs: number;
  max_abs: number;
}

export interface AlignedTopic {
  topic: string;
  unit: string;
  present: number;
  missing: number;
  error: ErrorSummary;
  series: (number | null)[];
}

export interface AlignmentMode {
  offset_corrected: boolean;
  topics: AlignedTopic[];
}

export interface SweepPoint {
  delta_ms: number;
  mean_abs: number;
  p95_abs: number;
}

export interface Alignment {
  rows: number;
  row_period_ns: number;
  imu_skew_ns: number | null;
  imu_offset_sweep: SweepPoint[];
  modes: AlignmentMode[];
}

export interface Bench {
  label: string;
  seed: number;
  duration_s: number;
  environment: {
    os: string;
    arch: string;
    logical_cpus: number | null;
    build: string;
    cache: string;
    repeats_per_case: number;
  };
  recording_bytes: number;
  index: { bytes: number; build_ms: number };
  cases: BenchCase[];
  alignment: Alignment;
}

export interface TopicReport {
  present: number;
  missing: number[];
  reused: number;
}

export interface ReferenceReport {
  spec: import("./planner").QuerySpec;
  report: { rows: number; topics: Record<string, TopicReport> };
}

export interface ReplayFrame {
  spec: Pick<ReferenceReport["spec"], "start_ns" | "period_ns" | "count">;
  report: ReferenceReport["report"] & {
    decoded_chunks: number[];
    io: Pick<Io, "bytes_decompressed">;
  };
}
