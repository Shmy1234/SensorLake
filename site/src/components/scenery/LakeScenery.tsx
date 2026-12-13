"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

function subscribeReducedMotion(callback: () => void): () => void {
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  mq.addEventListener("change", callback);
  return () => mq.removeEventListener("change", callback);
}

function getReducedMotionSnapshot(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function LakeScenery({
  still = false,
  className = "",
}: {
  still?: boolean;
  className?: string;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [inView, setInView] = useState(true);
  const [scrollOffset, setScrollOffset] = useState(0);
  const reduced = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    () => false,
  );

  useEffect(() => {
    if (still || reduced) {
      return;
    }
    const el = containerRef.current;
    if (!el) {
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        setInView(entries[0]?.isIntersecting ?? true);
      },
      { threshold: 0.05 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [still, reduced]);

  useEffect(() => {
    if (still || reduced || !inView) {
      return;
    }
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        setScrollOffset(Math.min(window.scrollY * 0.12, 48));
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
    };
  }, [still, reduced, inView]);

  const animate = !still && !reduced && inView;

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className={`pointer-events-none relative overflow-hidden select-none ${className}`}
    >
      <style>{`
        @keyframes lakeFogDrift {
          0% { transform: translateX(-3%); opacity: 0.55; }
          50% { transform: translateX(3%); opacity: 0.78; }
          100% { transform: translateX(-3%); opacity: 0.55; }
        }
        @keyframes lakeRipplePulse {
          0% { transform: scale(0.96); opacity: 0.72; }
          50% { transform: scale(1.03); opacity: 0.35; }
          100% { transform: scale(0.96); opacity: 0.72; }
        }
      `}</style>
      <svg
        viewBox="0 0 1200 420"
        preserveAspectRatio="xMidYMax slice"
        className="h-full w-full"
        fill="none"
      >
        <rect width="1200" height="420" fill="var(--bg)" />
        <g style={{ transform: `translateY(${scrollOffset * 0.35}px)` }}>
          <path
            d="M0 198 C180 172 340 184 520 192 C720 202 910 166 1200 188 L1200 240 L0 240 Z"
            fill="var(--water-mid)"
            opacity="0.72"
          />
          <path
            d="M0 218 C240 200 420 212 640 206 C880 198 1040 214 1200 204 L1200 260 L0 260 Z"
            fill="var(--water-deep)"
            opacity="0.88"
          />
        </g>

        <rect y="226" width="1200" height="194" fill="var(--water-deep)" />
        <line x1="0" y1="226" x2="1200" y2="226" stroke="var(--divider)" strokeWidth="1.5" />

        <g
          style={{
            transform: `translateY(${scrollOffset * 0.65}px)`,
            transformOrigin: "600px 305px",
            animation: animate ? "lakeRipplePulse 9s ease-in-out infinite" : "none",
          }}
        >
          <ellipse cx="600" cy="292" rx="165" ry="15" stroke="var(--accent)" strokeWidth="1.6" opacity="0.65" />
          <ellipse cx="600" cy="306" rx="280" ry="25" stroke="var(--accent)" strokeWidth="1.2" opacity="0.45" />
          <ellipse cx="600" cy="324" rx="410" ry="36" stroke="var(--secondary)" strokeWidth="1" opacity="0.34" />
          <ellipse cx="320" cy="346" rx="120" ry="11" stroke="var(--secondary)" strokeWidth="1" opacity="0.28" />
          <ellipse cx="910" cy="336" rx="145" ry="13" stroke="var(--accent)" strokeWidth="1" opacity="0.32" />
        </g>

        <g
          style={{
            animation: animate ? "lakeFogDrift 16s ease-in-out infinite" : "none",
          }}
        >
          <ellipse cx="260" cy="218" rx="340" ry="34" fill="var(--fog-tint)" />
          <ellipse cx="880" cy="210" rx="390" ry="38" fill="var(--fog-tint)" />
          <ellipse cx="610" cy="232" rx="460" ry="26" fill="var(--fog-tint)" opacity="0.68" />
        </g>
      </svg>
    </div>
  );
}
