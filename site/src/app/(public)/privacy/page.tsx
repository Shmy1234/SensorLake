export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <h1 className="font-display text-3xl font-semibold text-[var(--text)]">Privacy</h1>
      <div className="mt-6 space-y-4 rounded-xl border border-[var(--divider)] bg-[var(--surface)] p-6 text-sm leading-relaxed text-[var(--secondary)]">
        <p>
          SensorLake stores only the account details needed for sign-in, your saved library folders
          and run references, daily AI usage counts, and short-lived rate-limit counters.
        </p>
        <p>
          No third-party analytics or ad trackers are loaded. The guest demo workspace is shared and
          reset nightly. Desktop app runs stay on your machine unless you explicitly choose Push to
          Library.
        </p>
      </div>
    </div>
  );
}
