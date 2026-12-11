import { bytes } from "./data";
import type { Estimate } from "./estimate";
import { Icon } from "./icons";
import type { WindowSettings } from "./state";

export type { WindowSettings };
interface ControlsProps { settings: WindowSettings; duration: number; update: (next: Partial<WindowSettings>) => void; exportQuery: () => void; dropout: () => void }

function Slider({ label, value, min, max, step, unit, change }: { label: string; value: number; min: number; max: number; step: number; unit: string; change: (next: number) => void }) {
  return <label className="slider-label"><span>{label}<output>{value.toFixed(1)} {unit}</output></span><input type="range" min={min} max={max} step={step} value={value} aria-valuetext={`${value.toFixed(1)} ${unit}`} onChange={(event) => change(Number(event.target.value))} /></label>;
}

export function QueryControls({ settings, duration, update, exportQuery, dropout }: ControlsProps) {
  return <section className="panel query-controls" aria-labelledby="query-title">
    <div className="panel-heading"><div><h2 id="query-title">Query window</h2><p>Preview alignment before decoding</p></div><Icon name="query" /></div>
    <div className="controls-body">
      <Slider label="Start time" value={settings.start} min={0} max={Math.max(0, duration - settings.span)} step={0.1} unit="s" change={(start) => update({ start })} />
      <div className="control-pair"><label>Window<select value={settings.span} onChange={(event) => update({ span: Number(event.target.value) })}>{[0.5, 2, 5, 10].filter((span) => span <= duration).map((span) => <option key={span} value={span}>{span.toFixed(1)} s</option>)}</select></label><label>Output rate<select value={settings.hz} onChange={(event) => update({ hz: Number(event.target.value) })}>{[5, 10, 20, 50, 100].map((hz) => <option key={hz} value={hz}>{hz} Hz</option>)}</select></label></div>
      <Slider label="Tolerance multiplier" value={settings.tolerance} min={0} max={3} step={0.1} unit="×" change={(tolerance) => update({ tolerance })} />
      <label className="switch-label"><input type="checkbox" checked={settings.corrected} onChange={(event) => update({ corrected: event.target.checked })} /><span>Correct known clock offsets<small>Uses the generator's ground truth</small></span></label>
      <button type="button" className="primary" onClick={exportQuery}><Icon name="download" size={16} /> Export query spec <span>.json</span></button>
      <button type="button" className="text-button" onClick={dropout}>Jump to a generated dropout <Icon name="arrow" size={14} /></button>
    </div>
  </section>;
}

function Coverage({ topic, present, total }: { topic: string; present: number; total: number }) {
  const percent = total ? present / total * 100 : 0;
  return <div className="coverage"><div className="coverage-bar" role="progressbar" aria-label={`${topic} coverage`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(percent)}><span style={{ width: `${percent}%` }} /></div><span>{percent.toFixed(0)}%</span></div>;
}

export function QueryResults({ result }: { result: Estimate }) {
  const saved = result.bytesTotal ? (1 - result.bytesDecompressed / result.bytesTotal) * 100 : 0;
  return <section className="panel result-panel" aria-labelledby="result-title">
    <div className="panel-heading"><div><h2 id="result-title">Alignment preview <span className="tag accent-tag">ESTIMATED</span></h2><p>Timestamp-only browser plan · {result.rows.length} output rows</p></div><span className="mono muted">{result.chunksTouched} / {result.chunksTotal} chunks</span></div>
    <div className="table-scroll"><table><caption className="sr-only">Estimated alignment coverage per topic</caption><thead><tr><th scope="col">Topic</th><th scope="col">Method</th><th scope="col">Coverage</th><th scope="col">Present</th><th scope="col">Missing</th><th scope="col">Reused</th></tr></thead><tbody>{result.topics.map(({ name, plan }) => <tr key={name}><th scope="row" className="mono">{name}</th><td><span className="method">{name === "/imu" ? "linear" : "nearest"}</span></td><td><Coverage topic={name} present={plan.present} total={result.rows.length} /></td><td>{plan.present}</td><td className={plan.missing.length ? "warning" : "muted"}>{plan.missing.length}</td><td>{plan.reused}</td></tr>)}</tbody></table></div>
    <div className="result-footer"><span><strong>{saved.toFixed(1)}%</strong> estimated decompression avoided</span><span className="mono">{bytes(result.bytesDecompressed)} / {bytes(result.bytesTotal)}</span></div>
    <p className="fine-print">Estimated from selected timestamps and chunk bounds. The Rust CLI verifies checksums, decodes payloads, and reports measured I/O.</p>
  </section>;
}
