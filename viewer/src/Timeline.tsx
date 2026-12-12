import { useMemo, useState, type ReactNode } from "react";
import type { Overview, TopicOverview, TopicTruth } from "./types";

export interface DropoutBand {
  fromNs: number;
  toNs: number;
  leftPercent: number;
  widthPercent: number;
  label: string;
}

export function dropoutBands(truth: TopicTruth | undefined, duration: number, from = 0): DropoutBand[] {
  if (!truth || duration <= 0) return [];
  return truth.dropouts_ns
    .map(([fromNs, toNs]) => {
      const startSec = Math.max(0, fromNs / 1e9 - from);
      const endSec = Math.min(duration, Math.max(startSec, toNs / 1e9 - from));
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

function density(topic: TopicOverview, duration: number, from: number, offsetSeconds: number) {
  const bins = Array<number>(120).fill(0);
  for (const time of topic.log_ns) {
    const at = Math.floor((time / 1e9 + offsetSeconds - from) / duration * bins.length);
    if (at >= 0 && at < bins.length) bins[at] = (bins[at] ?? 0) + 1;
  }
  const max = Math.max(1, ...bins);
  return bins.map((count, at) => count > 0 && (
    <span key={at} className="sample" style={{
      left: `${at / bins.length * 100}%`,
      width: `${100 / bins.length}%`,
      height: `${22 + count / max * 54}%`,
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
  from?: number;
  recorded?: boolean;
  toolbar?: ReactNode;
}

function scale(duration: number, seconds: number) {
  return Math.min(100, Math.max(0, seconds / (duration || 1) * 100));
}

function WindowBand({ start, span, duration, from = 0, className = "selection" }: Pick<Props, "start" | "span" | "duration" | "from"> & { className?: string }) {
  const left = scale(duration, start - from);
  return <span className={className} style={{ left: `${left}%`, width: `${scale(duration, start + span - from) - left}%` }} />;
}

function TopicTrack({ topic, context, active }: { topic: TopicOverview; context: Props; active: boolean }) {
  const { overview, duration, corrected, from = 0 } = context;
  const truth = overview.truth?.topics[topic.name];
  const bands = dropoutBands(truth, duration, from);
  const correction = corrected && truth ? -truth.skew_ns / 1e6 : 0;
  const samples = useMemo(() => density(topic, duration, from, correction / 1000), [topic, duration, from, correction]);
  const rate = truth ? `${Math.round(1e9 / truth.period_ns)} Hz nominal` : undefined;
  return (
    <div className="topic-row" data-topic={topic.name} data-active={active}>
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
        <WindowBand {...context} className="selection track-window" />
      </div>
      <div className="topic-count mono">
        {topic.messages.toLocaleString()} <small>messages</small>
        {truth && <small>Offset {correction > 0 ? "+" : ""}{correction} ms</small>}
      </div>
    </div>
  );
}

function ChunkTrack({ overview, touched, duration, from = 0, recorded }: Props) {
  const selected = new Set(touched);
  const count = `${touched.length} of ${overview.chunks.length} chunks`;
  return (
    <div className="topic-row chunk-row">
      <div className="topic-name"><strong>MCAP chunks</strong><small>{recorded ? "Recorded reads" : "Estimated selection"}</small></div>
      <div className="track chunk-track" role="img"
        aria-label={recorded ? `${count} decoded.` : `${count} estimated to be decoded.`}>
        {overview.chunks.map((chunk, index) => {
          const startSec = chunk.start_ns / 1e9;
          const endSec = chunk.end_ns / 1e9;
          if (endSec < from || startSec > from + duration) return null;
          const left = scale(duration, startSec - from);
          const right = scale(duration, endSec - from);
          return (
            <span key={chunk.offset} className={selected.has(index) ? "chunk touched" : "chunk"}
              title={`Chunk ${index + 1} · ${(chunk.start_ns / 1e9).toFixed(3)}–${(chunk.end_ns / 1e9).toFixed(3)} s`}
              style={{ left: `${left}%`, width: `${right - left}%` }} />
          );
        })}
      </div>
      <div className="topic-count mono">{touched.length} / {overview.chunks.length} <small>{recorded ? "chunks decoded" : "chunks touched"}</small></div>
    </div>
  );
}

export function Timeline(props: Props) {
  const topics = props.overview.topics;
  const [visibleTopic, setVisibleTopic] = useState(topics[0]?.name ?? "");
  const start = props.start.toFixed(3);
  const end = (props.start + props.span).toFixed(3);
  return (
    <section className="panel timeline-panel" aria-labelledby="timeline-title">
      <div className="panel-heading">
        <div><h2 id="timeline-title">Recording timeline</h2>
          <p>{props.recorded ? "Generated sensor streams around the camera dropout" : "Measured timestamps from generated sensor streams"}</p></div>
        <span className="timecode" aria-label={`Query window from ${start} to ${end} seconds`}>
          {start}–{end} s
        </span>
      </div>
      <label className="topic-picker">Visible topic
        <select value={visibleTopic} onChange={(event) => setVisibleTopic(event.target.value)}>
          {topics.map((topic) => <option key={topic.name} value={topic.name}>{topic.name}</option>)}
        </select>
      </label>
      <div className="timeline-inner">
        <div className="timeline-ruler">
          <span>Topic / encoding</span>
          <div className="ruler-ticks">{Array.from({ length: 7 }, (_, at) => (
            <span key={at}>{((props.from ?? 0) + props.duration * at / 6).toFixed(props.recorded ? 1 : 0)} s</span>
          ))}</div>
          <span>Count / correction</span>
        </div>
        {topics.map((topic) => <TopicTrack key={topic.name} topic={topic} context={props} active={topic.name === visibleTopic} />)}
        <ChunkTrack {...props} />
        <div className="timeline-overlay" aria-hidden="true"><span /><div><WindowBand {...props} /></div></div>
      </div>
      <div className="timeline-footer">
        <span><i className="legend-sample" aria-hidden="true" />Recorded messages</span>
        <span><i className="legend-gap" aria-hidden="true" />Generated dropout</span>
        <span><i className="legend-window" aria-hidden="true" />Query window</span>
        <span><i className="legend-chunk" aria-hidden="true" />{props.recorded ? "Decoded chunk" : "Estimated decode"}</span>
        <span><i className="legend-skipped" aria-hidden="true" />{props.recorded ? "Skipped chunk" : "Outside estimate"}</span>
      </div>
      {props.toolbar}
    </section>
  );
}
