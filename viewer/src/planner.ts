export type Method = "nearest" | "linear";

export interface TopicRequest {
  topic: string;
  method: Method;
  tolerance_ns: number;
  offset_ns: number;
}

export interface QuerySpec {
  start_ns: number;
  period_ns: number;
  count: number;
  topics: TopicRequest[];
}

export type Pick =
  | { kind: "missing" }
  | { kind: "nearest"; sample: number }
  | { kind: "linear"; before: number; after: number };

export interface TopicPlan {
  picks: Pick[];
  present: number;
  missing: number[];
  reused: number;
}

export function rowTimes(spec: QuerySpec): number[] {
  return Array.from({ length: spec.count }, (_, row) => spec.start_ns + row * spec.period_ns);
}

function partitionPoint(length: number, predicate: (at: number) => boolean): number {
  let low = 0;
  let high = length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (predicate(middle)) low = middle + 1;
    else high = middle;
  }
  return low;
}

function firstWithSameLog(logNs: number[], sample: number): number {
  const target = logNs[sample] ?? 0;
  return partitionPoint(logNs.length, (at) => (logNs[at] ?? 0) < target);
}

function neighbours(logNs: number[], offset: number, row: number) {
  const aligned = (at: number) => (logNs[at] ?? 0) + offset;
  const atOrAfter = partitionPoint(logNs.length, (at) => aligned(at) < row);
  const after = partitionPoint(logNs.length, (at) => aligned(at) <= row);
  return {
    before: after - 1 >= 0 ? after - 1 : null,
    after: atOrAfter < logNs.length ? atOrAfter : null,
  };
}

function pickNearest(request: TopicRequest, logNs: number[], row: number): Pick {
  const near = neighbours(logNs, request.offset_ns, row);
  const distance = (sample: number) => Math.abs((logNs[sample] ?? 0) + request.offset_ns - row);
  let chosen: number;
  if (near.before !== null && near.after !== null) {
    chosen = distance(near.after) < distance(near.before) ? near.after : near.before;
  } else if (near.before !== null) {
    chosen = near.before;
  } else if (near.after !== null) {
    chosen = near.after;
  } else {
    return { kind: "missing" };
  }
  if (distance(chosen) > request.tolerance_ns) return { kind: "missing" };
  return { kind: "nearest", sample: firstWithSameLog(logNs, chosen) };
}

function pickLinear(request: TopicRequest, logNs: number[], row: number): Pick {
  const near = neighbours(logNs, request.offset_ns, row);
  if (near.before === null || near.after === null) return { kind: "missing" };
  const aligned = (sample: number) => (logNs[sample] ?? 0) + request.offset_ns;
  if (aligned(near.after) === row) return { kind: "linear", before: near.after, after: near.after };
  const within =
    row - aligned(near.before) <= request.tolerance_ns &&
    aligned(near.after) - row <= request.tolerance_ns;
  return within ? { kind: "linear", before: near.before, after: near.after } : { kind: "missing" };
}

export function planTopic(request: TopicRequest, logNs: number[], rows: number[]): TopicPlan {
  const picks = rows.map((row) =>
    request.method === "nearest" ? pickNearest(request, logNs, row) : pickLinear(request, logNs, row),
  );
  const served = new Set<number>();
  const missing: number[] = [];
  let present = 0;
  let reused = 0;
  picks.forEach((pick, row) => {
    if (pick.kind === "missing") {
      missing.push(row);
      return;
    }
    present += 1;
    if (pick.kind === "nearest") {
      if (served.has(pick.sample)) reused += 1;
      served.add(pick.sample);
    }
  });
  return { picks, present, missing, reused };
}

export function neededSamples(plan: TopicPlan): number[] {
  const needed = new Set<number>();
  for (const pick of plan.picks) {
    if (pick.kind === "nearest") needed.add(pick.sample);
    if (pick.kind === "linear") {
      needed.add(pick.before);
      needed.add(pick.after);
    }
  }
  return [...needed];
}
