"use client";

import { useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";

export type HeroChunk = { startMs: number; endMs: number; bytes: number };
export type HeroWindow = { startMs: number; spanMs: number; decoded: number[]; bytes: number };

const WIDTH = 560;
const HEIGHT = 150;
const BASE = 118;
const GAP = 2;

export function ChunkScanHero({
  chunks,
  windows,
  fullScanBytes,
}: {
  chunks: HeroChunk[];
  windows: HeroWindow[];
  fullScanBytes: number;
}) {
  const reduced = useReducedMotion();
  const [active, setActive] = useState(0);

  useEffect(() => {
    if (reduced || windows.length < 2) {
      return;
    }
    const id = window.setInterval(() => {
      setActive((i) => (i + 1) % windows.length);
    }, 2600);
    return () => window.clearInterval(id);
  }, [reduced, windows.length]);

  const totalMs = Math.max(...chunks.map((c) => c.endMs));
  const maxBytes = Math.max(...chunks.map((c) => c.bytes));
  const barW = WIDTH / chunks.length - GAP;
  const win = windows[active];
  const decoded = new Set(win?.decoded ?? []);
  const winX = win ? (win.startMs / totalMs) * WIDTH : 0;
  const winW = win ? Math.max((win.spanMs / totalMs) * WIDTH, barW + 6) : 0;
  const pct = win ? ((win.bytes / fullScanBytes) * 100).toFixed(2) : "0";

  return (
    <figure className="glass-card relative overflow-hidden rounded-2xl p-5">
      <figcaption className="flex items-center justify-between gap-3 font-mono text-[11px] uppercase tracking-wider text-[var(--secondary)]">
        <span>seed 7 · {chunks.length} zstd chunks · 60 s</span>
        <span className="flex items-center gap-1.5 text-[var(--accent)]">
          <span className="pulse-dot h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
          recorded replay
        </span>
      </figcaption>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="mt-4 h-auto w-full"
        role="img"
        aria-label={`Chunk map of the seed 7 recording. A ${win?.spanMs ?? 0} ms query window decodes ${decoded.size} of ${chunks.length} chunks.`}
      >
        <defs>
          <linearGradient id="hero-scan" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.35" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {chunks.map((c, i) => {
          const h = 18 + (c.bytes / maxBytes) * 78;
          const on = decoded.has(i);
          return (
            <rect
              key={i}
              x={i * (barW + GAP)}
              y={BASE - h}
              width={barW}
              height={h}
              rx={1.5}
              className="chunk-bar"
              style={{
                fill: on ? "var(--accent)" : "var(--divider)",
                transform: on ? "translateY(-6px)" : "none",
                transitionDelay: `${(i % 12) * 12}ms`,
              }}
            />
          );
        })}
        <g className="scan-window" style={{ transform: `translateX(${winX - 3}px)` }}>
          <rect x={0} y={4} width={winW} height={BASE - 2} fill="url(#hero-scan)" rx={3} />
          <line x1={0} x2={0} y1={4} y2={BASE + 2} stroke="var(--accent)" strokeWidth={1.5} />
          <line x1={winW} x2={winW} y1={4} y2={BASE + 2} stroke="var(--accent)" strokeWidth={1.5} />
        </g>
        <line x1={0} x2={WIDTH} y1={BASE + 4} y2={BASE + 4} stroke="var(--divider)" />
        {[0, 15, 30, 45, 60].map((s) => (
          <text
            key={s}
            x={(s * 1000 * WIDTH) / totalMs}
            textAnchor={s === 0 ? "start" : s === 60 ? "end" : "middle"}
            y={HEIGHT - 6}
            className="fill-[var(--secondary)] font-mono"
            fontSize={10}
          >
            {s}s
          </text>
        ))}
      </svg>
      <dl className="mt-3 grid grid-cols-3 gap-3 border-t border-[var(--divider)] pt-3 font-mono text-xs">
        <div>
          <dt className="text-[var(--secondary)]">window</dt>
          <dd className="mt-0.5 text-[var(--text)]">
            {((win?.startMs ?? 0) / 1000).toFixed(1)}s +{win?.spanMs ?? 0}ms
          </dd>
        </div>
        <div>
          <dt className="text-[var(--secondary)]">decoded</dt>
          <dd className="mt-0.5 text-[var(--accent)]">
            {decoded.size} / {chunks.length} chunks
          </dd>
        </div>
        <div>
          <dt className="text-[var(--secondary)]">bytes</dt>
          <dd className="mt-0.5 text-[var(--text)]">{pct}% of full decode</dd>
        </div>
      </dl>
    </figure>
  );
}
