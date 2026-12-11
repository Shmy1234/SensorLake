import { bytes } from "./data";
import type { Estimate } from "./estimate";
import { Icon } from "./icons";

export interface WindowSettings { start: number; span: number; hz: number; corrected: boolean; tolerance: number }
interface ControlsProps { settings: WindowSettings; duration: number; update: (next: Partial<WindowSettings>) => void; exportQuery: () => void; dropout: () => void }

function Slider({ label, value, min, max, step, unit, change }: { label: string; value: number; min: number; max: number; step: number; unit: string; change: (next: number) => void }) {
  return <label className="slider-label"><span>{label}<output>{value.toFixed(1)} {unit}</output></span><input type="range" min={min} max={max} step={step} value={value} onChange={(event) => change(Number(event.target.value))} /></label>;
}

export function QueryControls({ settings, duration, update, exportQuery, dropout }: ControlsProps) {
  return <section className="panel query-controls" aria-labelledby="query-title">
    <div className="panel-heading"><div><h2 id="query-title">Query window</h2><p>Preview alignment before decoding</p></div><Icon name="query" /></div>
    <div className="controls-body">
      <Slider label="Start time" value={settings.start} min={0} max={Math.max(0, duration - settings.span)} step={0.1} unit="s" change={(start) => update({ start })} />
      <div className="control-pair"><label>Window<select value={settings.span} onChange={(event) => update({ span: Number(event.target.value) })}>{[0.5, 2, 5, 10].filter((span) => span <= duration).map((span) => <option key={span} value={span}>{span.toFixed(1)} s</option>)}</select></label><label>Output rate<select value={settings.hz} onChange={(event) => update({ hz: Number(event.target.value) })}>{[5, 10, 20, 50, 100].map((hz) => <option key={hz} value={hz}>{hz} Hz</option>)}</select></label></div>
      <Slider label="Tolerance multiplier" value={settings.tolerance} min={0} max={3} step={0.1} unit="×" change={(tolerance) => update({ tolerance })} />
      <label className="switch-label"><input type="checkbox" checked={settings.corrected} onChange={(event) => update({ corrected: event.target.checked })} /><span>Correct known clock offsets<small>Uses the generator's ground truth</small></span></label>
      <button className="primary" onClick={exportQuery}><Icon name="download" size={16} /> Export query spec <span>.json</span></button>
      <button className="text-button" onClick={dropout}>Jump to a generated dropout <Icon name="arrow" size={14} /></button>
    </div>
  </section>;
}

function Coverage({ present, total }: { present: number; total: number }) {
  const percent = total ? present / total * 100 : 0;
  return <div className="coverage"><div className="coverage-bar"><span style={{ width: `${percent}%` }} /></div><span>{percent.toFixed(0)}%</span></div>;
}

export function QueryResults({ result }: { result: Estimate }) {
  const saved = result.bytesTotal ? (1 - result.bytesDecompressed / result.bytesTotal) * 100 : 0;
  return <section className="panel result-panel" aria-labelledby="result-title">
    <div className="panel-heading"><div><h2 id="result-title">Alignment preview <span className="tag accent-tag">ESTIMATED</span></h2><p>Timestamp-only browser plan · {result.rows.length} output rows</p></div><span className="mono muted">{result.chunksTouched} / {result.chunksTotal} chunks</span></div>
    <div className="table-scroll"><table><thead><tr><th>Topic</th><th>Method</th><th>Coverage</th><th>Present</th><th>Missing</th><th>Reused</th></tr></thead><tbody>{result.topics.map(({ name, plan }) => <tr key={name}><th className="mono">{name}</th><td><span className="method">{name === "/imu" ? "linear" : "nearest"}</span></td><td><Coverage present={plan.present} total={result.rows.length} /></td><td>{plan.present}</td><td className={plan.missing.length ? "warning" : "muted"}>{plan.missing.length}</td><td>{plan.reused}</td></tr>)}</tbody></table></div>
    <div className="result-footer"><span><strong>{saved.toFixed(1)}%</strong> estimated decompression avoided</span><span className="mono">{bytes(result.bytesDecompressed)} / {bytes(result.bytesTotal)}</span></div>
    <p className="fine-print">Estimated from selected timestamps and chunk bounds. The Rust CLI verifies checksums, decodes payloads, and reports measured I/O.</p>
  </section>;
}
