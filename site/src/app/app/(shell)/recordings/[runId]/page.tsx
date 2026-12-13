import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { getSessionContext } from "@/server/auth";
import { ensureDbReady, schema } from "@/server/db";
import { findRecording, formatBytes } from "@/server/runs/data";

export default async function RecordingDetailPage({
  params,
}: {
  params: Promise<{ runId: string }>;
}) {
  const { runId } = await params;
  const rec = findRecording(runId);
  if (!rec) {
    const session = await getSessionContext();
    if (!session) {
      notFound();
    }
    const db = await ensureDbReady();
    const [saved] = await db
      .select()
      .from(schema.items)
      .where(
        and(eq(schema.items.workspaceId, session.workspaceId), eq(schema.items.runId, runId)),
      )
      .limit(1);
    if (!saved) {
      notFound();
    }
    const meta = saved.metadata as {
      seed?: number;
      duration_s?: number;
      recording_path?: string;
      query_report?: {
        decoded_chunks?: number[];
        io?: {
          bytes_decompressed?: number;
          index_bytes_read?: number;
          messages_decoded?: number;
        };
      };
    };
    return (
      <div className="space-y-6">
        <div className="border-b border-[var(--divider)] pb-4">
          <p className="font-mono text-xs text-[var(--accent)]">
            Desktop pushed run · source: {saved.source}
          </p>
          <h1 className="mt-1 font-display text-3xl font-semibold text-[var(--text)]">
            {saved.name}
          </h1>
          <p className="mt-1 text-sm text-[var(--secondary)]">{saved.subtitle}</p>
        </div>

        <section className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-[var(--divider)] bg-[var(--surface)] p-4">
            <p className="text-xs text-[var(--secondary)]">Seed &amp; duration</p>
            <p className="mt-1 font-mono text-lg font-semibold text-[var(--text)]">
              seed {meta.seed ?? "custom"} · {meta.duration_s ?? "?"} s
            </p>
          </div>
          <div className="rounded-xl border border-[var(--divider)] bg-[var(--surface)] p-4">
            <p className="text-xs text-[var(--secondary)]">Decoded chunks</p>
            <p className="mt-1 font-mono text-lg font-semibold text-[var(--accent)]">
              {meta.query_report?.decoded_chunks?.length ?? 0}
            </p>
          </div>
          <div className="rounded-xl border border-[var(--divider)] bg-[var(--surface)] p-4">
            <p className="text-xs text-[var(--secondary)]">Decompressed bytes</p>
            <p className="mt-1 font-mono text-lg font-semibold text-[var(--text)]">
              {formatBytes(meta.query_report?.io?.bytes_decompressed ?? 0)}
            </p>
          </div>
        </section>

        <section className="rounded-xl border border-[var(--divider)] bg-[var(--surface)] p-5">
          <h2 className="font-display text-lg font-semibold text-[var(--text)]">
            Uploaded run report
          </h2>
          <pre
            tabIndex={0}
            className="mt-3 overflow-x-auto rounded-lg border border-[var(--divider)] bg-[var(--surface-2)] p-3 font-mono text-xs text-[var(--text)]"
          >
            {JSON.stringify(saved.metadata, null, 2)}
          </pre>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--divider)] pb-4">
        <div>
          <p className="font-mono text-xs text-[var(--accent)]">
            Simulated MCAP · seed {rec.seed}
          </p>
          <h1 className="mt-1 font-display text-3xl font-semibold text-[var(--text)]">
            {rec.label}
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href={`/app/chunk-replay/${rec.id}`}
            className="inline-flex min-h-[42px] items-center rounded-lg bg-[var(--accent)] px-4 text-sm font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
          >
            Open in Chunk replay
          </Link>
          <Link
            href={`/app/query-lab/query-${rec.seed}-short-20hz-corrected`}
            className="inline-flex min-h-[42px] items-center rounded-lg border border-[var(--divider)] bg-[var(--surface)] px-4 text-sm font-medium text-[var(--text)] hover:bg-[var(--surface-2)]"
          >
            Open in Query lab
          </Link>
        </div>
      </div>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-[var(--divider)] bg-[var(--surface)] p-4">
          <p className="text-xs text-[var(--secondary)]">Recording size</p>
          <p className="mt-1 font-mono text-xl font-semibold text-[var(--text)]">
            {formatBytes(rec.recording_bytes)}
          </p>
        </div>
        <div className="rounded-xl border border-[var(--divider)] bg-[var(--surface)] p-4">
          <p className="text-xs text-[var(--secondary)]">Sidecar index</p>
          <p className="mt-1 font-mono text-xl font-semibold text-[var(--accent)]">
            {formatBytes(rec.sidecar_bytes)}
          </p>
        </div>
        <div className="rounded-xl border border-[var(--divider)] bg-[var(--surface)] p-4">
          <p className="text-xs text-[var(--secondary)]">Total zstd chunks</p>
          <p className="mt-1 font-mono text-xl font-semibold text-[var(--text)]">
            {rec.inspect.chunks.length}
          </p>
        </div>
        <div className="rounded-xl border border-[var(--divider)] bg-[var(--surface)] p-4">
          <p className="text-xs text-[var(--secondary)]">Supplied IMU offset</p>
          <p className="mt-1 font-mono text-xl font-semibold text-[var(--text)]">
            {rec.offsets_ns["/imu"]} ns
          </p>
        </div>
      </section>

      <section className="rounded-xl border border-[var(--divider)] bg-[var(--surface)] p-5">
        <h2 className="font-display text-lg font-semibold text-[var(--text)]">
          Sidecar chunk index ({rec.inspect.chunks.length} chunks)
        </h2>
        <p className="mt-1 text-xs text-[var(--secondary)]">
          Measured by `sensorlake inspect`. Mixed-topic zstd chunks are selected by time span and
          verified with chunk CRCs.
        </p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left font-mono text-xs">
            <thead className="border-b border-[var(--divider)] text-[var(--secondary)]">
              <tr>
                <th className="py-2 pr-4">Chunk</th>
                <th className="py-2 pr-4">Offset</th>
                <th className="py-2 pr-4">Compressed</th>
                <th className="py-2 pr-4">Uncompressed</th>
                <th className="py-2">Time span (ms)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--divider)]">
              {rec.inspect.chunks.slice(0, 20).map((chunk, idx) => {
                const startMs = Math.round((chunk.start_ns - rec.origin_ns) / 1_000_000);
                const endMs = Math.round((chunk.end_ns - rec.origin_ns) / 1_000_000);
                return (
                  <tr key={chunk.offset}>
                    <td className="py-2 pr-4 text-[var(--accent)]">#{idx}</td>
                    <td className="py-2 pr-4">{chunk.offset}</td>
                    <td className="py-2 pr-4">{formatBytes(chunk.length)}</td>
                    <td className="py-2 pr-4">{formatBytes(chunk.uncompressed_size)}</td>
                    <td className="py-2">
                      {startMs} to {endMs} ms
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
