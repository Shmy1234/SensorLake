import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { bytes, download, exportSpec, loadData } from "./data";
import { estimate } from "./estimate";
import { Timeline } from "./Timeline";
import { QueryControls, QueryResults, type WindowSettings } from "./QueryPanel";
import { BenchmarkSummary, Benchmarks } from "./Benchmarks";
import { Replay } from "./Replay";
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
  overview: ["Recording overview", "Inspect asynchronous sensor tracks and see what the index selects for a query."],
  query: ["Plan an aligned window", "Adjust the window, inspect missing and reused samples, then export a spec for the Rust CLI."],
  replay: ["Chunk reads across a dropout", "Recorded Rust CLI queries step a short window through the generated camera gap."],
  benchmarks: ["The cost of a window", "Selective decoding, measured against a full-recording scan."],
};

export function WorkspaceTabs({ view, change }: { view: View; change: (view: View) => void }) {
  const tabRefs = useRef<Partial<Record<View, HTMLButtonElement | null>>>({});
  const handleKeyDown = (item: View, event: KeyboardEvent<HTMLButtonElement>) => {
    const next = nextTabView(item, event.key);
    if (!next) return;
    event.preventDefault();
    change(next);
    tabRefs.current[next]?.focus();
  };
  return (
    <nav aria-label="Workspace" className="workspace-nav">
      <div className="nav-list" role="tablist" aria-label="Workspace views">
        {VIEWS.map((item) => (
          <button key={item} ref={(node) => { tabRefs.current[item] = node; }} id={tabId(item)}
            type="button" role="tab" aria-selected={view === item} aria-controls={panelId(item)}
            tabIndex={view === item ? 0 : -1} className="nav-item" onClick={() => change(item)}
            onKeyDown={(event) => handleKeyDown(item, event)}>
            <Icon name={item === "benchmarks" ? "bench" : item} size={16} />
            {VIEW_LABELS[item]}
          </button>
        ))}
      </div>
    </nav>
  );
}

export function LoadingState() {
  return (
    <div role="status" aria-live="polite" className="loading-state">
      <span>Loading generated recording and measured results…</span>
      <div className="skeleton stats-skeleton" />
      <div className="skeleton timeline-skeleton" />
    </div>
  );
}

export function ErrorState({ message, retry }: { message: string; retry: () => void }) {
  return (
    <section className="panel state-panel error-state">
      <div role="alert"><h2>Demo data could not be loaded</h2><p>{message}</p></div>
      <button type="button" className="primary" onClick={retry}>Try again</button>
    </section>
  );
}

export function EmptyRecordingState({ reload }: { reload: () => void }) {
  return (
    <section className="panel state-panel" aria-live="polite">
      <Icon name="wave" size={32} />
      <h2>No topics in this recording</h2>
      <p>Generate a seeded recording with <code>node demo.mjs --data-only</code>, then reload.</p>
      <button type="button" className="secondary" onClick={reload}>Reload data</button>
    </section>
  );
}

function Metrics({ overview, duration }: { overview: Overview; duration: number }) {
  const total = overview.topics.reduce((sum, topic) => sum + topic.messages, 0);
  const items = [
    [`${duration.toFixed(0)} s`, "Recording duration", overview.truth ? `Generated · seed ${overview.truth.seed}` : "Seed unavailable"],
    [total.toLocaleString(), "Recorded messages", `${overview.topics.length} asynchronous topics`],
    [bytes(overview.recording_bytes), "Recording size", "Measured · zstd-compressed"],
    [bytes(overview.index_bytes), "Temporal index", `${(overview.index_bytes / Math.max(1, overview.recording_bytes) * 100).toFixed(2)}% of recording · measured`],
  ];
  return (
    <dl className="metric-grid">
      {items.map(([value, label, detail]) => (
        <div className="metric" key={label}>
          <dt>{label}</dt>
          <dd><strong>{value}</strong><small>{detail}</small></dd>
        </div>
      ))}
    </dl>
  );
}

function Inspector({ data, view, openBenchmarks, notify }: { data: Dataset; view: View; openBenchmarks: () => void; notify: (text: string) => void }) {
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
  const exportQuery = () => {
    download("query.json", exportSpec(overview, spec));
    notify("Query spec downloaded. Run it with sensorlake query.");
  };
  const dropout = () => {
    const start = firstDropoutStart(overview, settings.span, duration);
    if (start !== null) update({ start });
    else notify("This recording has no generated camera dropout metadata.");
  };
  if (!overview.topics.length) return <EmptyRecordingState reload={() => location.reload()} />;
  if (view === "benchmarks") return <Benchmarks bench={data.bench} />;
  if (view === "replay") return <Replay overview={overview} />;
  return (
    <div className="section-stack">
      <Metrics overview={overview} duration={duration} />
      <div className="inspector-grid">
        <Timeline overview={overview} start={settings.start} span={settings.span} duration={duration}
          corrected={settings.corrected} touched={result.touchedChunks} />
        <QueryControls settings={settings} duration={duration} update={update} exportQuery={exportQuery} dropout={dropout} />
        <QueryResults result={result} />
      </div>
      {view === "overview" ? <BenchmarkSummary bench={data.bench} expand={openBenchmarks} /> : (
        <section className="panel" aria-labelledby="query-export-title">
          <div className="panel-heading">
            <div><h2 id="query-export-title">CLI query spec</h2><p>Absolute nanosecond timestamps and per-topic alignment settings</p></div>
            <button type="button" className="text-button" onClick={exportQuery}>Download spec <Icon name="download" size={14} /></button>
          </div>
          <pre className="query-code">{exportSpec(overview, spec)}</pre>
          <div className="code-footer"><code>sensorlake query artifacts/demo/seed7.mcap --spec query.json --out result.arrow --report report.json</code></div>
        </section>
      )}
    </div>
  );
}

export default function App() {
  const params = new URLSearchParams(typeof location !== "undefined" ? location.search : "");
  const [view, setView] = useState<View>(() => parseView(params));
  const [theme, setTheme] = useState<Theme>(() => parseTheme(params,
    typeof matchMedia !== "undefined" && matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark"));
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [retry, setRetry] = useState(0);
  const [message, setMessage] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const focusHeading = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    setState({ kind: "loading" });
    loadData(controller.signal).then((data) => setState({ kind: "ready", data })).catch((error: unknown) => {
      if (!controller.signal.aborted) setState({
        kind: "error",
        message: error instanceof Error ? error.message : "Unable to load demo data.",
      });
    });
    return () => controller.abort();
  }, [retry]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    const search = applySearchParams(location.search, { view, theme });
    history.replaceState(null, "", `${location.pathname}${search}${location.hash}`);
  }, [view, theme]);

  useEffect(() => {
    if (focusHeading.current) {
      heading.current?.focus();
      focusHeading.current = false;
    }
  }, [view]);

  const share = async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      setMessage("Link copied. Query settings are included.");
    } catch {
      setMessage("Copy this page's URL from the address bar to share the current settings.");
    }
  };
  const openBenchmarks = () => {
    focusHeading.current = true;
    setView("benchmarks");
  };
  const retryData = () => {
    heading.current?.focus();
    setRetry((value) => value + 1);
  };

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">Skip to content</a>
      <header className="topbar">
        <div className="topbar-inner frame">
          <a className="brand" href="?"><span className="brand-mark"><Icon name="wave" size={24} /></span>SensorLake</a>
          <WorkspaceTabs view={view} change={setView} />
          <div className="topbar-actions">
            <button type="button" className="secondary share-button" onClick={share} aria-label="Share view">
              <Icon name="link" size={16} /><span>Share view</span>
            </button>
            <button type="button" className="icon-button" onClick={() => setTheme(toggleTheme)}
              aria-label={`Switch to ${toggleTheme(theme)} mode`} aria-pressed={theme === "light"}>
              <Icon name={theme === "dark" ? "sun" : "moon"} />
            </button>
          </div>
        </div>
      </header>
      <main id="main" className="frame" tabIndex={-1}>
        <div className="page-heading">
          <div>
            <h1 ref={heading} tabIndex={-1}>{titles[view][0]}</h1>
            <p>{titles[view][1]}</p>
          </div>
          <span className="dataset-status"><span className="status-dot" aria-hidden="true" />Generated dataset</span>
        </div>
        <div className="notification" role="status" aria-live="polite" aria-atomic="true">
          {message && <><span>{message}</span><button type="button" onClick={() => setMessage("")} aria-label="Dismiss notification">×</button></>}
        </div>
        {VIEWS.filter((item) => item !== view).map((item) => (
          <div hidden key={item} role="tabpanel" id={panelId(item)} aria-labelledby={tabId(item)} />
        ))}
        <div className="view-panel" role="tabpanel" id={panelId(view)} aria-labelledby={tabId(view)} tabIndex={0}>
          {state.kind === "loading" && <LoadingState />}
          {state.kind === "error" && <ErrorState message={state.message} retry={retryData} />}
          {state.kind === "ready" && <Inspector data={state.data} view={view} openBenchmarks={openBenchmarks} notify={setMessage} />}
        </div>
        <footer className="page-footer"><span>SensorLake inspector</span><span>MCAP → temporal index → Arrow + I/O report</span></footer>
      </main>
    </div>
  );
}
