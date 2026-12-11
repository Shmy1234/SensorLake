import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { bytes, download, exportSpec, loadData } from "./data";
import { estimate } from "./estimate";
import { Timeline } from "./Timeline";
import { QueryControls, QueryResults, type WindowSettings } from "./QueryPanel";
import { BenchmarkSummary, Benchmarks } from "./Benchmarks";
import { Icon } from "./icons";
import { nextTabView, panelId, tabId } from "./navigation";
import {
  applySearchParams,
  buildQuerySpec,
  clampWindowUpdate,
  firstDropoutStart,
  parseSettings,
  parseTheme,
  parseView,
  toggleTheme,
  VIEW_LABELS,
  VIEWS,
  type Theme,
  type View,
} from "./state";
import type { Bench, Overview } from "./types";

type Dataset = { overview: Overview; bench: Bench };
type LoadState = { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready"; data: Dataset };
const titles: Record<View, [string, string]> = {
  overview: ["Recording overview", "From asynchronous streams to aligned training windows."],
  query: ["Plan an aligned window", "Set a window, inspect gaps, and export a spec for the Rust engine."],
  benchmarks: ["The cost of a window", "Selective decoding, measured against a full-recording scan."],
};

export function Sidebar({ view, change }: { view: View; change: (view: View) => void }) {
  const tabRefs = useRef<Partial<Record<View, HTMLButtonElement | null>>>({});
  const handleKeyDown = (item: View, event: KeyboardEvent<HTMLButtonElement>) => {
    const next = nextTabView(item, event.key);
    if (!next) return;
    event.preventDefault();
    change(next);
    tabRefs.current[next]?.focus();
  };
  return <aside className="sidebar"><a className="brand" href="?"><span className="brand-mark"><Icon name="wave" size={24} /></span><span>SensorLake<small>ROBOTICS DATA ENGINE</small></span></a><div className="workspace-label">WORKSPACE <span>v0.1</span></div><nav aria-label="Workspace"><div className="nav-list" role="tablist" aria-label="Workspace views">{VIEWS.map((item, at) => <button key={item} ref={(node) => { tabRefs.current[item] = node; }} id={tabId(item)} type="button" role="tab" aria-selected={view === item} aria-controls={panelId(item)} tabIndex={view === item ? 0 : -1} className={view === item ? "nav-item active" : "nav-item"} onClick={() => change(item)} onKeyDown={(event) => handleKeyDown(item, event)}><Icon name={item === "benchmarks" ? "bench" : item} /><span>{VIEW_LABELS[item]}</span><span className="nav-index" aria-hidden="true">0{at + 1}</span></button>)}</div></nav><div className="sidebar-bottom"><div className="engine-status"><span className="status-dot" aria-hidden="true" /><span>Local-first. CPU-only.</span></div><p>Index once.<br />Decode what matters.</p><span className="mono muted">MCAP → INDEX → ARROW</span></div></aside>;
}

export function LoadingState() {
  return <div role="status" aria-live="polite" className="loading-state"><span>Loading generated recording and measured results…</span><div className="skeleton stats-skeleton" /><div className="skeleton timeline-skeleton" /><div className="skeleton timeline-skeleton" /></div>;
}

export function ErrorState({ message, retry }: { message: string; retry: () => void }) {
  return <section className="panel state-panel" role="alert"><h2>Demo data could not be loaded</h2><p>{message}</p><button type="button" className="primary" onClick={retry}>Try again</button></section>;
}

export function EmptyRecordingState({ reload }: { reload: () => void }) {
  return <section className="panel state-panel" aria-live="polite"><Icon name="wave" size={36} /><h2>No topics in this recording</h2><p>Generate a seeded recording with <code>node demo.mjs --data-only</code>, then reload.</p><button type="button" className="secondary" onClick={reload}>Reload data</button></section>;
}

function Metrics({ overview, duration }: { overview: Overview; duration: number }) {
  const total = overview.topics.reduce((sum, topic) => sum + topic.messages, 0);
  const items = [[`${duration.toFixed(0)} s`, "Recording duration", "Generated · seed " + (overview.truth?.seed ?? "unknown")], [total.toLocaleString(), "Recorded messages", `${overview.topics.length} asynchronous topics`], [bytes(overview.recording_bytes), "Recording size", "Measured · zstd-compressed"], [bytes(overview.index_bytes), "Temporal index", `${(overview.index_bytes / Math.max(1, overview.recording_bytes) * 100).toFixed(2)}% of recording · measured`]];
  return <div className="metric-grid">{items.map(([value, label, detail], at) => <div className="metric" key={label}><span className="metric-label">{label}<span className="metric-index">0{at + 1}</span></span><strong>{value}</strong><small>{detail}</small></div>)}</div>;
}

function Inspector({ data, view, setView, notify }: { data: Dataset; view: View; setView: (view: View) => void; notify: (text: string) => void }) {
  const overview = data.overview;
  const duration = overview.truth ? overview.truth.duration_ns / 1e9 : Math.max(1, ...overview.chunks.map((chunk) => chunk.end_ns / 1e9));
  const [settings, setSettings] = useState<WindowSettings>(() =>
    parseSettings(new URLSearchParams(typeof location !== "undefined" ? location.search : ""), duration),
  );
  const spec = useMemo(() => buildQuerySpec(overview, settings), [overview, settings]);
  const result = useMemo(() => estimate(overview, spec), [overview, spec]);
  useEffect(() => {
    const search = applySearchParams(location.search, {
      start: settings.start,
      span: settings.span,
      hz: settings.hz,
      corrected: settings.corrected,
      tolerance: settings.tolerance,
    });
    history.replaceState(null, "", `${location.pathname}${search}${location.hash}`);
  }, [settings]);
  const update = (next: Partial<WindowSettings>) => setSettings((previous) => clampWindowUpdate(previous, next, duration));
  const exportQuery = () => { download("query.json", exportSpec(overview, spec)); notify("Query spec downloaded. Run it with sensorlake query."); };
  const dropout = () => {
    const start = firstDropoutStart(overview, settings.span, duration);
    if (start !== null) update({ start });
    else notify("This recording has no generated camera dropout metadata.");
  };
  if (!overview.topics.length) return <EmptyRecordingState reload={() => location.reload()} />;
  if (view === "benchmarks") return <Benchmarks bench={data.bench} />;
  return <div className="section-stack"><Metrics overview={overview} duration={duration} /><div className="inspector-grid"><div className="section-stack"><Timeline overview={overview} start={settings.start} span={settings.span} duration={duration} corrected={settings.corrected} /><QueryResults result={result} /></div><QueryControls settings={settings} duration={duration} update={update} exportQuery={exportQuery} dropout={dropout} /></div>{view === "overview" ? <BenchmarkSummary bench={data.bench} expand={() => setView("benchmarks")} /> : <section className="panel"><div className="panel-heading"><div><h2>Your query, ready for Rust</h2><p>Absolute nanosecond timestamps · offsets are applied before alignment</p></div><button type="button" className="text-button" onClick={exportQuery}>Download spec <Icon name="download" size={14} /></button></div><pre className="query-code">{exportSpec(overview, spec)}</pre><div className="code-footer"><code>sensorlake query artifacts/demo/seed7.mcap --spec query.json --out result.arrow --report report.json</code></div></section>}<div className="architecture-strip"><span>01 <strong>Index</strong> Temporal sidecar</span><Icon name="arrow" size={14} /><span>02 <strong>Align</strong> Tolerance-bounded</span><Icon name="arrow" size={14} /><span>03 <strong>Decode</strong> Selected chunks</span><Icon name="arrow" size={14} /><span>04 <strong>Export</strong> Arrow + I/O report</span></div></div>;
}

export default function App() {
  const params = new URLSearchParams(typeof location !== "undefined" ? location.search : "");
  const [view, setView] = useState<View>(() => parseView(params));
  const [theme, setTheme] = useState<Theme>(() => parseTheme(params));
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [retry, setRetry] = useState(0);
  const [message, setMessage] = useState("");
  useEffect(() => { const controller = new AbortController(); setState({ kind: "loading" }); loadData(controller.signal).then((data) => setState({ kind: "ready", data })).catch((error: unknown) => { if (!controller.signal.aborted) setState({ kind: "error", message: error instanceof Error ? error.message : "Unable to load demo data." }); }); return () => controller.abort(); }, [retry]);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    const search = applySearchParams(location.search, { view, theme });
    history.replaceState(null, "", `${location.pathname}${search}${location.hash}`);
  }, [view, theme]);
  const share = async () => { try { await navigator.clipboard.writeText(location.href); setMessage("Link copied. Query settings are included."); } catch { setMessage("Copy this page's URL from the address bar to share the current settings."); } };
  return <div className="app-shell"><a className="skip-link" href="#main">Skip to content</a><Sidebar view={view} change={setView} /><div className="main-shell"><header className="topbar"><div className="breadcrumb" aria-label="Current section">Workspace <span aria-hidden="true">/</span> <strong>{VIEW_LABELS[view]}</strong></div><div className="topbar-actions"><span className="dataset-status"><span className="status-dot" aria-hidden="true" />Generated dataset</span><button type="button" className="icon-button" onClick={() => setTheme(toggleTheme)} aria-label={`Switch to ${toggleTheme(theme)} mode`} aria-pressed={theme === "light"} title={`Switch to ${toggleTheme(theme)} mode`}><Icon name={theme === "dark" ? "sun" : "moon"} /></button></div></header><main id="main"><div className="page-heading"><div><div className="eyebrow">MULTIMODAL / TEMPORAL / SELECTIVE</div><h1>{titles[view][0]}</h1><p>{titles[view][1]}</p></div><button type="button" className="secondary share-button" onClick={share} aria-label="Share view"><Icon name="link" size={16} /><span>Share view</span></button></div><div className="notification" role="status" aria-live="polite" aria-atomic="true">{message && <><span>{message}</span><button type="button" onClick={() => setMessage("")} aria-label="Dismiss notification">×</button></>}</div><div className="view-panel" role="tabpanel" id={panelId(view)} aria-labelledby={tabId(view)}>{state.kind === "loading" && <LoadingState />}{state.kind === "error" && <ErrorState message={state.message} retry={() => setRetry((value) => value + 1)} />}{state.kind === "ready" && <Inspector data={state.data} view={view} setView={setView} notify={setMessage} />}</div><footer className="page-footer"><span><Icon name="wave" size={16} /> SensorLake <span className="muted">/ v0.1 inspector</span></span><span>Generated data. Explicit gaps. Reproducible queries.</span></footer></main></div></div>;
}
