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
  return (
    <div className="latency-comparison">
      {(["indexed", "naive"] as const).map((engine) => (
        <div className="latency-row" key={engine}>
          <span>{engine === "indexed" ? "Indexed query" : "Full decode"}</span>
          <div className="latency-track" aria-hidden="true">
            <div className={engine} style={{ width: `${entry[engine].latency_ms.median / max * 100}%` }} />
          </div>
          <strong>{entry[engine].latency_ms.median.toFixed(3)} <small>ms</small></strong>
        </div>
      ))}
    </div>
  );
}

export function BenchmarkSummary({ bench, expand }: { bench: Bench; expand: () => void }) {
  const entry = bench.cases.find((item) => item.window_s === 2) ?? bench.cases[0];
  if (!entry) return null;
  const nearFull = bench.cases.reduce(
    (widest, item) => (item.window_s > widest.window_s ? item : widest),
    entry,
  );
  const showNearFull = nearFull !== entry && nearFull.window_s > entry.window_s;
  return (
    <section className="panel benchmark-summary" aria-labelledby="benchmark-summary-title">
      <div className="panel-heading">
        <div><h2 id="benchmark-summary-title">Measured query latency</h2>
          <p>Measured on generated data · {entry.window_s.toFixed(1)} s query at {entry.start_s.toFixed(3)} s</p></div>
        <span className={entry.identical ? "tag success-tag" : "tag warning"}>
          {entry.identical && <Icon name="check" size={12} />}
          {entry.identical ? "IDENTICAL OUTPUT" : "OUTPUT MISMATCH"}
        </span>
      </div>
      <div className="benchmark-summary-body">
        <LatencyComparison entry={entry} />
        <div className="speedup"><strong>{formatSpeedup(entry.speedup_median)}</strong><small>median speedup</small></div>
      </div>
      <div className="benchmark-summary-footer">
        <span>
          {bench.environment.repeats_per_case} repeats · {bench.environment.build} · {bench.environment.cache.split(":")[0]} cache
          {showNearFull && ` · ${nearFull.window_s.toFixed(1)} s span: ${nearFull.indexed.latency_ms.median.toFixed(3)} vs ${nearFull.naive.latency_ms.median.toFixed(3)} ms (${formatSpeedup(nearFull.speedup_median)})`}
        </span>
        <button type="button" className="text-button" onClick={expand}>Explore measurements <Icon name="arrow" size={14} /></button>
      </div>
    </section>
  );
}

function Sweep({ bench }: { bench: Bench }) {
  const points = bench.alignment.imu_offset_sweep;
  const max = Math.max(0.0001, ...points.map((point) => point.mean_abs));
  const left = Math.min(0, ...points.map((point) => point.delta_ms));
  const right = Math.max(0, ...points.map((point) => point.delta_ms));
  const plotX = (offset: number) => 56 + (offset - left) / (right - left || 1) * 500;
  const plotY = (error: number) => 132 - error / max * 100;
  const coordinates = points.map((point) => `${plotX(point.delta_ms)},${plotY(point.mean_abs)}`).join(" ");
  const ticks = [...new Set([left, left / 2, 0, right / 2, right])];
  return (
    <section className="panel" aria-labelledby="bench-sweep-title">
      <div className="panel-heading">
        <div><h2 id="bench-sweep-title">Clock correction matters</h2><p>Measured IMU ax error against generated ground truth</p></div>
      </div>
      {points.length ? (
        <>
          <div className="sweep-chart">
            <svg viewBox="0 0 580 190" role="img" aria-label="Mean absolute IMU ax error by residual offset. Exact measurements are in the sweep values table.">
              <text x="56" y="18">Mean absolute error (m/s²)</text>
              {[0, 0.5, 1].map((fraction) => (
                <g key={fraction}>
                  <line x1="56" y1={plotY(fraction * max)} x2="556" y2={plotY(fraction * max)} className="grid-line" />
                  <text x="48" y={plotY(fraction * max) + 4} textAnchor="end">{(fraction * max).toFixed(2)}</text>
                </g>
              ))}
              <polyline points={coordinates} fill="none" className="sweep-line" />
              {ticks.map((tick) => <text key={tick} x={plotX(tick)} y="153" textAnchor="middle">{tick}</text>)}
              <text x="306" y="180" textAnchor="middle">Residual offset (ms)</text>
            </svg>
          </div>
          <details className="sweep-details">
            <summary>View sweep values</summary>
            <table>
              <caption className="sr-only">Measured IMU ax error by residual offset</caption>
              <thead><tr><th scope="col">Offset (ms)</th><th scope="col">MAE (m/s²)</th><th scope="col">P95 absolute (m/s²)</th></tr></thead>
              <tbody>{points.map((point) => (
                <tr key={point.delta_ms}>
                  <th scope="row" className="mono">{point.delta_ms}</th>
                  <td>{point.mean_abs.toFixed(4)}</td>
                  <td>{point.p95_abs.toFixed(4)}</td>
                </tr>
              ))}</tbody>
            </table>
          </details>
        </>
      ) : <p className="sweep-chart muted">No offset sweep was recorded for this benchmark.</p>}
    </section>
  );
}

function CaseComparison({ bench, entry, selected, select }: { bench: Bench; entry: BenchCase; selected: number; select: (value: number) => void }) {
  return (
    <section className="panel" aria-labelledby="bench-compare-title">
      <div className="panel-heading">
        <div><h2 id="bench-compare-title">Indexed query vs full decode</h2><p>Same alignment logic · checksum-verified MCAP · Arrow tables compared</p></div>
        <span className="tag">{bench.environment.build.toUpperCase()}</span>
      </div>
      <div className="bench-detail">
        <label>Measured case
          <select value={selected} onChange={(event) => select(Number(event.target.value))}>
            {bench.cases.map((item, at) => <option key={at} value={at}>{formatCaseLabel(item)}</option>)}
          </select>
        </label>
        <LatencyComparison entry={entry} />
        <div className="detail-stats">
          <div><small>Indexed median [IQR]</small><strong>{entry.indexed.latency_ms.median.toFixed(3)} ms</strong>
            <span>{formatLatencySpread(entry.indexed.latency_ms.p25, entry.indexed.latency_ms.p75)}</span></div>
          <div><small>Decompressed / full scan</small>
            <strong>{formatDecompressedShare(entry.indexed.io.bytes_decompressed, entry.naive.io.bytes_decompressed)}</strong>
            <span>{bytes(entry.indexed.io.bytes_decompressed)} / {bytes(entry.naive.io.bytes_decompressed)}</span></div>
          <div><small>Table and topic report</small>
            <strong className={entry.identical ? "success" : "warning"}>{entry.identical ? "Identical" : "Mismatch"}</strong>
            <span>{entry.rows} aligned rows</span></div>
        </div>
      </div>
    </section>
  );
}

function MeasurementTable({ bench }: { bench: Bench }) {
  return (
    <section className="panel" aria-labelledby="bench-all-title">
      <div className="panel-heading">
        <div><h2 id="bench-all-title">All measured windows</h2><p>Median query latency excludes Arrow file serialization</p></div>
        <a href={`${import.meta.env.BASE_URL}data/bench.json`} download className="text-button">Raw JSON <Icon name="download" size={14} /></a>
      </div>
      <div className="table-scroll measurement-table" role="region" aria-label="Measured query latency table" tabIndex={0}>
        <table>
          <caption className="sr-only">Measured query latency across window durations and start offsets</caption>
          <thead><tr><th scope="col">Window (s)</th><th scope="col">Start (s)</th><th scope="col">Indexed (ms)</th><th scope="col">Full (ms)</th><th scope="col">Speedup</th><th scope="col">Output</th></tr></thead>
          <tbody>{bench.cases.map((item) => (
            <tr key={`${item.window_s}:${item.start_s}`}>
              <td>{item.window_s.toFixed(1)}</td><td>{item.start_s.toFixed(3)}</td>
              <td>{item.indexed.latency_ms.median.toFixed(3)}</td><td>{item.naive.latency_ms.median.toFixed(3)}</td>
              <td>{formatSpeedup(item.speedup_median)}</td><td className={item.identical ? "success" : "warning"}>{item.identical ? "Identical" : "Mismatch"}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </section>
  );
}

export function Benchmarks({ bench }: { bench: Bench }) {
  const [selected, setSelected] = useState(() =>
    parseBenchCase(new URLSearchParams(typeof location !== "undefined" ? location.search : ""), bench.cases.length),
  );
  useEffect(() => {
    const search = applySearchParams(location.search, { case: selected });
    history.replaceState(null, "", `${location.pathname}${search}${location.hash}`);
  }, [selected]);
  const entry = bench.cases[selected] ?? bench.cases[0];
  if (!entry) return null;
  return (
    <div className="section-stack">
      <div className="notice">
        <Icon name="bench" />
        <p><strong>Measured on generated data.</strong> Seed {bench.seed}, {bench.duration_s} s. {bench.environment.os}/{bench.environment.arch}
          {bench.environment.logical_cpus ? `, ${bench.environment.logical_cpus} logical CPUs` : ""}.
          {" "}{bench.environment.repeats_per_case} timed repeats per case. Cache protocol: {bench.environment.cache}.</p>
      </div>
      <CaseComparison bench={bench} entry={entry} selected={selected} select={setSelected} />
      <Sweep bench={bench} />
      <MeasurementTable bench={bench} />
      <p className="fine-print">The full-decode baseline shares alignment code with the indexed engine. Independent correctness is covered by the Python acceptance suite. Full-recording queries may gain nothing; mixed-topic chunks must be decompressed whole. These timings cover one generated seed and depend on machine and cache state.</p>
    </div>
  );
}
