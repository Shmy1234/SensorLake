"use client";

import { useState } from "react";
import Link from "next/link";
import type { RecordingRun } from "@/server/runs/data";

function formatBytesClient(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`;
  }
  if (bytes >= 1024) {
    return `${(bytes / 1024).toFixed(1)} KiB`;
  }
  return `${bytes} B`;
}

export function QueryLabInteractive({
  recordings,
  initialRecordingId,
  initialPreset,
}: {
  recordings: RecordingRun[];
  initialRecordingId?: string;
  initialPreset?: string;
}) {
  const [recordingId, setRecordingId] = useState(
    initialRecordingId ?? recordings[0]?.id ?? "rec-seed-7-60s",
  );
  const recording = recordings.find((r) => r.id === recordingId) ?? recordings[0];

  const [presetSlug, setPresetSlug] = useState(
    initialPreset ?? recording.query_runs[0]?.preset ?? "short-20hz-corrected",
  );
  const activeRun =
    recording.query_runs.find((q) => q.preset === presetSlug) ?? recording.query_runs[0];

  return (
    <div className="space-y-6">
      <div className="border-b border-[var(--divider)] pb-4">
        <h1 className="font-display text-3xl font-semibold text-[var(--text)]">Query lab</h1>
        <p className="mt-1 text-sm text-[var(--secondary)]">
          Inspect pre-computed Rust CLI query results across offset-corrected and raw-clock
          settings. For arbitrary custom windows, run the query spec locally with{" "}
          <Link href="/app/download" className="text-[var(--accent)] underline">
            SensorLake Desktop or CLI
          </Link>
          .
        </p>
      </div>

      <div className="grid gap-4 rounded-xl border border-[var(--divider)] bg-[var(--surface)] p-4 md:grid-cols-2">
        <div>
          <label htmlFor="ql-recording" className="block text-xs font-medium text-[var(--secondary)]">
            Recording (simulated MCAP)
          </label>
          <select
            id="ql-recording"
            value={recording.id}
            onChange={(e) => setRecordingId(e.target.value)}
            className="mt-1.5 min-h-[42px] w-full rounded-lg border border-[var(--divider)] bg-[var(--bg)] px-3 text-sm text-[var(--text)]"
          >
            {recordings.map((rec) => (
              <option key={rec.id} value={rec.id}>
                {rec.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="ql-preset" className="block text-xs font-medium text-[var(--secondary)]">
            Seeded query preset
          </label>
          <select
            id="ql-preset"
            value={activeRun.preset}
            onChange={(e) => setPresetSlug(e.target.value)}
            className="mt-1.5 min-h-[42px] w-full rounded-lg border border-[var(--divider)] bg-[var(--bg)] px-3 text-sm text-[var(--text)]"
          >
            {recording.query_runs.map((qr) => (
              <option key={qr.preset} value={qr.preset}>
                {qr.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-[var(--divider)] bg-[var(--surface)] p-4">
          <p className="text-xs text-[var(--secondary)]">Chunks decoded</p>
          <p className="mt-1 font-mono text-xl font-semibold text-[var(--accent)]">
            {activeRun.report.decoded_chunks.length} / {recording.inspect.chunks.length}
          </p>
          <p className="mt-1 font-mono text-xs text-[var(--secondary)]">
            [{activeRun.report.decoded_chunks.join(", ")}]
          </p>
        </div>
        <div className="rounded-xl border border-[var(--divider)] bg-[var(--surface)] p-4">
          <p className="text-xs text-[var(--secondary)]">Decompressed bytes</p>
          <p className="mt-1 font-mono text-xl font-semibold text-[var(--text)]">
            {formatBytesClient(activeRun.report.io.bytes_decompressed)}
          </p>
          <p className="mt-1 font-mono text-xs text-[var(--secondary)]">
            Read {formatBytesClient(activeRun.report.io.recording_bytes_read)}
          </p>
        </div>
        <div className="rounded-xl border border-[var(--divider)] bg-[var(--surface)] p-4">
          <p className="text-xs text-[var(--secondary)]">Messages decoded</p>
          <p className="mt-1 font-mono text-xl font-semibold text-[var(--text)]">
            {activeRun.report.io.messages_decoded}
          </p>
          <p className="mt-1 font-mono text-xs text-[var(--secondary)]">
            Sidecar {formatBytesClient(activeRun.report.io.index_bytes_read)}
          </p>
        </div>
        <div className="rounded-xl border border-[var(--divider)] bg-[var(--surface)] p-4">
          <p className="text-xs text-[var(--secondary)]">Clock offset mode</p>
          <p className="mt-1 font-mono text-xl font-semibold text-[var(--text)]">
            {activeRun.offset_corrected ? "Corrected" : "Raw clocks"}
          </p>
          <p className="mt-1 font-mono text-xs text-[var(--secondary)]">
            Tolerance {activeRun.tolerance_ms} ms
          </p>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-12">
        <section className="rounded-xl border border-[var(--divider)] bg-[var(--surface)] p-5 lg:col-span-7">
          <h2 className="font-display text-lg font-semibold text-[var(--text)]">
            Aligned rows &amp; residuals (ms)
          </h2>
          <p className="mt-1 text-xs text-[var(--secondary)]">
            Measured from Arrow IPC output. Missing cells stay explicit when no sample falls within
            tolerance.
          </p>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left font-mono text-xs">
              <thead className="border-b border-[var(--divider)] text-[var(--secondary)]">
                <tr>
                  <th className="py-2 pr-4">t (ms)</th>
                  <th className="py-2 pr-4">/camera</th>
                  <th className="py-2 pr-4">/imu</th>
                  <th className="py-2">/lidar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--divider)]">
                {activeRun.rows.map((row) => (
                  <tr key={row.t_ms}>
                    <td className="py-2 pr-4 text-[var(--secondary)]">{row.t_ms}</td>
                    {(["/camera", "/imu", "/lidar"] as const).map((topic) => {
                      const val = row[topic];
                      return (
                        <td
                          key={topic}
                          className={`py-2 pr-4 ${
                            val === null
                              ? "text-[var(--danger)]"
                              : Math.abs(val) > 15
                                ? "text-[var(--accent)]"
                                : "text-[var(--text)]"
                          }`}
                        >
                          {val === null ? "missing" : `${val >= 0 ? "+" : ""}${val.toFixed(2)}`}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="rounded-xl border border-[var(--divider)] bg-[var(--surface)] p-5 lg:col-span-5">
          <h2 className="font-display text-lg font-semibold text-[var(--text)]">
            Executed query.json
          </h2>
          <p className="mt-1 text-xs text-[var(--secondary)]">
            Exact specification passed to `sensorlake query --include-chunks`.
          </p>
          <pre
            tabIndex={0}
            className="mt-4 overflow-x-auto rounded-lg border border-[var(--divider)] bg-[var(--surface-2)] p-3 font-mono text-xs text-[var(--text)]"
          >
            {JSON.stringify(activeRun.spec, null, 2)}
          </pre>
        </section>
      </div>
    </div>
  );
}
