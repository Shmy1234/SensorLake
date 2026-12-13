export default function AiDisclosurePage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <h1 className="font-display text-3xl font-semibold text-[var(--text)]">
        SensorLake AI copilot
      </h1>
      <p className="mt-3 text-base text-[var(--secondary)]">
        The copilot helps draft SensorLake query specs from plain words and explains alignment
        residuals, clock offsets, and chunk decompression metrics.
      </p>

      <div className="mt-8 space-y-6 rounded-xl border border-[var(--divider)] bg-[var(--surface)] p-6 text-sm leading-relaxed text-[var(--secondary)]">
        <section>
          <h2 className="font-display text-lg font-semibold text-[var(--text)]">
            What the copilot sees
          </h2>
          <p className="mt-1">
            Your question and the selected recording metadata, query I/O report, and alignment
            summary from the seeded run library. It does not read private files from your computer
            and never executes arbitrary code on the server.
          </p>
        </section>

        <section>
          <h2 className="font-display text-lg font-semibold text-[var(--text)]">
            Simulated data notice
          </h2>
          <p className="mt-1">
            Every hosted recording is simulated with seeded camera, IMU, and lidar streams generated
            by the Rust CLI. Citations link directly to the measured run or replay window behind
            each figure.
          </p>
        </section>

        <section>
          <h2 className="font-display text-lg font-semibold text-[var(--text)]">
            Daily request limits
          </h2>
          <p className="mt-1">
            Signed-in accounts have 20 copilot requests per day. The shared guest demo account has
            50 requests per day. When the daily cap is reached or an OpenAI key is not configured,
            the rest of SensorLake continues working normally.
          </p>
        </section>
      </div>
    </div>
  );
}
