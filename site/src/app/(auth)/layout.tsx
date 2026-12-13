import type { ReactNode } from "react";
import { BrandMark } from "@/components/brand/BrandMark";
import { LakeScenery } from "@/components/scenery/LakeScenery";
import { ThemeToggle } from "@/components/ui/ThemeToggle";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="flex flex-col justify-between p-6 sm:p-10">
        <div className="flex items-center justify-between">
          <BrandMark href="/" />
          <ThemeToggle />
        </div>
        <div className="mx-auto w-full max-w-md py-8">{children}</div>
        <p className="text-xs text-[var(--secondary)]">
          Simulated MCAP run library · Local engine available via SensorLake Desktop and CLI
        </p>
      </div>
      <div className="relative hidden flex-col justify-between border-l border-[var(--divider)] bg-[var(--surface)] lg:flex">
        <div className="p-10">
          <p className="font-mono text-xs text-[var(--accent)]">SensorLake</p>
          <h2 className="mt-2 font-display text-3xl font-semibold text-[var(--text)]">
            Selective chunk decoding, measured end to end.
          </h2>
          <p className="mt-3 max-w-md text-sm leading-relaxed text-[var(--secondary)]">
            Inspect sidecar indexes, compare raw and offset-corrected alignment residuals, and
            replay recorded Rust CLI chunk reads.
          </p>
        </div>
        <LakeScenery still className="h-80 w-full" />
      </div>
    </div>
  );
}
