import { useMemo } from "react";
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
  for (const time of topic.log_ns) {
    const at = Math.floor(time / 1e9 / duration * bins.length);
    if (at >= 0 && at < bins.length) bins[at] = (bins[at] ?? 0) + 1;
  }
  const max = Math.max(1, ...bins);
  return bins.map((count, at) => count > 0 && (
    <span key={at} className="sample" style={{
      left: `${at / bins.length * 100}%`,
      height: `${12 + count / max * 68}%`,
    }} />
  ));
}

interface Props {
  overview: Overview;
  start: number;
  span: number;
  duration: number;
  corrected: boolean;
  touched: readonly number[];
}

function scale(duration: number, seconds: number) {
  return Math.min(100, Math.max(0, seconds / (duration || 1) * 100));
}

function WindowBand({ start, span, duration }: Pick<Props, "start" | "span" | "duration">) {
  const left = scale(duration, start);
  return <span className="selection" style={{ left: `${left}%`, width: `${scale(duration, start + span) - left}%` }} />;
}

function TopicTrack({ topic, context }: { topic: TopicOverview; context: Props }) {
  const { overview, duration, corrected } = context;
  const truth = overview.truth?.topics[topic.name];
  const bands = dropoutBands(truth, duration);
  const samples = useMemo(() => density(topic, duration), [topic, duration]);
  const correction = corrected && truth ? -truth.skew_ns / 1e6 : 0;
  const rate = truth ? `${Math.round(1e9 / truth.period_ns)} Hz nominal` : undefined;
  return (
    <div className="topic-row" data-topic={topic.name}>
      <div className="topic-name">
        <strong><i aria-hidden="true" />{topic.name}</strong>
        <small>{topic.encoding}{rate && ` · ${rate}`}</small>
      </div>
      <div className="track" role="img" aria-label={
        `${topic.name}: ${topic.messages} recorded messages. ${bands.length} generated dropout intervals. ${bands.map((band) => band.label).join(". ")}`
      }>
        <div className="sample-track">{samples}</div>
        {bands.map((band) => (
          <span key={band.fromNs} className="dropout" title={band.label}
            style={{ left: `${band.leftPercent}%`, width: `${band.widthPercent}%` }} />
        ))}
        <WindowBand {...context} />
      </div>
      <div className="topic-count mono">
        {topic.messages.toLocaleString()} <small>messages</small>
        {truth && <small>Offset {correction > 0 ? "+" : ""}{correction} ms</small>}
      </div>
    </div>
  );
}

function ChunkTrack({ overview, touched, start, span, duration }: Props) {
  const selected = new Set(touched);
  return (
    <div className="topic-row chunk-row">
      <div className="topic-name"><strong>MCAP chunks</strong><small>Estimated selection</small></div>
      <div className="track chunk-track" role="img"
        aria-label={`${touched.length} of ${overview.chunks.length} chunks estimated to be decoded.`}>
        {overview.chunks.map((chunk, index) => {
          const left = scale(duration, chunk.start_ns / 1e9);
          const right = scale(duration, chunk.end_ns / 1e9);
          return (
            <span key={chunk.offset} className={selected.has(index) ? "chunk touched" : "chunk"}
              title={`Chunk ${index + 1} · ${(chunk.start_ns / 1e9).toFixed(3)}–${(chunk.end_ns / 1e9).toFixed(3)} s`}
              style={{ left: `${left}%`, width: `${right - left}%` }} />
          );
        })}
        <WindowBand start={start} span={span} duration={duration} />
      </div>
      <div className="topic-count mono">{touched.length} / {overview.chunks.length} <small>chunks touched</small></div>
    </div>
  );
}

export function Timeline(props: Props) {
  return (
    <section className="panel timeline-panel" aria-labelledby="timeline-title">
      <div className="panel-heading">
        <div><h2 id="timeline-title">Recording timeline</h2><p>Measured timestamps from generated sensor streams</p></div>
        <span className="timecode" aria-label={`Query window from ${props.start} to ${props.start + props.span} seconds`}>
          {props.start.toFixed(3)}–{(props.start + props.span).toFixed(3)} s
        </span>
      </div>
      <div className="timeline-inner">
        <div className="timeline-ruler">
          <span>Topic / encoding</span>
          <div>{Array.from({ length: 7 }, (_, at) => <span key={at}>{(props.duration * at / 6).toFixed(0)} s</span>)}</div>
          <span>Count / correction</span>
        </div>
        {props.overview.topics.map((topic) => <TopicTrack key={topic.name} topic={topic} context={props} />)}
        <ChunkTrack {...props} />
      </div>
      <div className="timeline-footer">
        <span><i className="legend-sample" aria-hidden="true" />Recorded messages</span>
        <span><i className="legend-gap" aria-hidden="true" />Generated dropout</span>
        <span><i className="legend-window" aria-hidden="true" />Query window</span>
        <span><i className="legend-chunk" aria-hidden="true" />Estimated decode</span>
      </div>
    </section>
  );
}
