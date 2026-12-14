import { CountUp } from "@/components/motion/CountUp";
import { Reveal } from "@/components/motion/Reveal";
import { ChunkScanHero } from "@/components/scenery/ChunkScanHero";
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

  const heroChunks = seed7.inspect.chunks.map((c) => ({
    startMs: c.start_ns / 1_000_000,
    endMs: c.end_ns / 1_000_000,
    bytes: c.length,
  }));
  const heroWindows = seed7.replay_windows.map((w) => ({
    startMs: w.start_ms,
    spanMs: w.period_ms * w.count,
    decoded: w.report.decoded_chunks,
    bytes: w.report.io.bytes_decompressed,
  }));
  const fullScanBytes = seed7.inspect.chunks.reduce((sum, c) => sum + c.uncompressed_size, 0);
  const sidecarPercent = (seed7.sidecar_bytes / seed7.recording_bytes) * 100;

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
      <section className="hero-surface relative overflow-hidden border-b border-[var(--divider)]">
        <div className="relative z-10 mx-auto grid max-w-6xl items-center gap-10 px-4 pb-10 pt-14 sm:px-6 sm:pt-20 lg:grid-cols-[1.05fr_1fr]">
          <div className="max-w-2xl">
            <p className="hero-rise font-mono text-sm text-[var(--accent)]">
              Decode-aware multimodal robotics indexing
            </p>
            <h1 className="hero-rise mt-3 font-display text-4xl font-semibold tracking-tight text-[var(--text)] [animation-delay:80ms] sm:text-5xl">
              Decode only the robot data a <span className="accent-ink">query needs.</span>
            </h1>
            <p className="hero-rise mt-4 text-base leading-relaxed text-[var(--secondary)] [animation-delay:160ms] sm:text-lg">
              SensorLake indexes an MCAP recording once, selects only the zstd chunks needed for a
              time window, and aligns camera, IMU, and lidar streams with explicit gaps and I/O
              accounting.
            </p>
            <div className="hero-rise mt-7 flex flex-wrap items-center gap-4 [animation-delay:240ms]">
              <GuestDemoButton label="Try the demo" targetPath="/app" />
            </div>
            {shortCase ? (
              <dl className="hero-rise mt-9 grid max-w-lg grid-cols-3 gap-4 border-t border-[var(--divider)] pt-5 [animation-delay:320ms]">
                <div>
                  <dt className="min-h-8 text-xs leading-4 text-[var(--secondary)]">Best speedup, {shortCase.window_s} s window</dt>
                  <dd className="mt-1 font-display text-2xl font-semibold text-[var(--accent)]">
                    <CountUp value={shortCase.speedup_median} decimals={1} suffix="x" />
                  </dd>
                </div>
                <div>
                  <dt className="min-h-8 text-xs leading-4 text-[var(--secondary)]">Bytes decompressed vs full scan</dt>
                  <dd className="mt-1 font-display text-2xl font-semibold text-[var(--text)]">
                    <CountUp value={Number(percent)} decimals={2} suffix="%" />
                  </dd>
                </div>
                <div>
                  <dt className="min-h-8 text-xs leading-4 text-[var(--secondary)]">Sidecar size of MCAP</dt>
                  <dd className="mt-1 font-display text-2xl font-semibold text-[var(--text)]">
                    <CountUp value={sidecarPercent} decimals={2} suffix="%" />
                  </dd>
                </div>
              </dl>
            ) : null}
          </div>
          <div className="hero-rise [animation-delay:200ms]">
            <ChunkScanHero chunks={heroChunks} windows={heroWindows} fullScanBytes={fullScanBytes} />
          </div>
        </div>
        <LakeScenery className="-mt-4 h-28 w-full sm:h-36" />
      </section>

      <Reveal>
        <UseCaseCarousel scenarios={scenarios} />
      </Reveal>
    </div>
  );
}
