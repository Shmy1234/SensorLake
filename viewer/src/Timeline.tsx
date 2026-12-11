import type { Overview, TopicOverview, TopicTruth } from "./types";

export interface DropoutBand {
  fromNs: number;
  toNs: number;
  leftPercent: number;
  widthPercent: number;
  label: string;
}

export function dropoutBands(truth: TopicTruth | undefined, duration: number): DropoutBand[] {
  if (!truth || duration <= 0) return [];
  return truth.dropouts_ns
    .map(([fromNs, toNs]) => {
      const startSec = Math.max(0, fromNs / 1e9);
      const endSec = Math.min(duration, Math.max(startSec, toNs / 1e9));
      const leftPercent = Math.min(100, Math.max(0, (startSec / duration) * 100));
      const widthPercent = Math.min(100 - leftPercent, Math.max(0, ((endSec - startSec) / duration) * 100));
      return {
        fromNs,
        toNs,
        leftPercent,
        widthPercent,
        label: `Generated dropout: ${(fromNs / 1e9).toFixed(2)}–${(toNs / 1e9).toFixed(2)} s`,
      };
    })
    .filter((band) => band.widthPercent > 0);
}

function density(topic: TopicOverview, duration: number) {
  const bins = Array<number>(240).fill(0);
  if (duration > 0) {
    for (const time of topic.log_ns) {
      const at = Math.floor(time / 1e9 / duration * bins.length);
      if (at >= 0 && at < bins.length) bins[at] = (bins[at] ?? 0) + 1;
    }
  }
  const max = Math.max(1, ...bins);
  return bins.map((count, at) => count > 0 && <span key={at} className="sample" style={{ left: `${at / bins.length * 100}%`, height: `${25 + count / max * 55}%` }} />);
}

interface Props { overview: Overview; start: number; span: number; duration: number; corrected: boolean }

function TopicTrack({ topic, context }: { topic: TopicOverview; context: Props }) {
  const { overview, duration, start, span } = context;
  const truth = overview.truth?.topics[topic.name];
  const bands = dropoutBands(truth, duration);
  const safeDuration = Math.max(duration, 0.001);
  return <div className="topic-row">
    <div className="topic-name"><strong>{topic.name}</strong><small>{topic.encoding} <span aria-hidden="true">·</span> {truth ? `${Math.round(1e9 / truth.period_ns)} Hz nominal` : `${topic.messages} samples`}</small></div>
    <div className="track" role="img" aria-label={`${topic.name}: ${topic.messages} recorded messages. ${bands.length} generated dropout intervals.`}>
      <div className="sample-track">{density(topic, duration)}</div>
      {bands.map((band) => <span key={band.fromNs} className="dropout" title={band.label} style={{ left: `${band.leftPercent}%`, width: `${band.widthPercent}%` }} />)}
      <span className="selection" style={{ left: `${Math.min(100, Math.max(0, start / safeDuration * 100))}%`, width: `${Math.min(100, Math.max(0, span / safeDuration * 100))}%` }} />
    </div>
    <div className="topic-count mono">{topic.messages.toLocaleString()}<small>messages</small></div>
  </div>;
}

export function Timeline(props: Props) {
  return <section className="panel timeline-panel" aria-labelledby="timeline-title">
    <div className="panel-heading"><div><h2 id="timeline-title">Recording timeline</h2><p>Measured timestamps · generated sensor streams</p></div><span className="tag">MCAP / ZSTD</span></div>
    <div className="timeline-scroll"><div className="timeline-inner">
      <div className="timeline-ruler"><span>TOPIC / ENCODING</span><div>{Array.from({ length: 7 }, (_, at) => <span key={at}>{(props.duration * at / 6).toFixed(0)} s</span>)}</div><span>MESSAGES</span></div>
      {props.overview.topics.map((topic) => <TopicTrack key={topic.name} topic={topic} context={props} />)}
    </div></div>
    <div className="timeline-footer"><span><i className="legend-sample" aria-hidden="true" /> Recorded messages</span><span><i className="legend-gap" aria-hidden="true" /> Generated dropout</span><span><i className="legend-window" aria-hidden="true" /> Query window</span></div>
    <div className="timeline-note"><span className="status-dot" aria-hidden="true" /> Gaps stay visible. Missing samples are never filled.</div>
  </section>;
}
