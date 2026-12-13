import Link from "next/link";
import { formatBytes, loadRecordings } from "@/server/runs/data";

export default function RecordingsPage() {
  const recordings = loadRecordings();

  return (
    <div className="space-y-6">
      <div className="border-b border-[var(--divider)] pb-4">
        <h1 className="font-display text-3xl font-semibold text-[var(--text)]">Recordings</h1>
        <p className="mt-1 text-sm text-[var(--secondary)]">
          Pre-computed simulated MCAP recordings generated and indexed by the Rust sensorlake CLI.
          Each recording carries JPEG camera, JSON IMU, and binary XYZI lidar topics with zstd chunks.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {recordings.map((rec) => {
          const ratio = ((rec.sidecar_bytes / rec.recording_bytes) * 100).toFixed(2);
          return (
            <article
              key={rec.id}
              className="flex flex-col justify-between rounded-xl border border-[var(--divider)] bg-[var(--surface)] p-5"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs text-[var(--accent)]">seed {rec.seed}</span>
                  <span className="font-mono text-xs text-[var(--secondary)]">
                    {rec.duration_s} s · {rec.inspect.chunks.length} chunks
                  </span>
                </div>
                <h2 className="mt-2 font-display text-xl font-semibold text-[var(--text)]">
                  <Link href={`/app/recordings/${rec.id}`} className="hover:text-[var(--accent)]">
                    {rec.label}
                  </Link>
                </h2>

                <dl className="mt-4 grid grid-cols-2 gap-3 text-xs">
                  <div className="rounded-lg bg-[var(--surface-2)] p-2.5">
                    <dt className="text-[var(--secondary)]">MCAP size</dt>
                    <dd className="mt-0.5 font-mono text-sm text-[var(--text)]">
                      {formatBytes(rec.recording_bytes)}
                    </dd>
                  </div>
                  <div className="rounded-lg bg-[var(--surface-2)] p-2.5">
                    <dt className="text-[var(--secondary)]">Temporal sidecar</dt>
                    <dd className="mt-0.5 font-mono text-sm text-[var(--text)]">
                      {formatBytes(rec.sidecar_bytes)} ({ratio}%)
                    </dd>
                  </div>
                  <div className="rounded-lg bg-[var(--surface-2)] p-2.5">
                    <dt className="text-[var(--secondary)]">IMU clock skew</dt>
                    <dd className="mt-0.5 font-mono text-sm text-[var(--text)]">
                      {rec.skews_ms["/imu"]} ms
                    </dd>
                  </div>
                  <div className="rounded-lg bg-[var(--surface-2)] p-2.5">
                    <dt className="text-[var(--secondary)]">Lidar clock skew</dt>
                    <dd className="mt-0.5 font-mono text-sm text-[var(--text)]">
                      {rec.skews_ms["/lidar"]} ms
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="mt-5 flex flex-wrap gap-2 border-t border-[var(--divider)] pt-4">
                <Link
                  href={`/app/recordings/${rec.id}`}
                  className="inline-flex min-h-[38px] items-center rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
                >
                  Inspect chunks
                </Link>
                <Link
                  href={`/app/chunk-replay/${rec.id}`}
                  className="inline-flex min-h-[38px] items-center rounded-lg border border-[var(--divider)] px-3 text-xs font-medium text-[var(--text)] hover:bg-[var(--surface-2)]"
                >
                  Chunk replay
                </Link>
                <Link
                  href={`/app/query-lab/query-${rec.seed}-short-20hz-corrected`}
                  className="inline-flex min-h-[38px] items-center rounded-lg border border-[var(--divider)] px-3 text-xs font-medium text-[var(--text)] hover:bg-[var(--surface-2)]"
                >
                  Query lab
                </Link>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
