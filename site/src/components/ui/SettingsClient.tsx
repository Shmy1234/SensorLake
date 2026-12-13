"use client";

import { useState } from "react";
import { Laptop } from "lucide-react";
import { MotionButton } from "@/components/ui/MotionButton";
import { ThemeToggle } from "@/components/ui/ThemeToggle";

export function SettingsClient({
  user,
  usage,
}: {
  user: { name: string; email: string; isGuest: boolean };
  usage: { used: number; limit: number; remaining: number };
}) {
  const [userCode, setUserCode] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function approveCode(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    setSubmitting(true);
    setStatus(null);
    try {
      const res = await fetch("/api/device/approve", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ userCode }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string; ok?: boolean };
      if (!res.ok) {
        setStatus(body.error ?? "Could not approve device code.");
      } else {
        setStatus("Desktop device approved. You can now use Push to Library in SensorLake Desktop.");
        setUserCode("");
      }
    } catch {
      setStatus("Network error while approving device code.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="border-b border-[var(--divider)] pb-4">
        <h1 className="font-display text-3xl font-semibold text-[var(--text)]">Settings</h1>
        <p className="mt-1 text-sm text-[var(--secondary)]">
          Manage your profile, theme, daily copilot usage, and desktop app pairing.
        </p>
      </div>

      <section className="rounded-xl border border-[var(--divider)] bg-[var(--surface)] p-5">
        <h2 className="font-display text-lg font-semibold text-[var(--text)]">Account</h2>
        <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs text-[var(--secondary)]">Name</dt>
            <dd className="mt-0.5 font-medium text-[var(--text)]">{user.name}</dd>
          </div>
          <div>
            <dt className="text-xs text-[var(--secondary)]">Email</dt>
            <dd className="mt-0.5 font-mono text-xs text-[var(--text)]">{user.email}</dd>
          </div>
          <div>
            <dt className="text-xs text-[var(--secondary)]">Workspace mode</dt>
            <dd className="mt-0.5 text-[var(--text)]">
              {user.isGuest ? "Shared guest demo (read-only)" : "Personal workspace"}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[var(--secondary)]">AI usage today</dt>
            <dd className="mt-0.5 font-mono text-xs text-[var(--accent)]">
              {usage.used} used · {usage.remaining} remaining of {usage.limit}
            </dd>
          </div>
        </dl>
      </section>

      <section className="rounded-xl border border-[var(--divider)] bg-[var(--surface)] p-5">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-lg font-semibold text-[var(--text)]">Appearance</h2>
            <p className="mt-1 text-xs text-[var(--secondary)]">
              Toggle light and dark lake palettes. Follows system preference by default.
            </p>
          </div>
          <ThemeToggle />
        </div>
      </section>

      <section className="rounded-xl border border-[var(--divider)] bg-[var(--surface)] p-5">
        <div className="flex items-center gap-2">
          <Laptop className="h-5 w-5 text-[var(--accent)]" />
          <h2 className="font-display text-lg font-semibold text-[var(--text)]">
            Link SensorLake Desktop (device code)
          </h2>
        </div>
        <p className="mt-1 text-sm text-[var(--secondary)]">
          Enter the code displayed in SensorLake Desktop to authorize one-click Push to Library.
          Nothing uploads automatically from your computer.
        </p>
        <form onSubmit={approveCode} className="mt-4 flex flex-wrap gap-2">
          <label htmlFor="device-user-code" className="sr-only">
            Desktop device code
          </label>
          <input
            id="device-user-code"
            type="text"
            value={userCode}
            onChange={(e) => setUserCode(e.target.value)}
            placeholder="ABCD-1234"
            disabled={user.isGuest}
            className="min-h-[44px] flex-1 rounded-lg border border-[var(--divider)] bg-[var(--bg)] px-3.5 font-mono text-sm uppercase text-[var(--text)] disabled:opacity-50"
          />
          <MotionButton type="submit" disabled={submitting || user.isGuest || !userCode.trim()}>
            {submitting ? "Approving..." : "Approve desktop"}
          </MotionButton>
        </form>
        {status ? (
          <p role="status" className="mt-3 text-sm text-[var(--accent)]">
            {status}
          </p>
        ) : null}
      </section>
    </div>
  );
}
