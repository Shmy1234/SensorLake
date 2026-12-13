import { AskPanel } from "@/components/ai/AskPanel";
import { getSessionContext } from "@/server/auth";
import { getAiUsageToday } from "@/server/ai/copilot";
import { loadRecordings } from "@/server/runs/data";

export default async function AskPage() {
  const session = await getSessionContext();
  if (!session) {
    return null;
  }
  const usage = await getAiUsageToday(session.userId, session.isGuest);
  const recordings = loadRecordings().map((r) => ({ id: r.id, label: r.label }));

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="border-b border-[var(--divider)] pb-4">
        <h1 className="font-display text-3xl font-semibold text-[var(--text)]">
          SensorLake AI copilot
        </h1>
        <p className="mt-1 text-sm text-[var(--secondary)]">
          Draft query specs from plain words and inspect alignment residuals with citations to
          pre-computed simulated runs.
        </p>
      </div>
      <AskPanel
        recordings={recordings}
        initialUsage={usage}
        isGuest={session.isGuest}
        turnstileSiteKey={process.env.TURNSTILE_SITE_KEY ?? ""}
      />
    </div>
  );
}
