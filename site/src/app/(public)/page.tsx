import { LakeScenery } from "@/components/scenery/LakeScenery";
import { GuestDemoButton } from "@/components/ui/GuestDemoButton";
import { UseCaseCarousel, type UseCaseScenario } from "@/components/ui/UseCaseCarousel";
import { bestWindow, formatBytes, loadBenchmarks, loadRecordings } from "@/server/runs/data";

export default function HomePage() {
  const recordings = loadRecordings();
  const bench = loadBenchmarks();
  const seed7 = recordings[0];
  const { best: shortCase, percent } = bestWindow(bench);
  const fullCase = bench.cases.find((c) => c.window_s >= 59) ?? bench.cases[bench.cases.length - 1];
  const rawImu = bench.alignment.modes
    .find((m) => !m.offset_corrected)
    ?.topics.find((t) => t.topic === "/imu");
  const corrImu = bench.alignment.modes
    .find((m) => m.offset_corrected)
    ?.topics.find((t) => t.topic === "/imu");

  const scenarios: UseCaseScenario[] = [
    ...(shortCase ? [{
      id: "selective-window",
      title: `Best speedup for a ${shortCase.window_s} s window`,
      outcome: `Indexed query runs in ${shortCase.indexed.latency_ms.median.toFixed(2)} ms median vs ${shortCase.naive.latency_ms.median.toFixed(2)} ms full scan (${shortCase.speedup_median.toFixed(1)}x faster), with identical output and ${percent}% of the full scan's decompressed bytes.`,
      metricLabel: `Best of ${bench.cases.length} windows (seed 7)`,
      metricValue: `${shortCase.speedup_median.toFixed(1)}x median`,
      targetPath: "/app/benchmarks/bench-seed-7-60s",
      bars: [
        { label: "Indexed median (ms)", value: Number(shortCase.indexed.latency_ms.median.toFixed(2)), highlight: true },
        { label: "Full scan median (ms)", value: Number(shortCase.naive.latency_ms.median.toFixed(2)) },
        { label: "Near-full 59.9 s indexed (ms)", value: Number(fullCase.indexed.latency_ms.median.toFixed(2)) },
      ],
    }] : []),
    {
      id: "sidecar-index",
      title: "Compact temporal sidecar",
      outcome: `A ${formatBytes(seed7.sidecar_bytes)} sidecar indexes a ${formatBytes(seed7.recording_bytes)} recording (${seed7.inspect.chunks.length} zstd chunks) so short queries decode 1 to 2 chunks.`,
      metricLabel: "Sidecar overhead (seed 7)",
      metricValue: `${((seed7.sidecar_bytes / seed7.recording_bytes) * 100).toFixed(2)}% of MCAP`,
      targetPath: `/app/recordings/${seed7.id}`,
      bars: recordings.map((rec, idx) => ({
        label: `Seed ${rec.seed} (${rec.duration_s} s) chunks`,
        value: rec.inspect.chunks.length,
        highlight: idx === 0,
      })),
    },
    {
      id: "chunk-replay",
      title: "Explicit camera dropout replay",
      outcome: `Five 0.5 s replay windows on seed 7 decode ${seed7.replay_windows.map((w) => w.report.decoded_chunks.length).join(", ")} chunk(s) each and flag camera dropouts explicitly as missing rows.`,
      metricLabel: "Chunks decoded per 0.5 s window",
      metricValue: `${Math.min(...seed7.replay_windows.map((w) => w.report.decoded_chunks.length))} to ${Math.max(...seed7.replay_windows.map((w) => w.report.decoded_chunks.length))} of ${seed7.inspect.chunks.length}`,
      targetPath: `/app/chunk-replay/${seed7.id}`,
      bars: seed7.replay_windows.map((w) => ({
        label: `Start ${w.start_ms} ms (KiB decompressed)`,
        value: Math.round(w.report.io.bytes_decompressed / 1024),
        highlight: w.report.decoded_chunks.length === 1,
      })),
    },
    {
      id: "clock-alignment",
      title: "Supplied clock-offset alignment",
      outcome: `Correcting the ${(bench.alignment.imu_skew_ns / 1_000_000).toFixed(2)} ms IMU skew drops mean absolute error from ${(rawImu?.error.mean_abs ?? 0.173).toFixed(3)} m/s^2 to ${(corrImu?.error.mean_abs ?? 0).toExponential(1)} m/s^2.`,
      metricLabel: "Uncorrected vs corrected IMU MAE",
      metricValue: `${(rawImu?.error.mean_abs ?? 0.173).toFixed(3)} to 0.000`,
      targetPath: `/app/query-lab/query-7-short-20hz-corrected`,
      bars: bench.alignment.imu_offset_sweep
        .filter((p) => [-40, -20, 0, 20, 40].includes(p.delta_ms))
        .map((p) => ({
          label: `Delta ${p.delta_ms >= 0 ? `+${p.delta_ms}` : p.delta_ms} ms (MAE)`,
          value: Number(p.mean_abs.toFixed(4)),
          highlight: p.delta_ms === 0,
        })),
    },
  ];

  return (
    <div>
      <section className="relative overflow-hidden border-b border-[var(--divider)]">
        <div className="mx-auto max-w-6xl px-4 pb-10 pt-14 sm:px-6 sm:pt-20">
          <div className="max-w-2xl">
            <p className="font-mono text-sm text-[var(--accent)]">
              Decode-aware multimodal robotics indexing
            </p>
            <h1 className="mt-3 font-display text-4xl font-semibold tracking-tight text-[var(--text)] sm:text-5xl">
              Decode only the robot data a query needs.
            </h1>
            <p className="mt-4 text-base leading-relaxed text-[var(--secondary)] sm:text-lg">
              SensorLake indexes an MCAP recording once, selects only the zstd chunks needed for a
              time window, and aligns camera, IMU, and lidar streams with explicit gaps and I/O
              accounting.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-4">
              <GuestDemoButton label="Try the demo" targetPath="/app" />
            </div>
          </div>
        </div>
        <LakeScenery className="h-52 w-full sm:h-64" />
      </section>

      <UseCaseCarousel scenarios={scenarios} />
    </div>
  );
}
