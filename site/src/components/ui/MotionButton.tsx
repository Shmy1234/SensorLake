"use client";

import type { ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";

type Variant = "primary" | "secondary" | "ghost";

export function MotionButton({
  children,
  onClick,
  type = "button",
  variant = "primary",
  disabled = false,
  className = "",
  icon,
  ariaLabel,
}: {
  children: ReactNode;
  onClick?: () => void;
  type?: "button" | "submit" | "reset";
  variant?: Variant;
  disabled?: boolean;
  className?: string;
  icon?: ReactNode;
  ariaLabel?: string;
}) {
  const reduced = useReducedMotion();
  const base =
    "group inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors duration-150 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed";
  const styles: Record<Variant, string> = {
    primary:
      "bg-[var(--accent)] text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]",
    secondary:
      "border border-[var(--divider)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-2)]",
    ghost: "text-[var(--text)] hover:bg-[var(--surface-2)]",
  };

  return (
    <motion.button
      type={type}
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      whileHover={reduced ? { opacity: 0.92 } : { y: -1.5 }}
      whileTap={reduced ? { opacity: 0.85 } : { scale: 0.97 }}
      transition={{ type: "spring", stiffness: 520, damping: 28, duration: 0.16 }}
      className={`${base} ${styles[variant]} ${className}`}
    >
      <span>{children}</span>
      {icon ? (
        <span
          aria-hidden="true"
          className="inline-flex transition-transform duration-150 group-hover:translate-x-0.5"
        >
          {icon}
        </span>
      ) : null}
    </motion.button>
  );
}
