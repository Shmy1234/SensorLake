import type { Bench, Overview, ReplayFrame } from "./types";
import type { QuerySpec } from "./planner";

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Expected a JSON object.");
  return value as Record<string, unknown>;
}

function finite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function array(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw new Error("Expected a JSON array.");
  return value;
}

export function parseOverview(value: unknown): Overview {
  const data = object(value);
  if (typeof data.origin_ns !== "string" || !/^-?\d+$/.test(data.origin_ns)) throw new Error("Missing recording time origin.");
  if (!finite(data.recording_bytes) || !finite(data.index_bytes) || data.recording_bytes < 0 || data.index_bytes < 0) throw new Error("Invalid recording sizes.");
  for (const entry of array(data.topics)) {
    const topic = object(entry);
    const times = array(topic.log_ns);
    if (typeof topic.name !== "string" || typeof topic.encoding !== "string" || topic.messages !== times.length) throw new Error("Invalid topic metadata.");
    if (!times.every((time, at) => Number.isSafeInteger(time) && (at === 0 || Number(time) >= Number(times[at - 1])))) throw new Error("Topic timestamps must be sorted safe integers.");
  }
  for (const entry of array(data.chunks)) {
    const chunk = object(entry);
    if (![chunk.start_ns, chunk.end_ns, chunk.uncompressed_size, chunk.offset, chunk.length].every(finite) || Number(chunk.end_ns) < Number(chunk.start_ns)) throw new Error("Invalid chunk metadata.");
  }
  if (data.truth !== null) validateTruth(data.truth);
  return data as unknown as Overview;
}

function validateTruth(value: unknown) {
  const truth = object(value);
  if (!finite(truth.duration_ns) || truth.duration_ns <= 0 || !finite(truth.start_ns) || !finite(truth.seed)) throw new Error("Invalid generated ground truth.");
  for (const entry of Object.values(object(truth.topics))) {
    const topic = object(entry);
    if (!finite(topic.skew_ns) || !finite(topic.period_ns) || topic.period_ns <= 0) throw new Error("Invalid topic clock.");
    for (const pair of array(topic.dropouts_ns)) {
      const bounds = array(pair);
      if (bounds.length !== 2 || !bounds.every(finite)) throw new Error("Invalid dropout bounds.");
    }
  }
}

export function parseBench(value: unknown): Bench {
  const data = object(value);
  const environment = object(data.environment);
  if (![environment.os, environment.arch, environment.build, environment.cache].every((entry) => typeof entry === "string")) throw new Error("Missing benchmark environment.");
  if (!finite(data.duration_s) || !finite(data.seed) || !finite(environment.repeats_per_case)) throw new Error("Invalid benchmark metadata.");
  const cases = array(data.cases);
  if (!cases.length) throw new Error("No benchmark cases were exported.");
  for (const entry of cases) {
    const item = object(entry);
    if (![item.window_s, item.start_s, item.rows, item.speedup_median].every(finite) || typeof item.identical !== "boolean") throw new Error("Invalid benchmark case.");
    for (const name of ["indexed", "naive"]) {
      const engine = object(item[name]);
      const spread = object(engine.latency_ms);
      if (![spread.median, spread.p25, spread.p75, spread.n].every(finite)) throw new Error("Invalid latency distribution.");
      const io = object(engine.io);
      if (![io.recording_bytes_read, io.index_bytes_read, io.bytes_decompressed, io.messages_decoded, io.payload_bytes_decoded].every(finite)) throw new Error("Invalid I/O counters.");
    }
  }
  const alignment = object(data.alignment);
  array(alignment.imu_offset_sweep).forEach((entry) => {
    const point = object(entry);
    if (![point.delta_ms, point.mean_abs, point.p95_abs].every(finite)) throw new Error("Invalid alignment sweep.");
  });
  return data as unknown as Bench;
}

function whole(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function validateReplayReport(value: unknown, count: number, overview: Overview) {
  const report = object(value);
  const chunks = array(report.decoded_chunks);
  const decoded = new Set(chunks);
  if (decoded.size !== chunks.length || !chunks.every((index) => whole(index) && index < overview.chunks.length)) {
    throw new Error("Invalid chunk indices in recorded query.");
  }
  const bytes = overview.chunks.reduce((sum, chunk, index) => sum + (decoded.has(index) ? chunk.uncompressed_size : 0), 0);
  if (object(report.io).bytes_decompressed !== bytes) throw new Error("Recorded chunks do not match the decompression total.");
  if (report.rows !== count) throw new Error("Recorded output row count does not match the query.");
  const results = object(report.topics);
  for (const { name } of overview.topics) {
    const topic = object(results[name]);
    const missing = array(topic.missing);
    if (!whole(topic.present) || !whole(topic.reused) || topic.reused > topic.present ||
        topic.present + missing.length !== count || new Set(missing).size !== missing.length ||
        !missing.every((row) => whole(row) && row < count)) {
      throw new Error("Invalid alignment counts in recorded query.");
    }
  }
}

export function parseReplay(value: unknown, overview: Overview): ReplayFrame[] {
  const data = object(value);
  const truth = overview.truth;
  if (!truth || data.seed !== truth.seed || data.duration_ns !== truth.duration_ns || data.origin_ns !== overview.origin_ns ||
      data.recording_bytes !== overview.recording_bytes || data.index_bytes !== overview.index_bytes) {
    throw new Error("The query replay belongs to a different recording.");
  }
  const frames = array(data.frames);
  if (frames.length < 2) throw new Error("No recorded query sequence was exported.");
  let lastStart = -1;
  for (const entry of frames) {
    const frame = object(entry);
    const { start_ns, period_ns, count } = object(frame.spec);
    if (!whole(start_ns) || !whole(period_ns) || period_ns === 0 || !whole(count) || count === 0 ||
        start_ns <= lastStart || start_ns + period_ns * count > truth.duration_ns) {
      throw new Error("Invalid window in recorded query.");
    }
    validateReplayReport(frame.report, count, overview);
    lastStart = start_ns;
  }
  return frames as ReplayFrame[];
}

async function fetchJson(name: string, signal: AbortSignal): Promise<unknown> {
  const response = await fetch(`${import.meta.env.BASE_URL}data/${name}.json`, { signal });
  if (!response.ok) throw new Error(`Cannot load ${name}.json (HTTP ${response.status}). Run node demo.mjs --data-only from the repository root.`);
  return response.json();
}

export async function loadData(signal: AbortSignal) {
  const [overview, bench] = await Promise.all([fetchJson("overview", signal), fetchJson("bench", signal)]);
  return { overview: parseOverview(overview), bench: parseBench(bench) };
}

export async function loadReplay(overview: Overview, signal: AbortSignal) {
  return parseReplay(await fetchJson("replay", signal), overview);
}

export function initialWindow(params: URLSearchParams, duration: number) {
  const allowed = (name: string, fallback: number, min: number, max: number) => {
    const value = Number(params.get(name) ?? fallback);
    return Number.isFinite(value) && value >= min && value <= max ? value : fallback;
  };
  const requestedSpan = allowed("span", 2, 0.1, 10);
  const span = Math.min([0.5, 2, 5, 10].includes(requestedSpan) ? requestedSpan : 2, duration);
  const start = Math.min(allowed("start", Math.min(12, Math.max(0, duration - span)), 0, duration), duration - span);
  const requestedHz = allowed("hz", 10, 1, 100);
  const hz = [5, 10, 20, 50, 100].includes(requestedHz) ? requestedHz : 10;
  return { start, span, hz };
}

export function exportSpec(overview: Overview, spec: QuerySpec): string {
  const start = BigInt(overview.origin_ns) + BigInt(Math.round(spec.start_ns));
  return JSON.stringify({ ...spec, start_ns: "ABSOLUTE_START" }, null, 2).replace('"ABSOLUTE_START"', start.toString());
}

export function download(name: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: "application/json" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function bytes(value: number): string {
  return value >= 1_048_576 ? `${(value / 1_048_576).toFixed(2)} MiB` : `${(value / 1024).toFixed(1)} KiB`;
}
