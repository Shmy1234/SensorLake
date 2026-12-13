import { formatBytes, loadBenchmarks } from "@/server/runs/data";

export default function BenchmarksPage() {
  const bench = loadBenchmarks();
  const rawMode = bench.alignment.modes.find((m) => !m.offset_corrected);
  const correctedMode = bench.alignment.modes.find((m) => m.offset_corrected);

  return (
    <div className="space-y-6">
      <div className="border-b border-[var(--divider)] pb-4">
        <h1 className="font-display text-3xl font-semibold text-[var(--text)]">Benchmarks</h1>
        <p className="mt-1 text-sm text-[var(--secondary)]">
          Measured on generated data (seed 7, 60 s recording, 30 timed repeats per case, release
          build, warm cache). Latency excludes Arrow file serialization.
        </p>
      </div>

      <section className="rounded-xl border border-[var(--divider)] bg-[var(--surface)] p-5">
        <h2 className="font-display text-lg font-semibold text-[var(--text)]">
          Indexed selective decode vs full-scan baseline
        </h2>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left font-mono text-xs">
            <thead className="border-b border-[var(--divider)] text-[var(--secondary)]">
              <tr>
                <th className="py-2 pr-4">Window</th>
                <th className="py-2 pr-4">Start (s)</th>
                <th className="py-2 pr-4">Indexed median</th>
                <th className="py-2 pr-4">Full scan median</th>
                <th className="py-2 pr-4">Speedup</th>
                <th className="py-2 pr-4">Decompressed</th>
                <th className="py-2">Identical</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--divider)]">
              {bench.cases.map((c, idx) => {
                const pct = (
                  (c.indexed.io.bytes_decompressed / c.naive.io.bytes_decompressed) *
                  100
                ).toFixed(2);
                return (
                  <tr key={`${c.window_s}-${c.start_s}-${idx}`}>
                    <td className="py-2 pr-4 text-[var(--text)]">{c.window_s} s</td>
                    <td className="py-2 pr-4 text-[var(--secondary)]">{c.start_s.toFixed(2)}</td>
                    <td className="py-2 pr-4 text-[var(--accent)]">
                      {c.indexed.latency_ms.median.toFixed(3)} ms
                    </td>
                    <td className="py-2 pr-4 text-[var(--text)]">
                      {c.naive.latency_ms.median.toFixed(3)} ms
                    </td>
                    <td className="py-2 pr-4 text-[var(--text)]">
                      {c.speedup_median.toFixed(2)}x
                    </td>
                    <td className="py-2 pr-4 text-[var(--secondary)]">
                      {formatBytes(c.indexed.io.bytes_decompressed)} ({pct}%)
                    </td>
                    <td className="py-2 text-[var(--ok)]">{c.identical ? "yes" : "no"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-[var(--divider)] bg-[var(--surface)] p-5">
          <h2 className="font-display text-lg font-semibold text-[var(--text)]">
            Alignment error comparison ({bench.alignment.rows} rows)
          </h2>
          <p className="mt-1 text-xs text-[var(--secondary)]">
            Known IMU skew: {(bench.alignment.imu_skew_ns / 1_000_000).toFixed(3)} ms.
          </p>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left font-mono text-xs">
              <thead className="border-b border-[var(--divider)] text-[var(--secondary)]">
                <tr>
                  <th className="py-2 pr-3">Topic</th>
                  <th className="py-2 pr-3">Raw MAE</th>
                  <th className="py-2 pr-3">Corrected MAE</th>
                  <th className="py-2">Missing</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--divider)]">
                {(rawMode?.topics ?? []).map((rawTopic) => {
                  const corr = correctedMode?.topics.find((t) => t.topic === rawTopic.topic);
                  return (
                    <tr key={rawTopic.topic}>
                      <td className="py-2 pr-3 text-[var(--text)]">
                        {rawTopic.topic} ({rawTopic.unit})
                      </td>
                      <td className="py-2 pr-3 text-[var(--secondary)]">
                        {rawTopic.error.mean_abs.toFixed(4)}
                      </td>
                      <td className="py-2 pr-3 text-[var(--accent)]">
                        {(corr?.error.mean_abs ?? 0).toFixed(4)}
                      </td>
                      <td className="py-2 text-[var(--secondary)]">{corr?.missing ?? rawTopic.missing}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <section className="rounded-xl border border-[var(--divider)] bg-[var(--surface)] p-5">
          <h2 className="font-display text-lg font-semibold text-[var(--text)]">
            IMU offset sweep (-50 ms to +50 ms)
          </h2>
          <div className="mt-4 space-y-2">
            {bench.alignment.imu_offset_sweep
              .filter((_, idx) => idx % 2 === 0)
              .map((point) => {
                const width = Math.max(3, Math.round((point.mean_abs / 0.25) * 100));
                return (
                  <div key={point.delta_ms} className="flex items-center gap-3 font-mono text-xs">
                    <span className="w-16 text-right text-[var(--secondary)]">
                      {point.delta_ms >= 0 ? `+${point.delta_ms}` : point.delta_ms} ms
                    </span>
                    <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-[var(--surface-2)]">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${width}%`,
                          backgroundColor: point.delta_ms === 0 ? "var(--ok)" : "var(--accent)",
                        }}
                      />
                    </div>
                    <span className="w-16 text-[var(--text)]">{point.mean_abs.toFixed(4)}</span>
                  </div>
                );
              })}
          </div>
        </section>
      </div>
    </div>
  );
}
