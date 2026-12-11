import type { Overview, TopicOverview } from "./types";

function density(topic: TopicOverview, duration: number) {
  const bins = Array<number>(240).fill(0);
  for (const time of topic.log_ns) {
    const at = Math.floor(time / 1e9 / duration * bins.length);
    if (at >= 0 && at < bins.length) bins[at] = (bins[at] ?? 0) + 1;
  }
  const max = Math.max(1, ...bins);
  return bins.map((count, at) => count > 0 && <span key={at} className="sample" style={{ left: `${at / bins.length * 100}%`, height: `${25 + count / max * 55}%` }} />);
}

interface Props { overview: Overview; start: number; span: number; duration: number; corrected: boolean }

function TopicTrack({ topic, context }: { topic: TopicOverview; context: Props }) {
  const { overview, duration, start, span } = context;
  const truth = overview.truth?.topics[topic.name];
  return <div className="topic-row">
    <div className="topic-name"><strong>{topic.name}</strong><small>{topic.encoding} <span>·</span> {truth ? `${Math.round(1e9 / truth.period_ns)} Hz nominal` : `${topic.messages} samples`}</small></div>
    <div className="track" role="img" aria-label={`${topic.name}: ${topic.messages} recorded messages. ${truth?.dropouts_ns.length ?? 0} generated dropout intervals.`}>
      <div className="sample-track">{density(topic, duration)}</div>
      {truth?.dropouts_ns.map(([from, to]) => <span key={from} className="dropout" title={`Generated dropout: ${(from / 1e9).toFixed(2)}–${(to / 1e9).toFixed(2)} s`} style={{ left: `${Math.max(0, from / 1e9 / duration * 100)}%`, width: `${(to - from) / 1e9 / duration * 100}%` }} />)}
      <span className="selection" style={{ left: `${start / duration * 100}%`, width: `${span / duration * 100}%` }} />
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
    <div className="timeline-footer"><span><i className="legend-sample" /> Recorded messages</span><span><i className="legend-gap" /> Generated dropout</span><span><i className="legend-window" /> Query window</span></div>
    <div className="timeline-note"><span className="status-dot" /> Gaps stay visible. Missing samples are never filled.</div>
  </section>;
}
