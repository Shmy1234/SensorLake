"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { GuestDemoButton } from "@/components/ui/GuestDemoButton";

export type UseCaseScenario = {
  id: string;
  title: string;
  outcome: string;
  metricLabel: string;
  metricValue: string;
  targetPath: string;
  bars: Array<{ label: string; value: number; highlight?: boolean }>;
};

export function UseCaseCarousel({ scenarios }: { scenarios: UseCaseScenario[] }) {
  const [index, setIndex] = useState(0);
  const active = scenarios[index] ?? scenarios[0];

  function prev(): void {
    setIndex((current) => (current - 1 + scenarios.length) % scenarios.length);
  }

  function next(): void {
    setIndex((current) => (current + 1) % scenarios.length);
  }

  const maxBar = Math.max(...active.bars.map((b) => b.value), 1);

  return (
    <section
      aria-label="Measured use cases"
      className="mx-auto max-w-6xl px-4 py-12 sm:px-6"
    >
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--divider)] pb-4">
        <div>
          <h2 className="font-display text-2xl font-semibold text-[var(--text)]">
            Measured on simulated recordings
          </h2>
          <p className="mt-1 text-sm text-[var(--secondary)]">
            Every scenario below comes from pre-computed Rust CLI runs. Open any run in the guest workspace.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={prev}
            aria-label="Previous scenario"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--divider)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-2)] cursor-pointer"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="font-mono text-xs text-[var(--secondary)]">
            {index + 1} / {scenarios.length}
          </span>
          <button
            type="button"
            onClick={next}
            aria-label="Next scenario"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--divider)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-2)] cursor-pointer"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-12">
        <div className="flex flex-col justify-between rounded-xl border border-[var(--divider)] bg-[var(--surface)] p-6 lg:col-span-5">
          <div>
            <p className="font-mono text-xs text-[var(--secondary)]">
              {active.metricLabel}
            </p>
            <p className="mt-1 font-display text-3xl font-semibold text-[var(--accent)]">
              {active.metricValue}
            </p>
            <h3 className="mt-4 font-display text-xl font-semibold text-[var(--text)]">
              {active.title}
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-[var(--secondary)]">
              {active.outcome}
            </p>
          </div>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <GuestDemoButton
              label="Open in demo"
              targetPath={active.targetPath}
              variant="secondary"
            />
          </div>
        </div>

        <div className="rounded-xl border border-[var(--divider)] bg-[var(--surface)] p-6 lg:col-span-7">
          <div className="flex items-center justify-between text-xs text-[var(--secondary)]">
            <span className="font-medium text-[var(--text)]">Measured trace preview</span>
            <span className="font-mono">Simulated MCAP · Rust CLI</span>
          </div>
          <div className="mt-5 space-y-3">
            {active.bars.map((bar) => {
              const pct = Math.max(4, Math.round((bar.value / maxBar) * 100));
              return (
                <div key={bar.label} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[var(--secondary)]">{bar.label}</span>
                    <span className="font-mono text-[var(--text)]">{bar.value}</span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--surface-2)]">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${pct}%`,
                        backgroundColor: bar.highlight ? "var(--accent)" : "var(--secondary)",
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
          <div className="mt-6 flex flex-wrap gap-2">
            {scenarios.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setIndex(idx)}
                className={`min-h-[36px] rounded-md border px-3 text-xs font-medium transition-colors cursor-pointer ${
                  idx === index
                    ? "border-[var(--accent)] bg-[var(--surface-2)] text-[var(--text)]"
                    : "border-[var(--divider)] bg-transparent text-[var(--secondary)] hover:text-[var(--text)]"
                }`}
              >
                {item.title}
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
