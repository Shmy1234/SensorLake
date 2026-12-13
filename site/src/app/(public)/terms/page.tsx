export default function TermsPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <h1 className="font-display text-3xl font-semibold text-[var(--text)]">Terms</h1>
      <div className="mt-6 space-y-4 rounded-xl border border-[var(--divider)] bg-[var(--surface)] p-6 text-sm leading-relaxed text-[var(--secondary)]">
        <p>
          SensorLake is an open-source engineering demonstration for decode-aware robotics
          indexing. Hosted datasets are simulated MCAP recordings produced by the Rust CLI.
        </p>
        <p>
          Service availability, daily copilot quotas, and guest demo resets are provided on a best
          effort basis with no warranty for production robot control or safety-critical use.
        </p>
      </div>
    </div>
  );
}
