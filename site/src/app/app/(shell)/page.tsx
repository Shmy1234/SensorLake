import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { ArrowRight, Database, FolderOpen, PlayCircle, Sparkles } from "lucide-react";
import { CountUp } from "@/components/motion/CountUp";
import { Reveal } from "@/components/motion/Reveal";
import { getSessionContext } from "@/server/auth";
import { ensureDbReady, schema } from "@/server/db";
import { getAiUsageToday } from "@/server/ai/copilot";
import { bestWindow, formatBytes, loadBenchmarks, loadRecordings } from "@/server/runs/data";

export default async function DashboardPage() {
  const session = await getSessionContext();
  if (!session) {
    return null;
  }

  const db = await ensureDbReady();
  const savedItems = await db
    .select()
    .from(schema.items)
    .where(eq(schema.items.workspaceId, session.workspaceId))
    .orderBy(desc(schema.items.lastOpenedAt));

  const usage = await getAiUsageToday(session.userId, session.isGuest);
  const recordings = loadRecordings();
  const bench = loadBenchmarks();
  const { best: shortCase, percent } = bestWindow(bench);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--divider)] pb-4">
        <div>
          <h1 className="font-display text-3xl font-semibold text-[var(--text)]">
            Welcome back, {session.name}
          </h1>
          <p className="mt-1 text-sm text-[var(--secondary)]">
            Showing pre-computed runs from simulated MCAP recordings. Use{" "}
            <Link href="/app/download" className="text-[var(--accent)] underline">
              SensorLake Desktop or CLI
            </Link>{" "}
            for live local runs.
          </p>
        </div>
        <Link
          href="/app/recordings/rec-seed-7-60s"
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[var(--accent)] px-4 text-sm font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
        >
          <span>Inspect seed 7 recording</span>
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>

      <section aria-label="Workspace summary" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Reveal delay={0.00} className="lift-card rounded-xl border border-[var(--divider)] bg-[var(--surface)] p-4">
          <p className="text-xs text-[var(--secondary)]">Saved library items</p>
          <p className="mt-1 font-display text-2xl font-semibold text-[var(--text)]">
            <CountUp value={savedItems.length} />
          </p>
          <p className="mt-1 text-xs text-[var(--secondary)]">
            {session.isGuest ? "Shared guest workspace" : "Personal workspace"}
          </p>
        </Reveal>

        <Reveal delay={0.07} className="lift-card rounded-xl border border-[var(--divider)] bg-[var(--surface)] p-4">
          <p className="text-xs text-[var(--secondary)]">Seeded recordings</p>
          <p className="mt-1 font-display text-2xl font-semibold text-[var(--text)]">
            <CountUp value={recordings.length} />
          </p>
          <p className="mt-1 font-mono text-xs text-[var(--secondary)]">
            {formatBytes(recordings.reduce((sum, r) => sum + r.recording_bytes, 0))} total MCAP
          </p>
        </Reveal>

        <Reveal delay={0.14} className="lift-card rounded-xl border border-[var(--divider)] bg-[var(--surface)] p-4">
          {shortCase ? <>
          <p className="text-xs text-[var(--secondary)]">Best speedup ({shortCase.window_s} s window)</p>
          <p className="mt-1 font-display text-2xl font-semibold text-[var(--accent)]">
            <CountUp value={shortCase.speedup_median} decimals={1} suffix="x" />
          </p>
          <p className="mt-1 font-mono text-xs text-[var(--secondary)]">
            {shortCase.indexed.latency_ms.median.toFixed(2)} ms vs{" "}
            {shortCase.naive.latency_ms.median.toFixed(2)} ms median. Identical output, {percent}% of full scan bytes decompressed.
          </p>
          </> : <p>No matching benchmark outputs available.</p>}
        </Reveal>

        <Reveal delay={0.21} className="lift-card rounded-xl border border-[var(--divider)] bg-[var(--surface)] p-4">
          <p className="text-xs text-[var(--secondary)]">Copilot quota today</p>
          <p className="mt-1 font-display text-2xl font-semibold text-[var(--text)]">
            {usage.remaining} / {usage.limit}
          </p>
          <p className="mt-1 text-xs text-[var(--secondary)]">Press Ctrl+J anywhere to ask</p>
        </Reveal>
      </section>

      <div className="grid gap-6 lg:grid-cols-12">
        <Reveal delay={0.1} className="min-w-0 rounded-xl border border-[var(--divider)] bg-[var(--surface)] p-5 lg:col-span-7">
        <section aria-labelledby="recent-heading">
          <div className="flex items-center justify-between">
            <h2 id="recent-heading" className="font-display text-lg font-semibold text-[var(--text)]">
              Recent library items
            </h2>
            <Link href="/app/library" className="text-xs font-medium text-[var(--accent)] hover:underline">
              Open library
            </Link>
          </div>
          <ul className="mt-4 divide-y divide-[var(--divider)]">
            {savedItems.slice(0, 5).map((item) => (
              <li key={item.id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <Link
                    href={`/app/${item.feature}/${item.runId}`}
                    className="block truncate text-sm font-medium text-[var(--text)] hover:text-[var(--accent)]"
                  >
                    {item.name}
                  </Link>
                  <p className="truncate text-xs text-[var(--secondary)]">{item.subtitle}</p>
                </div>
                <span className="shrink-0 rounded bg-[var(--surface-2)] px-2 py-0.5 font-mono text-xs text-[var(--secondary)]">
                  {item.kind}
                </span>
              </li>
            ))}
          </ul>
        </section>
        </Reveal>

        <Reveal delay={0.18} className="min-w-0 rounded-xl border border-[var(--divider)] bg-[var(--surface)] p-5 lg:col-span-5">
        <section aria-labelledby="quick-heading">
          <h2 id="quick-heading" className="font-display text-lg font-semibold text-[var(--text)]">Quick start</h2>
          <div className="mt-4 space-y-3">
            <Link
              href="/app/recordings"
              className="lift-card flex items-center gap-3 rounded-lg border border-[var(--divider)] p-3"
            >
              <Database className="h-4 w-4 text-[var(--accent)]" />
              <div>
                <p className="text-sm font-medium text-[var(--text)]">Browse Recordings</p>
                <p className="text-xs text-[var(--secondary)]">
                  Inspect sidecar sizes, chunk tables, and clock skews
                </p>
              </div>
            </Link>
            <Link
              href="/app/chunk-replay/rec-seed-7-60s"
              className="lift-card flex items-center gap-3 rounded-lg border border-[var(--divider)] p-3"
            >
              <PlayCircle className="h-4 w-4 text-[var(--accent)]" />
              <div>
                <p className="text-sm font-medium text-[var(--text)]">Step through Chunk replay</p>
                <p className="text-xs text-[var(--secondary)]">
                  Watch recorded Rust CLI reads decode 1 to 2 of 61 chunks
                </p>
              </div>
            </Link>
            <Link
              href="/app/ask"
              className="lift-card flex items-center gap-3 rounded-lg border border-[var(--divider)] p-3"
            >
              <Sparkles className="h-4 w-4 text-[var(--accent)]" />
              <div>
                <p className="text-sm font-medium text-[var(--text)]">Draft a query spec with AI</p>
                <p className="text-xs text-[var(--secondary)]">
                  Turn plain words into query.json or explain residuals
                </p>
              </div>
            </Link>
            <Link
              href="/app/library"
              className="lift-card flex items-center gap-3 rounded-lg border border-[var(--divider)] p-3"
            >
              <FolderOpen className="h-4 w-4 text-[var(--accent)]" />
              <div>
                <p className="text-sm font-medium text-[var(--text)]">Organize Library</p>
                <p className="text-xs text-[var(--secondary)]">
                  Group recordings, queries, and benchmarks into folders
                </p>
              </div>
            </Link>
          </div>
        </section>
        </Reveal>
      </div>
    </div>
  );
}
