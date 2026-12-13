import Link from "next/link";

export function BrandMark({
  href = "/",
  compact = false,
}: {
  href?: string;
  compact?: boolean;
}) {
  return (
    <Link
      href={href}
      className="inline-flex items-center gap-2.5 text-[var(--text)] no-underline focus-visible:outline-none"
      aria-label="SensorLake home"
    >
      <svg
        width="28"
        height="28"
        viewBox="0 0 64 64"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect
          width="64"
          height="64"
          rx="14"
          fill="var(--surface-2)"
          stroke="var(--divider)"
          strokeWidth="2"
        />
        <path d="M10 34H54" stroke="var(--accent)" strokeWidth="2.5" strokeLinecap="round" />
        <ellipse cx="32" cy="39" rx="18" ry="4.5" stroke="var(--accent)" strokeWidth="2" />
        <ellipse
          cx="32"
          cy="45"
          rx="12"
          ry="3"
          stroke="var(--secondary)"
          strokeWidth="1.75"
        />
        <circle cx="32" cy="24" r="5" fill="var(--accent)" />
      </svg>
      {!compact && (
        <span className="font-display text-lg font-semibold tracking-tight">
          SensorLake
        </span>
      )}
    </Link>
  );
}
