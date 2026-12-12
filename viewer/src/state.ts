import { initialWindow } from "./data";
import type { QuerySpec } from "./planner";
import type { BenchCase, Overview } from "./types";

export type View = "overview" | "query" | "replay" | "benchmarks";
export type Theme = "dark" | "light";

export interface WindowSettings {
  start: number;
  span: number;
  hz: number;
  corrected: boolean;
  tolerance: number;
}

export const VIEWS: readonly View[] = ["overview", "query", "replay", "benchmarks"];

export const VIEW_LABELS: Record<View, string> = {
  overview: "Overview",
  query: "Query lab",
  replay: "Chunk replay",
  benchmarks: "Benchmarks",
};

export function parseView(params: URLSearchParams): View {
  const value = params.get("view");
  return value === "query" || value === "replay" || value === "benchmarks" ? value : "overview";
}

export function parseTheme(params: URLSearchParams, fallback: Theme = "dark"): Theme {
  const theme = params.get("theme");
  return theme === "light" || theme === "dark" ? theme : fallback;
}

export function toggleTheme(theme: Theme): Theme {
  return theme === "dark" ? "light" : "dark";
}

export function parseSettings(params: URLSearchParams, duration: number): WindowSettings {
  const raw = params.get("tolerance");
  const parsed = raw !== null && raw.trim() !== "" ? Number(raw) : 1;
  const tolerance = Number.isFinite(parsed) && parsed >= 0 && parsed <= 3 ? parsed : 1;
  return {
    ...initialWindow(params, duration),
    corrected: params.get("corrected") !== "0",
    tolerance,
  };
}

export function parseBenchCase(params: URLSearchParams, count: number): number {
  const raw = params.get("case");
  if (raw === null || raw.trim() === "") return 0;
  const requested = Number(raw);
  return Number.isInteger(requested) && requested >= 0 && requested < count ? requested : 0;
}

export function applySearchParams(
  currentSearch: string,
  entries: Record<string, string | number | boolean>,
): string {
  const params = new URLSearchParams(currentSearch);
  for (const [key, value] of Object.entries(entries)) {
    params.set(key, typeof value === "boolean" ? (value ? "1" : "0") : String(value));
  }
  const encoded = params.toString();
  return encoded ? `?${encoded}` : "";
}

export function clampWindowUpdate(
  previous: WindowSettings,
  next: Partial<WindowSettings>,
  duration: number,
): WindowSettings {
  const merged = { ...previous, ...next };
  const maxStart = Math.max(0, duration - merged.span);
  return {
    ...merged,
    start: Math.min(Math.max(0, merged.start), maxStart),
  };
}

export function buildQuerySpec(overview: Overview, settings: WindowSettings): QuerySpec {
  return {
    start_ns: Math.round(settings.start * 1e9),
    period_ns: Math.round(1e9 / settings.hz),
    count: Math.max(1, Math.round(settings.span * settings.hz)),
    topics: overview.topics.map((topic) => ({
      topic: topic.name,
      method: topic.name === "/imu" ? "linear" : "nearest",
      tolerance_ns: Math.round(
        (topic.name === "/imu" ? 20 : topic.name === "/lidar" ? 60 : 40) *
          settings.tolerance *
          1e6,
      ),
      offset_ns: settings.corrected ? -(overview.truth?.topics[topic.name]?.skew_ns ?? 0) : 0,
    })),
  };
}

export function firstDropoutStart(
  overview: Overview,
  span: number,
  duration: number,
): number | null {
  const from = overview.truth?.topics["/camera"]?.dropouts_ns[0]?.[0];
  if (from === undefined) return null;
  const target = Math.floor((from / 1e9 - 0.2) * 10) / 10;
  return Math.min(Math.max(0, target), Math.max(0, duration - span));
}

export function formatDecompressedShare(indexedBytes: number, naiveBytes: number): string {
  return `${((indexedBytes / Math.max(1, naiveBytes)) * 100).toFixed(2)}%`;
}

export function formatLatencySpread(p25: number, p75: number): string {
  return `${p25.toFixed(3)}–${p75.toFixed(3)} ms`;
}

export function formatSpeedup(speedup: number): string {
  return `${speedup.toFixed(1)}×`;
}

export function formatCaseLabel(item: BenchCase): string {
  return `${item.window_s.toFixed(1)} s window at ${item.start_s.toFixed(3)} s`;
}
