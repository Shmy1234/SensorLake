import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const period = 50_000_000;
const count = 10;

export function writeReplay({ overview, topics, work, output, query }) {
  const { truth, origin_ns, recording_bytes, index_bytes } = overview;
  const [from, to] = truth.topics["/camera"].dropouts_ns[0];
  const starts = [from - 600_000_000, from - 200_000_000, from + 100_000_000,
    to - 200_000_000, to + 150_000_000];
  const specPath = join(work, "replay-query.json");
  const reportPath = join(work, "replay-report.json");
  const arrowPath = join(work, "replay-result.arrow");
  const frames = starts.map((start) => {
    const start_ns = Math.round(start / period) * period;
    const spec = { start_ns, period_ns: period, count, topics };
    const absolute = (BigInt(origin_ns) + BigInt(start_ns)).toString();
    writeFileSync(specPath, JSON.stringify(spec).replace(`"start_ns":${start_ns}`, `"start_ns":${absolute}`));
    query(specPath, arrowPath, reportPath);
    return { spec, report: JSON.parse(readFileSync(reportPath, "utf8")) };
  });
  const replay = { seed: truth.seed, duration_ns: truth.duration_ns, origin_ns, recording_bytes, index_bytes, frames };
  writeFileSync(output, `${JSON.stringify(replay, null, 2)}\n`);
}
