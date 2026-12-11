import { useEffect, useMemo, useState } from "react";
import { bytes, download, exportSpec, initialWindow, loadData } from "./data";
import { estimate } from "./estimate";
import { Timeline } from "./Timeline";
import { QueryControls, QueryResults, type WindowSettings } from "./QueryPanel";
import { BenchmarkSummary, Benchmarks } from "./Benchmarks";
import { Icon } from "./icons";
import type { Bench, Overview } from "./types";
import type { QuerySpec } from "./planner";

type Dataset = { overview: Overview; bench: Bench };
type LoadState = { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready"; data: Dataset };
type View = "overview" | "query" | "benchmarks";
const titles: Record<View, [string, string]> = {
  overview: ["Recording overview", "From asynchronous streams to aligned training windows."],
  query: ["Plan an aligned window", "Set a window, inspect gaps, and export a spec for the Rust engine."],
  benchmarks: ["The cost of a window", "Selective decoding, measured against a full-recording scan."],
};

function Sidebar({ view, change }: { view: View; change: (view: View) => void }) {
  return <aside className="sidebar"><a className="brand" href="?"><span className="brand-mark"><Icon name="wave" size={24} /></span><span>SensorLake<small>ROBOTICS DATA ENGINE</small></span></a><div className="workspace-label">WORKSPACE <span>v0.1</span></div><nav aria-label="Workspace">{(["overview", "query", "benchmarks"] as const).map((item, at) => <button key={item} aria-current={view === item ? "page" : undefined} className={view === item ? "nav-item active" : "nav-item"} onClick={() => change(item)}><Icon name={item === "benchmarks" ? "bench" : item} /><span>{["Overview", "Query lab", "Benchmarks"][at]}</span><span className="nav-index">0{at + 1}</span></button>)}</nav><div className="sidebar-bottom"><div className="engine-status"><span className="status-dot" /><span>Local-first. CPU-only.</span></div><p>Index once.<br />Decode what matters.</p><span className="mono muted">MCAP → INDEX → ARROW</span></div></aside>;
}

function LoadingState() {
  return <div role="status" className="loading-state"><span>Loading generated recording and measured results…</span><div className="skeleton stats-skeleton" /><div className="skeleton timeline-skeleton" /><div className="skeleton timeline-skeleton" /></div>;
}

function Metrics({ overview, duration }: { overview: Overview; duration: number }) {
  const total = overview.topics.reduce((sum, topic) => sum + topic.messages, 0);
  const items = [[`${duration.toFixed(0)} s`, "Recording duration", "Generated · seed " + (overview.truth?.seed ?? "unknown")], [total.toLocaleString(), "Recorded messages", `${overview.topics.length} asynchronous topics`], [bytes(overview.recording_bytes), "Recording size", "Measured · zstd-compressed"], [bytes(overview.index_bytes), "Temporal index", `${(overview.index_bytes / Math.max(1, overview.recording_bytes) * 100).toFixed(2)}% of recording · measured`]];
  return <div className="metric-grid">{items.map(([value, label, detail], at) => <div className="metric" key={label}><span className="metric-label">{label}<span className="metric-index">0{at + 1}</span></span><strong>{value}</strong><small>{detail}</small></div>)}</div>;
}

function querySpec(overview: Overview, settings: WindowSettings): QuerySpec {
  return { start_ns: Math.round(settings.start * 1e9), period_ns: Math.round(1e9 / settings.hz), count: Math.max(1, Math.round(settings.span * settings.hz)), topics: overview.topics.map((topic) => ({ topic: topic.name, method: topic.name === "/imu" ? "linear" : "nearest", tolerance_ns: Math.round((topic.name === "/imu" ? 20 : topic.name === "/lidar" ? 60 : 40) * settings.tolerance * 1e6), offset_ns: settings.corrected ? -(overview.truth?.topics[topic.name]?.skew_ns ?? 0) : 0 })) };
}

function Inspector({ data, view, setView, notify }: { data: Dataset; view: View; setView: (view: View) => void; notify: (text: string) => void }) {
  const overview = data.overview;
  const duration = overview.truth ? overview.truth.duration_ns / 1e9 : Math.max(1, ...overview.chunks.map((chunk) => chunk.end_ns / 1e9));
  const [settings, setSettings] = useState<WindowSettings>(() => {
    const params = new URLSearchParams(location.search);
    const tolerance = Number(params.get("tolerance") ?? 1);
    return { ...initialWindow(params, duration), corrected: params.get("corrected") !== "0", tolerance: Number.isFinite(tolerance) && tolerance >= 0 && tolerance <= 3 ? tolerance : 1 };
  });
  const spec = useMemo(() => querySpec(overview, settings), [overview, settings]);
  const result = useMemo(() => estimate(overview, spec), [overview, spec]);
  useEffect(() => {
    const url = new URL(location.href);
    Object.entries(settings).forEach(([key, value]) => url.searchParams.set(key, typeof value === "boolean" ? (value ? "1" : "0") : String(value)));
    history.replaceState(null, "", url);
  }, [settings]);
  const update = (next: Partial<WindowSettings>) => setSettings((previous) => { const merged = { ...previous, ...next }; return { ...merged, start: Math.min(merged.start, Math.max(0, duration - merged.span)) }; });
  const exportQuery = () => { download("query.json", exportSpec(overview, spec)); notify("Query spec downloaded. Run it with sensorlake query."); };
  const dropout = () => { const from = overview.truth?.topics["/camera"]?.dropouts_ns[0]?.[0]; if (from !== undefined) update({ start: Math.min(Math.max(0, Math.floor((from / 1e9 - 0.2) * 10) / 10), duration - settings.span) }); else notify("This recording has no generated camera dropout metadata."); };
  if (!overview.topics.length) return <section className="panel state-panel"><Icon name="wave" size={36} /><h2>No topics in this recording</h2><p>Generate a seeded recording with <code>node demo.mjs --data-only</code>, then reload.</p><button className="secondary" onClick={() => location.reload()}>Reload data</button></section>;
  if (view === "benchmarks") return <Benchmarks bench={data.bench} />;
  return <div className="section-stack"><Metrics overview={overview} duration={duration} /><div className="inspector-grid"><div className="section-stack"><Timeline overview={overview} start={settings.start} span={settings.span} duration={duration} corrected={settings.corrected} /><QueryResults result={result} /></div><QueryControls settings={settings} duration={duration} update={update} exportQuery={exportQuery} dropout={dropout} /></div>{view === "overview" ? <BenchmarkSummary bench={data.bench} expand={() => setView("benchmarks")} /> : <section className="panel"><div className="panel-heading"><div><h2>Your query, ready for Rust</h2><p>Absolute nanosecond timestamps · offsets are applied before alignment</p></div><button className="text-button" onClick={exportQuery}>Download spec <Icon name="download" size={14} /></button></div><pre className="query-code">{exportSpec(overview, spec)}</pre><div className="code-footer"><code>sensorlake query artifacts/demo/seed7.mcap --spec query.json --out result.arrow --report report.json</code></div></section>}<div className="architecture-strip"><span>01 <strong>Index</strong> Temporal sidecar</span><Icon name="arrow" size={14} /><span>02 <strong>Align</strong> Tolerance-bounded</span><Icon name="arrow" size={14} /><span>03 <strong>Decode</strong> Selected chunks</span><Icon name="arrow" size={14} /><span>04 <strong>Export</strong> Arrow + I/O report</span></div></div>;
}

export default function App() {
  const params = new URLSearchParams(location.search);
  const initialView = params.get("view");
  const [view, setView] = useState<View>(initialView === "query" || initialView === "benchmarks" ? initialView : "overview");
  const [theme, setTheme] = useState(params.get("theme") === "light" ? "light" : "dark");
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [retry, setRetry] = useState(0);
  const [message, setMessage] = useState("");
  useEffect(() => { const controller = new AbortController(); setState({ kind: "loading" }); loadData(controller.signal).then((data) => setState({ kind: "ready", data })).catch((error: unknown) => { if (!controller.signal.aborted) setState({ kind: "error", message: error instanceof Error ? error.message : "Unable to load demo data." }); }); return () => controller.abort(); }, [retry]);
  useEffect(() => { document.documentElement.dataset.theme = theme; const url = new URL(location.href); url.searchParams.set("view", view); url.searchParams.set("theme", theme); history.replaceState(null, "", url); }, [view, theme]);
  const share = async () => { try { await navigator.clipboard.writeText(location.href); setMessage("Link copied. Query settings are included."); } catch { setMessage("Copy this page's URL from the address bar to share the current settings."); } };
  return <div className="app-shell"><a className="skip-link" href="#main">Skip to content</a><Sidebar view={view} change={setView} /><div className="main-shell"><header className="topbar"><div className="breadcrumb">Workspace <span>/</span> <strong>{view === "benchmarks" ? "Benchmarks" : view === "query" ? "Query lab" : "Overview"}</strong></div><div className="topbar-actions"><span className="dataset-status"><span className="status-dot" />Generated dataset</span><button className="icon-button" onClick={() => setTheme(theme === "dark" ? "light" : "dark")} aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}><Icon name="sun" /></button></div></header><main id="main"><div className="page-heading"><div><div className="eyebrow">MULTIMODAL / TEMPORAL / SELECTIVE</div><h1>{titles[view][0]}</h1><p>{titles[view][1]}</p></div><button className="secondary share-button" onClick={share}><Icon name="link" size={16} /> Share view</button></div><div className="notification" role="status">{message && <><span>{message}</span><button onClick={() => setMessage("")} aria-label="Dismiss notification">×</button></>}</div>{state.kind === "loading" && <LoadingState />}{state.kind === "error" && <section className="panel state-panel" role="alert"><h2>Demo data could not be loaded</h2><p>{state.message}</p><button className="primary" onClick={() => setRetry((value) => value + 1)}>Try again</button></section>}{state.kind === "ready" && <Inspector data={state.data} view={view} setView={setView} notify={setMessage} />}<footer className="page-footer"><span><Icon name="wave" size={16} /> SensorLake <span className="muted">/ v0.1 inspector</span></span><span>Generated data. Explicit gaps. Reproducible queries.</span></footer></main></div></div>;
}
