"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { MotionButton } from "@/components/ui/MotionButton";

export function GuestDemoButton({
  label = "Try the demo",
  targetPath = "/app",
  variant = "primary",
  className = "",
}: {
  label?: string;
  targetPath?: string;
  variant?: "primary" | "secondary";
  className?: string;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleDemo(): Promise<void> {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/guest", { method: "POST" });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setError(body.error ?? "Demo sign-in failed.");
        setLoading(false);
        return;
      }
      router.push(targetPath);
      router.refresh();
    } catch {
      setError("Network error while opening demo.");
      setLoading(false);
    }
  }

  return (
    <div className="inline-flex flex-col items-start gap-1.5">
      <MotionButton
        onClick={handleDemo}
        disabled={loading}
        variant={variant}
        className={className}
        icon={<ArrowRight className="h-4 w-4" />}
      >
        {loading ? "Opening demo..." : label}
      </MotionButton>
      {error ? (
        <p role="alert" className="text-xs text-[var(--danger)]">
          {error}
        </p>
      ) : null}
    </div>
  );
}
