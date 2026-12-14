"use client";

import { animate, useInView, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";

export function CountUp({
  value,
  decimals = 0,
  suffix = "",
  className = "",
}: {
  value: number;
  decimals?: number;
  suffix?: string;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const inView = useInView(ref, { once: true });
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(value);

  useEffect(() => {
    if (!inView || reduced) {
      return;
    }
    const controls = animate(0, value, {
      duration: 1.4,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: setShown,
    });
    return () => controls.stop();
  }, [inView, reduced, value]);

  const text = `${shown.toFixed(decimals)}${suffix}`;
  const final = `${value.toFixed(decimals)}${suffix}`;

  return (
    <span ref={ref} className={`relative inline-block tabular-nums ${className}`}>
      <span aria-hidden="true" className="invisible">{final}</span>
      <span aria-hidden="true" className="absolute inset-0">{text}</span>
      <span className="sr-only">{final}</span>
    </span>
  );
}
