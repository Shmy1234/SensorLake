import { useEffect, useRef, useState } from "react";
import { bytes, loadReplay } from "./data";
import { Timeline } from "./Timeline";
import type { Overview, ReplayFrame } from "./types";

type ReplayState = { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready"; frames: ReplayFrame[] };
const holdMs = 900;

function seconds(ns: number) {
  return ns / 1e9;
}

function windowEnd({ spec }: ReplayFrame) {
  return seconds(spec.start_ns + spec.period_ns * spec.count);
}

function useReplayClock(last: number) {
  const scene = useRef<HTMLDivElement>(null);
  const visible = useRef(false);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [reduced, setReduced] = useState(() =>
    typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches);

  useEffect(() => {
    const preference = matchMedia("(prefers-reduced-motion: reduce)");
    const motionChanged = () => {
      setReduced(preference.matches);
      if (preference.matches) setPlaying(false);
    };
    const visibilityChanged = () => {
      if (document.hidden) setPlaying(false);
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible.current = entry?.isIntersecting ?? false;
      if (!visible.current) setPlaying(false);
    });
    if (scene.current) observer.observe(scene.current);
    preference.addEventListener("change", motionChanged);
    document.addEventListener("visibilitychange", visibilityChanged);
    return () => {
      observer.disconnect();
      preference.removeEventListener("change", motionChanged);
      document.removeEventListener("visibilitychange", visibilityChanged);
    };
  }, []);

  useEffect(() => {
    if (!playing) return;
    const timeout = window.setTimeout(() => {
      if (!document.hidden && visible.current) setIndex(index + 1);
      if (index + 1 >= last || document.hidden || !visible.current) setPlaying(false);
    }, holdMs);
    return () => window.clearTimeout(timeout);
  }, [index, last, playing]);

  const seek = (frame: number) => {
    setPlaying(false);
    setIndex(frame);
  };
  const toggle = () => {
    if (reduced || document.hidden || !visible.current) return;
    if (!playing && index === last) setIndex(0);
    setPlaying(!playing);
  };
  return { scene, index, playing, reduced, seek, toggle };
}

function ReplayReport({ frame, overview }: { frame: ReplayFrame; overview: Overview }) {
  const { spec, report } = frame;
  const decoded = report.decoded_chunks.map((index) => index + 1);
  return (
    <section className="panel" aria-labelledby="replay-report-title">
      <div className="panel-heading">
        <div><h2 id="replay-report-title">Recorded alignment</h2>
          <p>{report.rows} output rows at {1e9 / spec.period_ns} Hz with known clock offsets applied</p>
        </div>
        <span className="mono">{bytes(report.io.bytes_decompressed)} decompressed</span>
      </div>
      <div className="table-scroll replay-table">
        <table>
          <caption className="sr-only">Rust CLI alignment counts for the selected window</caption>
          <thead><tr><th scope="col">Topic</th><th scope="col">Present</th><th scope="col">Missing</th><th scope="col">Reused</th></tr></thead>
          <tbody>{overview.topics.map(({ name }) => {
            const topic = report.topics[name]!;
            return <tr key={name} data-topic={name}>
              <th scope="row" className="topic-result mono"><strong><i aria-hidden="true" />{name}</strong></th>
              <td>{topic.present}</td><td className={topic.missing.length ? "warning" : "muted"}>{topic.missing.length}</td><td>{topic.reused}</td>
            </tr>;
          })}</tbody>
        </table>
      </div>
      <p className="fine-print">
        Decoded chunks: {decoded.length ? decoded.join(", ") : "none"}. Skipped: {overview.chunks.length - decoded.length} across the full recording.
      </p>
    </section>
  );
}

export function ReplayScene({ frames, overview }: { frames: ReplayFrame[]; overview: Overview }) {
  const last = frames.length - 1;
  const { scene, index, playing, reduced, seek, toggle } = useReplayClock(last);
  const frame = frames[index]!;
  const first = frames[0]!;
  const final = frames[last]!;
  const start = seconds(frame.spec.start_ns);
  const span = seconds(frame.spec.period_ns * frame.spec.count);
  const from = Math.max(0, Math.floor(seconds(first.spec.start_ns)));
  const duration = Math.ceil(windowEnd(final)) - from;
  const position = `Window ${index + 1} of ${frames.length}, starting at ${start.toFixed(3)} seconds`;
  const playLabel = playing ? "Pause" : index === last ? "Play again" : "Play";
  const toolbar = (
    <div className="replay-controls">
      <div className="replay-buttons" role="group" aria-label="Replay controls">
        <button type="button" className="primary" onClick={toggle} aria-disabled={reduced}
          aria-describedby={reduced ? "replay-preference" : undefined}>{playLabel}</button>
        <button type="button" className="secondary" onClick={() => { if (index < last) seek(index + 1); }}
          aria-disabled={index === last}>Step forward</button>
        <button type="button" className="secondary" onClick={() => seek(0)}>Reset</button>
      </div>
      <div className="replay-scrub">
        <label htmlFor="replay-window">Recorded window</label>
        <span className="mono" aria-hidden="true">{index + 1} / {frames.length}</span>
        <input id="replay-window" type="range" min={0} max={last} step={1} value={index}
          aria-valuetext={position} onChange={(event) => seek(Number(event.target.value))} />
      </div>
      {reduced && <p id="replay-preference">Reduced motion is on. Use Step forward or the window slider.</p>}
      <p className="sr-only" role="status">{playing ? "Playing recorded windows" : position}</p>
    </div>
  );
  return (
    <div className="section-stack">
      <p className="replay-source">Recorded Rust CLI results on generated data · Seed {overview.truth?.seed} · {seconds(overview.truth?.duration_ns ?? 0)} s recording</p>
      <div ref={scene} className="replay-scene">
        <Timeline overview={overview} start={start} span={span} duration={duration} from={from}
          corrected touched={frame.report.decoded_chunks} recorded toolbar={toolbar} />
      </div>
      <ReplayReport frame={frame} overview={overview} />
    </div>
  );
}

export function Replay({ overview }: { overview: Overview }) {
  const [state, setState] = useState<ReplayState>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  const status = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    loadReplay(overview, controller.signal).then((frames) => {
      if (!controller.signal.aborted) setState({ kind: "ready", frames });
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) setState({
        kind: "error", message: error instanceof Error ? error.message : "Unable to load recorded queries.",
      });
    });
    return () => controller.abort();
  }, [attempt, overview]);
  if (state.kind === "ready") return <ReplayScene frames={state.frames} overview={overview} />;
  return (
    <section className="panel state-panel">
      <div>
        <h2 ref={status} tabIndex={-1}>Recorded query data</h2>
        {state.kind === "loading" ? <p role="status">Loading recorded queries…</p> : <p role="alert">{state.message}</p>}
      </div>
      {state.kind === "error" && <button type="button" className="secondary" onClick={() => {
        status.current?.focus();
        setState({ kind: "loading" });
        setAttempt((value) => value + 1);
      }}>Try again</button>}
    </section>
  );
}
