"use client";

import { useState } from "react";
import Link from "next/link";
import { Send, Sparkles, Copy, Check, ExternalLink } from "lucide-react";
import { MotionButton } from "@/components/ui/MotionButton";
import { TurnstileField } from "@/components/ui/TurnstileField";

export type CopilotReply = {
  prompt: string;
  answer: string;
  querySpec: Record<string, unknown> | null;
  citations: Array<{ label: string; href: string; detail: string }>;
  usedStub: boolean;
};

const QUICK_PROMPTS = [
  "Draft a 2.0 s query spec at 10 Hz for seed 7 starting at 12 s",
  "Explain why /imu alignment residuals drop to zero with offset_ns supplied",
  "Why do camera gaps appear as missing rows in chunk replay?",
];

export function AskPanel({
  recordings,
  initialUsage,
  compact = false,
  isGuest = false,
  turnstileSiteKey = "",
}: {
  recordings: Array<{ id: string; label: string }>;
  initialUsage: { used: number; limit: number; remaining: number };
  compact?: boolean;
  isGuest?: boolean;
  turnstileSiteKey?: string;
}) {
  const [recordingId, setRecordingId] = useState(recordings[0]?.id ?? "rec-seed-7-60s");
  const [prompt, setPrompt] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const [usage, setUsage] = useState(initialUsage);
  const [replies, setReplies] = useState<CopilotReply[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);

  async function submitPrompt(text: string): Promise<void> {
    const trimmed = text.trim();
    if (!trimmed || loading) {
      return;
    }
    setLoading(true);
    setError(null);
    try {
      if (isGuest && turnstileSiteKey && !turnstileToken) {
        setError("Complete the verification check before asking as guest.");
        setLoading(false);
        return;
      }
      const res = await fetch("/api/ai/ask", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          prompt: trimmed,
          recordingId,
          ...(turnstileToken ? { turnstileToken } : {}),
        }),
      });
      const body = (await res.json()) as {
        error?: string;
        answer?: string;
        querySpec?: Record<string, unknown> | null;
        citations?: Array<{ label: string; href: string; detail: string }>;
        usedStub?: boolean;
        usage?: { used: number; limit: number; remaining: number };
      };
      if (!res.ok) {
        setError(body.error ?? "Unable to answer right now.");
        setLoading(false);
        return;
      }
      if (body.usage) {
        setUsage(body.usage);
      }
      setReplies((prev) => [
        {
          prompt: trimmed,
          answer: body.answer ?? "",
          querySpec: body.querySpec ?? null,
          citations: body.citations ?? [],
          usedStub: Boolean(body.usedStub),
        },
        ...prev,
      ]);
      setPrompt("");
    } catch {
      setError("Network error while contacting the SensorLake copilot.");
    } finally {
      setLoading(false);
    }
  }

  function copySpec(spec: Record<string, unknown>, idx: number): void {
    navigator.clipboard?.writeText(JSON.stringify(spec, null, 2)).catch(() => undefined);
    setCopiedIdx(idx);
    window.setTimeout(() => setCopiedIdx(null), 1600);
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--divider)] pb-3">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-[var(--accent)]" />
          <span className="font-display text-base font-semibold text-[var(--text)]">
            Query &amp; residual copilot
          </span>
        </div>
        <span className="font-mono text-xs text-[var(--secondary)]">
          {usage.remaining} / {usage.limit} left today
        </span>
      </div>

      <div className="space-y-3">
        <div>
          <label
            htmlFor={compact ? "copilot-rec-side" : "copilot-rec-main"}
            className="block text-xs font-medium text-[var(--secondary)]"
          >
            Context recording (simulated MCAP)
          </label>
          <select
            id={compact ? "copilot-rec-side" : "copilot-rec-main"}
            value={recordingId}
            onChange={(e) => setRecordingId(e.target.value)}
            className="mt-1 w-full rounded-lg border border-[var(--divider)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)]"
          >
            {recordings.map((rec) => (
              <option key={rec.id} value={rec.id}>
                {rec.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {QUICK_PROMPTS.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => submitPrompt(q)}
              className="rounded-md border border-[var(--divider)] bg-[var(--surface-2)] px-2.5 py-1.5 text-left text-xs text-[var(--text)] hover:border-[var(--accent)] cursor-pointer"
            >
              {q}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitPrompt(prompt);
          }}
          className="flex flex-col gap-2 sm:flex-row"
        >
          <label htmlFor={compact ? "copilot-input-side" : "copilot-input-main"} className="sr-only">
            Ask SensorLake copilot
          </label>
          <input
            id={compact ? "copilot-input-side" : "copilot-input-main"}
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Describe a query window or ask about an alignment residual..."
            className="min-h-[44px] flex-1 rounded-lg border border-[var(--divider)] bg-[var(--surface)] px-3.5 text-sm text-[var(--text)]"
          />
          <MotionButton type="submit" disabled={loading || !prompt.trim()} icon={<Send className="h-3.5 w-3.5" />}>
            {loading ? "Thinking..." : "Ask"}
          </MotionButton>
        </form>

        {isGuest && turnstileSiteKey ? (
          <TurnstileField siteKey={turnstileSiteKey} onToken={setTurnstileToken} />
        ) : null}

        {error ? (
          <div
            role="alert"
            className="rounded-lg border border-[var(--danger)] bg-[var(--surface)] p-3 text-sm text-[var(--danger)]"
          >
            {error}
          </div>
        ) : null}
      </div>

      <div className="space-y-4">
        {replies.length === 0 ? (
          <p className="rounded-lg border border-dashed border-[var(--divider)] p-4 text-sm text-[var(--secondary)]">
            Ask for a JSON query spec (for example, &ldquo;1.0 s window at 20 Hz starting at 24 s&rdquo;)
            or ask why a topic shows clock skew or missing rows. Every answer cites a measured run.
          </p>
        ) : (
          replies.map((reply, idx) => (
            <article
              key={`${reply.prompt}-${idx}`}
              className="rounded-xl border border-[var(--divider)] bg-[var(--surface)] p-4"
            >
              <p className="text-xs font-medium text-[var(--secondary)]">{reply.prompt}</p>
              <p className="mt-2 text-sm leading-relaxed text-[var(--text)]">{reply.answer}</p>
              {reply.usedStub ? (
                <p className="mt-2 text-xs text-[var(--secondary)]">
                  Grounded local response (OpenAI key not configured in this environment).
                </p>
              ) : null}

              {reply.querySpec ? (
                <div className="mt-3 rounded-lg border border-[var(--divider)] bg-[var(--surface-2)] p-3">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs text-[var(--secondary)]">query.json</span>
                    <button
                      type="button"
                      onClick={() => copySpec(reply.querySpec!, idx)}
                      className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-[var(--text)] hover:bg-[var(--surface)] cursor-pointer"
                    >
                      {copiedIdx === idx ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      {copiedIdx === idx ? "Copied" : "Copy spec"}
                    </button>
                  </div>
                  <pre
                    tabIndex={0}
                    className="mt-2 overflow-x-auto font-mono text-xs text-[var(--text)]"
                  >
                    {JSON.stringify(reply.querySpec, null, 2)}
                  </pre>
                </div>
              ) : null}

              {reply.citations.length > 0 ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  {reply.citations.map((cite) => (
                    <Link
                      key={cite.href + cite.label}
                      href={cite.href}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[var(--divider)] bg-[var(--surface-2)] px-2.5 py-1 text-xs text-[var(--text)] hover:border-[var(--accent)]"
                    >
                      <span>{cite.label}</span>
                      <ExternalLink className="h-3 w-3 text-[var(--secondary)]" />
                    </Link>
                  ))}
                </div>
              ) : null}
            </article>
          ))
        )}
      </div>
    </div>
  );
}
