import { useEffect, useState } from "react";
import type { Bench, BenchCase } from "./types";
import { bytes } from "./data";
import { Icon } from "./icons";
import {
  applySearchParams,
  formatCaseLabel,
  formatDecompressedShare,
  formatLatencySpread,
  formatSpeedup,
  parseBenchCase,
} from "./state";

function LatencyComparison({ entry }: { entry: BenchCase }) {
  const max = Math.max(entry.indexed.latency_ms.median, entry.naive.latency_ms.median, 0.001);
  return <div className="latency-comparison">{(["indexed", "naive"] as const).map((engine) => <div className="latency-row" key={engine}><span>{engine === "indexed" ? "Indexed query" : "Full decode"}</span><div className="latency-track"><div className={engine} style={{ width: `${entry[engine].latency_ms.median / max * 100}%` }} /></div><strong>{entry[engine].latency_ms.median.toFixed(2)} <small>ms</small></strong></div>)}</div>;
}

export function BenchmarkSummary({ bench, expand }: { bench: Bench; expand: () => void }) {
  const entry = bench.cases.find((item) => item.window_s === 2) ?? bench.cases[0];
  if (!entry) return null;
  return <section className="panel benchmark-summary" aria-labelledby="benchmark-summary-title"><div className="panel-heading"><div><h2 id="benchmark-summary-title">Less work. Same window.</h2><p>Measured on generated data · {entry.window_s.toFixed(1)} s query at {entry.start_s.toFixed(3)} s</p></div><span className={entry.identical ? "tag success-tag" : "tag warning"}><Icon name="check" size={12} />{entry.identical ? "IDENTICAL OUTPUT" : "OUTPUT MISMATCH"}</span></div><div className="benchmark-summary-body"><LatencyComparison entry={entry} /><div className="speedup"><strong>{entry.speedup_median.toFixed(1)}<span>×</span></strong><small>median speedup</small></div></div><div className="benchmark-summary-footer"><span>{bench.environment.repeats_per_case} repeats · {bench.environment.build} · warm cache</span><button type="button" className="text-button" onClick={expand}>Explore measurements <Icon name="arrow" size={14} /></button></div></section>;
}

function Sweep({ bench }: { bench: Bench }) {
  const points = bench.alignment.imu_offset_sweep;
  const max = Math.max(0.0001, ...points.map((point) => point.mean_abs));
  const coordinates = points.map((point) => `${52 + (point.delta_ms + 50) / 100 * 620},${172 - point.mean_abs / max * 136}`).join(" ");
  return <section className="panel" aria-labelledby="bench-sweep-title"><div className="panel-heading"><div><h2 id="bench-sweep-title">Clock correction matters</h2><p>Measured IMU ax error against generated ground truth</p></div><span className="tag">OFFSET SWEEP</span></div><div className="sweep-chart"><svg viewBox="0 0 720 225" role="img" aria-label="Mean absolute IMU ax error versus offset correction residual from minus 50 to plus 50 milliseconds."><text x="52" y="18" className="axis-label">Mean absolute error (m/s²)</text>{[0, 0.5, 1].map((fraction) => <g key={fraction}><line x1="52" y1={172 - fraction * 136} x2="672" y2={172 - fraction * 136} className="grid-line" /><text x="44" y={176 - fraction * 136} textAnchor="end">{(fraction * max).toFixed(2)}</text></g>)}<polyline points={coordinates} fill="none" className="sweep-line" />{[-50, -25, 0, 25, 50].map((x) => <text key={x} x={52 + (x + 50) / 100 * 620} y="194" textAnchor="middle">{x}</text>)}<text x="362" y="218" textAnchor="middle" className="axis-label">Residual offset after known skew correction (ms)</text></svg></div></section>;
}

export function Benchmarks({ bench }: { bench: Bench }) {
  const [selected, setSelected] = useState(() =>
    parseBenchCase(
      new URLSearchParams(typeof location !== "undefined" ? location.search : ""),
      bench.cases.length,
    ),
  );
  useEffect(() => {
    const search = applySearchParams(location.search, { case: selected });
    history.replaceState(null, "", `${location.pathname}${search}${location.hash}`);
  }, [selected]);
  const entry = bench.cases[selected] ?? bench.cases[0];
  if (!entry) return null;
  return <div className="section-stack"><div className="notice"><Icon name="bench" /><p><strong>Measured on generated data.</strong> Seed {bench.seed}, {bench.duration_s} s. {bench.environment.os}/{bench.environment.arch}, {bench.environment.logical_cpus} logical CPUs. {bench.environment.repeats_per_case} timed repeats per case; one untimed run warms each engine. This demonstration covers one seed; it is not the full research evaluation.</p></div><section className="panel" aria-labelledby="bench-compare-title"><div className="panel-heading"><div><h2 id="bench-compare-title">Indexed query vs full decode</h2><p>Same alignment logic · checksum-verified MCAP · Arrow tables compared</p></div><span className="tag">{bench.environment.build.toUpperCase()}</span></div><div className="bench-detail"><label>Measured case<select value={selected} onChange={(event) => setSelected(Number(event.target.value))}>{bench.cases.map((item, at) => <option key={at} value={at}>{formatCaseLabel(item)}</option>)}</select></label><LatencyComparison entry={entry} /><div className="detail-stats"><div><small>Indexed median [IQR]</small><strong>{entry.indexed.latency_ms.median.toFixed(3)} ms</strong><span>{formatLatencySpread(entry.indexed.latency_ms.p25, entry.indexed.latency_ms.p75)}</span></div><div><small>Decompressed / full scan</small><strong>{formatDecompressedShare(entry.indexed.io.bytes_decompressed, entry.naive.io.bytes_decompressed)}</strong><span>{bytes(entry.indexed.io.bytes_decompressed)} / {bytes(entry.naive.io.bytes_decompressed)}</span></div><div><small>Table and topic report</small><strong className={entry.identical ? "success" : "warning"}>{entry.identical ? "Identical" : "Mismatch"}</strong><span>{entry.rows} aligned rows</span></div></div></div></section><Sweep bench={bench} /><section className="panel" aria-labelledby="bench-all-title"><div className="panel-heading"><div><h2 id="bench-all-title">All measured windows</h2><p>Latency is median query time; excludes Arrow file serialization</p></div><a href={`${import.meta.env.BASE_URL}data/bench.json`} download className="text-button">Raw JSON <Icon name="download" size={14} /></a></div><div className="table-scroll"><table><caption className="sr-only">Measured query latency across window durations and start offsets</caption><thead><tr><th scope="col">Window (s)</th><th scope="col">Start (s)</th><th scope="col">Indexed (ms)</th><th scope="col">Full (ms)</th><th scope="col">Speedup</th><th scope="col">Output</th></tr></thead><tbody>{bench.cases.map((item, at) => <tr key={at}><td>{item.window_s.toFixed(1)}</td><td>{item.start_s.toFixed(3)}</td><td>{item.indexed.latency_ms.median.toFixed(3)}</td><td>{item.naive.latency_ms.median.toFixed(3)}</td><td>{formatSpeedup(item.speedup_median)}</td><td className={item.identical ? "success" : "warning"}>{item.identical ? "Identical" : "Mismatch"}</td></tr>)}</tbody></table></div></section><p className="fine-print">The full-decode baseline shares alignment code with the indexed engine. Independent correctness is covered by the Python acceptance suite. Full-recording queries may gain nothing; mixed-topic chunks must be decompressed whole. Timing depends on machine and cache state.</p></div>;
}
