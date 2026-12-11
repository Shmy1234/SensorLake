import { useState } from "react";
import { bytes } from "./data";
import type { Estimate } from "./estimate";
import { Icon } from "./icons";
import type { WindowSettings } from "./state";

export type { WindowSettings };

interface ControlsProps {
  settings: WindowSettings;
  duration: number;
  update: (next: Partial<WindowSettings>) => void;
  exportQuery: () => void;
  dropout: () => void;
}

function StartControl({ start, max, change }: { start: number; max: number; change: (value: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft !== null && draft.trim() !== "" && Number.isFinite(Number(draft))) change(Number(draft));
    setDraft(null);
  };
  return (
    <div className="start-control">
      <label htmlFor="start-slider">Start time</label>
      <label className="start-entry">
        <span className="sr-only">Start time in seconds</span>
        <input type="number" value={draft ?? String(start)} min={0} max={max} step="any"
          onChange={(event) => setDraft(event.target.value)} onBlur={commit} onKeyDown={(event) => {
            if (event.key === "Enter") commit();
            if (event.key === "Escape") setDraft(null);
          }} />
        <span aria-hidden="true">s</span>
      </label>
      <input id="start-slider" type="range" min={0} max={max} step={0.1} value={start}
        aria-valuetext={`${start.toFixed(1)} s`} onChange={(event) => change(Number(event.target.value))} />
    </div>
  );
}

export function QueryControls({ settings, duration, update, exportQuery, dropout }: ControlsProps) {
  const spans = [0.5, 2, 5, 10].filter((span) => span <= duration);
  if (!spans.includes(settings.span)) spans.push(settings.span);
  return (
    <section className="panel query-controls" aria-labelledby="query-title">
      <div className="panel-heading">
        <div><h2 id="query-title">Query window</h2><p>Preview alignment before decoding</p></div>
        <Icon name="query" />
      </div>
      <div className="controls-body">
        <StartControl start={settings.start} max={Math.max(0, duration - settings.span)} change={(start) => update({ start })} />
        <div className="control-pair">
          <label>Window length
            <select value={settings.span} onChange={(event) => update({ span: Number(event.target.value) })}>
              {spans.map((span) => <option key={span} value={span}>{span.toFixed(1)} s</option>)}
            </select>
          </label>
          <label>Output rate
            <select value={settings.hz} onChange={(event) => update({ hz: Number(event.target.value) })}>
              {[5, 10, 20, 50, 100].map((hz) => <option key={hz} value={hz}>{hz} Hz</option>)}
            </select>
          </label>
        </div>
        <div className="tolerance-control">
          <div><label htmlFor="tolerance-slider">Tolerance multiplier</label><span className="mono">{settings.tolerance.toFixed(1)} ×</span></div>
          <input id="tolerance-slider" type="range" min={0} max={3} step={0.1} value={settings.tolerance}
            aria-valuetext={`${settings.tolerance.toFixed(1)} ×`}
            onChange={(event) => update({ tolerance: Number(event.target.value) })} />
        </div>
        <label className="switch-label">
          <input type="checkbox" checked={settings.corrected} onChange={(event) => update({ corrected: event.target.checked })} />
          <span>Correct known clock offsets<small>Uses the generator's ground truth</small></span>
        </label>
        <div className="query-actions">
          <button type="button" className="primary" onClick={exportQuery}><Icon name="download" size={16} />Export query spec</button>
          <button type="button" className="text-button" onClick={dropout}>Jump to a generated dropout <Icon name="arrow" size={14} /></button>
        </div>
      </div>
    </section>
  );
}

function Coverage({ topic, present, total }: { topic: string; present: number; total: number }) {
  const percent = total ? present / total * 100 : 0;
  return (
    <div className="coverage">
      <div className="coverage-bar" role="progressbar" aria-label={`${topic} coverage`}
        aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(percent)}><span style={{ width: `${percent}%` }} /></div>
      <span>{percent.toFixed(0)}%</span>
    </div>
  );
}

export function QueryResults({ result }: { result: Estimate }) {
  const saved = result.bytesTotal ? (1 - result.bytesDecompressed / result.bytesTotal) * 100 : 0;
  return (
    <section className="panel result-panel" aria-labelledby="result-title">
      <div className="panel-heading">
        <div><h2 id="result-title">Alignment preview <span className="tag accent-tag">ESTIMATED</span></h2>
          <p>Timestamp-only browser plan · {result.rows.length} output rows</p></div>
        <span className="mono muted">{result.chunksTouched} / {result.chunksTotal} chunks</span>
      </div>
      <div className="table-scroll result-table">
        <table>
          <caption className="sr-only">Estimated alignment coverage per topic</caption>
          <thead><tr><th scope="col">Topic</th><th scope="col">Method</th><th scope="col">Coverage</th><th scope="col">Present</th><th scope="col">Missing</th><th scope="col">Reused</th></tr></thead>
          <tbody>
            {result.topics.map(({ name, plan }) => (
              <tr key={name} data-topic={name}>
                <th scope="row" className="topic-result mono"><strong><i aria-hidden="true" />{name}</strong><small>{name === "/imu" ? "linear" : "nearest"}</small></th>
                <td className="method">{name === "/imu" ? "linear" : "nearest"}</td>
                <td><Coverage topic={name} present={plan.present} total={result.rows.length} /></td>
                <td>{plan.present}</td>
                <td className={plan.missing.length ? "warning" : "muted"}>{plan.missing.length}</td>
                <td>{plan.reused}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="result-footer">
        <span><strong>{saved.toFixed(1)}%</strong> estimated decompression avoided</span>
        <span className="mono">{bytes(result.bytesDecompressed)} / {bytes(result.bytesTotal)}</span>
      </div>
      <p className="fine-print">Estimated from selected timestamps and chunk bounds. The Rust CLI verifies checksums, decodes payloads, and reports measured I/O.</p>
    </section>
  );
}
