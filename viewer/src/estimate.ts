import { neededSamples, planTopic, rowTimes, type QuerySpec, type TopicPlan } from "./planner";
import type { ChunkInfo, Overview } from "./types";

export interface TopicOutcome {
  name: string;
  plan: TopicPlan;
}

export interface Estimate {
  rows: number[];
  topics: TopicOutcome[];
  touchedChunks: readonly number[];
  chunksTouched: number;
  chunksTotal: number;
  bytesDecompressed: number;
  bytesTotal: number;
}

function chunkOf(chunks: ChunkInfo[], logNs: number): number {
  return chunks.findIndex((chunk) => logNs >= chunk.start_ns && logNs <= chunk.end_ns);
}

export function estimate(overview: Overview, spec: QuerySpec): Estimate {
  const rows = rowTimes(spec);
  const touched = new Set<number>();
  const topics: TopicOutcome[] = [];
  for (const request of spec.topics) {
    const topic = overview.topics.find((entry) => entry.name === request.topic);
    if (!topic) continue;
    const plan = planTopic(request, topic.log_ns, rows);
    for (const sample of neededSamples(plan)) {
      const at = chunkOf(overview.chunks, topic.log_ns[sample] ?? 0);
      if (at >= 0) touched.add(at);
    }
    topics.push({ name: request.topic, plan });
  }
  const bytesTotal = overview.chunks.reduce((sum, chunk) => sum + chunk.uncompressed_size, 0);
  const bytesDecompressed = [...touched].reduce(
    (sum, at) => sum + (overview.chunks[at]?.uncompressed_size ?? 0),
    0,
  );
  return {
    rows,
    topics,
    touchedChunks: [...touched],
    chunksTouched: touched.size,
    chunksTotal: overview.chunks.length,
    bytesDecompressed,
    bytesTotal,
  };
}
