"use client";

import { useEffect, useState } from "react";
import { Pause, Play, RotateCcw, SkipForward } from "lucide-react";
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

export function ChunkReplayInteractive({
  recordings,
  initialRecordingId,
}: {
  recordings: RecordingRun[];
  initialRecordingId?: string;
}) {
  const [recordingId, setRecordingId] = useState(
    initialRecordingId ?? recordings[0]?.id ?? "rec-seed-7-60s",
  );
  const recording = recordings.find((r) => r.id === recordingId) ?? recordings[0];
  const [windowIndex, setWindowIndex] = useState(0);
  const [playing, setPlaying] = useState(false);

  const windows = recording.replay_windows;
  const active = windows[windowIndex] ?? windows[0];
  const decodedSet = new Set(active.report.decoded_chunks);

  useEffect(() => {
    if (!playing) {
      return;
    }
    const onVisibility = () => {
      if (document.hidden) {
        setPlaying(false);
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    const id = window.setInterval(() => {
      setWindowIndex((current) => (current + 1) % windows.length);
    }, 1500);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [playing, windows.length]);

  function handleSelectRecording(nextId: string): void {
    setRecordingId(nextId);
    setWindowIndex(0);
    setPlaying(false);
  }

  function togglePlay(): void {
    if (!playing && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }
    setPlaying((p) => !p);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--divider)] pb-4">
        <div>
          <h1 className="font-display text-3xl font-semibold text-[var(--text)]">Chunk replay</h1>
          <p className="mt-1 text-sm text-[var(--secondary)]">
            Recorded Rust CLI queries with `--include-chunks`. Watch which zstd chunks are
            decompressed as the 0.5 s window steps through the recording.
          </p>
        </div>
        <select
          aria-label="Choose recording for chunk replay"
          value={recording.id}
          onChange={(e) => handleSelectRecording(e.target.value)}
          className="min-h-[42px] rounded-lg border border-[var(--divider)] bg-[var(--surface)] px-3 text-sm text-[var(--text)]"
        >
          {recordings.map((rec) => (
            <option key={rec.id} value={rec.id}>
              {rec.label}
            </option>
          ))}
        </select>
      </div>

      <section className="rounded-xl border border-[var(--divider)] bg-[var(--surface)] p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={togglePlay}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[var(--accent)] px-4 text-sm font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] cursor-pointer"
            >
              {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              <span>{playing ? "Pause" : "Play"}</span>
            </button>
            <button
              type="button"
              onClick={() => setWindowIndex((c) => (c + 1) % windows.length)}
              aria-label="Step to next replay window"
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-[var(--divider)] px-3 text-sm text-[var(--text)] hover:bg-[var(--surface-2)] cursor-pointer"
            >
              <SkipForward className="h-4 w-4" />
              <span>Step</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setPlaying(false);
                setWindowIndex(0);
              }}
              aria-label="Reset replay"
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-[var(--divider)] px-3 text-sm text-[var(--text)] hover:bg-[var(--surface-2)] cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Reset</span>
            </button>
          </div>

          <div className="flex items-center gap-3">
            <label htmlFor="replay-slider" className="font-mono text-xs text-[var(--secondary)]">
              Window {windowIndex + 1}/{windows.length} · start {active.start_ms} ms
            </label>
            <input
              id="replay-slider"
              type="range"
              min={0}
              max={windows.length - 1}
              value={windowIndex}
              onChange={(e) => setWindowIndex(Number(e.target.value))}
              className="w-36 accent-[var(--accent)]"
            />
          </div>
        </div>

        <div className="mt-6">
          <div className="flex items-center justify-between text-xs text-[var(--secondary)]">
            <span>
              Decoded chunks:{" "}
              <strong className="font-mono text-[var(--accent)]">
                {active.report.decoded_chunks.length} of {recording.inspect.chunks.length}
              </strong>{" "}
              (indices [{active.report.decoded_chunks.join(", ")}])
            </span>
            <span className="font-mono">
              Decompressed {formatBytesClient(active.report.io.bytes_decompressed)} · Sidecar{" "}
              {formatBytesClient(active.report.io.index_bytes_read)}
            </span>
          </div>
          <div
            aria-label="Recording chunk map"
            className="mt-3 grid grid-cols-12 gap-1 sm:grid-cols-20"
          >
            {recording.inspect.chunks.map((chunk, idx) => {
              const hit = decodedSet.has(idx);
              return (
                <div
                  key={chunk.offset}
                  title={`Chunk #${idx} (${formatBytesClient(chunk.uncompressed_size)})`}
                  className={`h-6 rounded-xs border text-center font-mono text-[10px] leading-6 ${
                    hit
                      ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)] font-semibold"
                      : "border-[var(--divider)] bg-[var(--surface-2)] text-[var(--secondary)]"
                  }`}
                >
                  {idx}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-[var(--divider)] bg-[var(--surface)] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-lg font-semibold text-[var(--text)]">
            Window rows at {active.start_ms} ms (20 Hz, 10 rows)
          </h2>
          <span className="font-mono text-xs text-[var(--secondary)]">
            Camera missing rows: {active.missing_counts["/camera"] ?? 0}
          </span>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left font-mono text-xs">
            <thead className="border-b border-[var(--divider)] text-[var(--secondary)]">
              <tr>
                <th className="py-2 pr-4">t (ms)</th>
                <th className="py-2 pr-4">/camera (ms)</th>
                <th className="py-2 pr-4">/imu (ms)</th>
                <th className="py-2">/lidar (ms)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--divider)]">
              {active.rows.map((row) => (
                <tr key={row.t_ms}>
                  <td className="py-2 pr-4 text-[var(--secondary)]">{row.t_ms}</td>
                  {(["/camera", "/imu", "/lidar"] as const).map((topic) => {
                    const val = row[topic];
                    return (
                      <td
                        key={topic}
                        className={`py-2 pr-4 ${
                          val === null ? "text-[var(--danger)] font-semibold" : "text-[var(--text)]"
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
    </div>
  );
}
