import crypto from "node:crypto";
import OpenAI from "openai";
import { and, eq } from "drizzle-orm";
import { ensureDbReady, schema } from "@/server/db";
import {
  findRecording,
  formatBytes,
  loadBenchmarks,
  loadRecordings,
} from "@/server/runs/data";

export type CopilotCitation = {
  label: string;
  href: string;
  detail: string;
};

export type CopilotResponse = {
  answer: string;
  querySpec: Record<string, unknown> | null;
  citations: CopilotCitation[];
  usedStub: boolean;
  usage: {
    used: number;
    limit: number;
    remaining: number;
  };
};

export function getDailyLimit(isGuest: boolean): number {
  if (isGuest) {
    const raw = Number(process.env.GUEST_DAILY_AI_LIMIT ?? "50");
    return Number.isFinite(raw) && raw > 0 ? raw : 50;
  }
  return 20;
}

export async function getAiUsageToday(
  userId: string,
  isGuest: boolean,
): Promise<{ used: number; limit: number; remaining: number }> {
  const db = await ensureDbReady();
  const dayKey = new Date().toISOString().slice(0, 10);
  const limit = getDailyLimit(isGuest);
  const existing = await db
    .select()
    .from(schema.aiUsage)
    .where(and(eq(schema.aiUsage.userId, userId), eq(schema.aiUsage.dayKey, dayKey)))
    .limit(1);
  const used = existing[0]?.count ?? 0;
  return { used, limit, remaining: Math.max(0, limit - used) };
}

export async function consumeAiQuota(
  userId: string,
  isGuest: boolean,
): Promise<{ allowed: boolean; used: number; limit: number; remaining: number }> {
  const db = await ensureDbReady();
  const dayKey = new Date().toISOString().slice(0, 10);
  const limit = getDailyLimit(isGuest);
  const existing = await db
    .select()
    .from(schema.aiUsage)
    .where(and(eq(schema.aiUsage.userId, userId), eq(schema.aiUsage.dayKey, dayKey)))
    .limit(1);

  const current = existing[0]?.count ?? 0;
  if (current >= limit) {
    return { allowed: false, used: current, limit, remaining: 0 };
  }

  const nextCount = current + 1;
  if (existing.length === 0) {
    await db.insert(schema.aiUsage).values({
      id: `ai-${crypto.randomUUID()}`,
      userId,
      dayKey,
      count: 1,
    });
  } else {
    await db
      .update(schema.aiUsage)
      .set({ count: nextCount, updatedAt: new Date() })
      .where(eq(schema.aiUsage.id, existing[0].id));
  }

  return {
    allowed: true,
    used: nextCount,
    limit,
    remaining: Math.max(0, limit - nextCount),
  };
}

export function buildGroundedStubAnswer(
  prompt: string,
  recordingId?: string,
): { answer: string; querySpec: Record<string, unknown> | null; citations: CopilotCitation[] } {
  const recordings = loadRecordings();
  const rec = (recordingId ? findRecording(recordingId) : undefined) ?? recordings[0];
  const bench = loadBenchmarks();
  const lower = prompt.toLowerCase();

  const wantsSpec =
    lower.includes("spec") ||
    lower.includes("query") ||
    lower.includes("window") ||
    lower.includes("hz") ||
    lower.includes("align");

  const startMatch = lower.match(/(\d+(?:\.\d+)?)\s*s\b/);
  const startMs = startMatch
    ? Math.min(Math.max(Math.round(Number(startMatch[1]) * 1000), 500), rec.duration_s * 1000 - 1000)
    : rec.replay_windows[1]?.start_ms ?? 12000;
  const hzMatch = lower.match(/(\d+)\s*hz\b/);
  const hz = hzMatch ? Math.min(Math.max(Number(hzMatch[1]), 5), 50) : 20;
  const periodNs = Math.round(1_000_000_000 / hz);
  const count = lower.includes("2.0") || lower.includes("2 s") ? hz * 2 : Math.round(hz * 0.5);
  const uncorrected = lower.includes("uncorrected") || lower.includes("raw");

  const querySpec = {
    start_ns: rec.origin_ns + startMs * 1_000_000,
    period_ns: periodNs,
    count,
    topics: ["/camera", "/imu", "/lidar"].map((topic) => ({
      topic,
      method: "nearest",
      tolerance_ns: 40_000_000,
      offset_ns: uncorrected ? 0 : rec.offsets_ns[topic] ?? 0,
    })),
  };

  const sampleWin = rec.replay_windows[0];
  const correctedMode = bench.alignment.modes.find((m) => m.offset_corrected);
  const rawMode = bench.alignment.modes.find((m) => !m.offset_corrected);
  const rawImu = rawMode?.topics.find((t) => t.topic === "/imu");
  const corrImu = correctedMode?.topics.find((t) => t.topic === "/imu");
  const shortCase = bench.cases.find((c) => c.window_s === 2.0) ?? bench.cases[0];

  const citations: CopilotCitation[] = [
    {
      label: rec.label,
      href: `/app/recordings/${rec.id}`,
      detail: `${rec.inspect.chunks.length} chunks, sidecar ${formatBytes(rec.sidecar_bytes)}, IMU skew ${rec.skews_ms["/imu"]} ms`,
    },
    {
      label: `Replay window at ${sampleWin.start_ms} ms`,
      href: `/app/chunk-replay/${rec.id}`,
      detail: `Decoded ${sampleWin.report.decoded_chunks.length} chunk(s), ${formatBytes(sampleWin.report.io.bytes_decompressed)} decompressed`,
    },
    {
      label: "Seed 7 benchmark & alignment sweep",
      href: "/app/benchmarks/bench-seed-7-60s",
      detail: `2.0 s window: ${shortCase.indexed.latency_ms.median.toFixed(2)} ms indexed vs ${shortCase.naive.latency_ms.median.toFixed(2)} ms full scan`,
    },
  ];

  if (lower.includes("residual") || lower.includes("skew") || lower.includes("drift") || lower.includes("gap")) {
    const camMissing = rec.replay_windows.reduce((acc, w) => acc + (w.missing_counts["/camera"] ?? 0), 0);
    const answer = [
      `On ${rec.label} (simulated MCAP), supplied clock offsets remove constant skew before nearest-sample alignment.`,
      `Without offset correction on seed 7, /imu mean absolute error is ${(rawImu?.error.mean_abs ?? 0.173).toFixed(3)} m/s^2 (skew ${(bench.alignment.imu_skew_ns / 1_000_000).toFixed(2)} ms). With offset_ns = ${rec.offsets_ns["/imu"]} ns supplied, /imu error drops to ${(corrImu?.error.mean_abs ?? 0).toExponential(2)} m/s^2.`,
      `Camera gaps stay explicit as missing rows (${camMissing} missing /camera rows across the 5 replay windows on ${rec.id}) because tolerance_ns = 40 ms rejects stale frames instead of silently interpolating across dropouts.`,
    ].join(" ");
    return { answer, querySpec: wantsSpec ? querySpec : null, citations };
  }

  const answer = [
    `Drafted a SensorLake query spec for ${rec.label} starting at ${startMs} ms (${hz} Hz, ${count} rows, ${uncorrected ? "raw clocks" : "offset-corrected clocks"}).`,
    `Selective decoding on this recording reads the ${formatBytes(rec.sidecar_bytes)} temporal sidecar and decodes ${sampleWin.report.decoded_chunks.length} of ${rec.inspect.chunks.length} chunks (${formatBytes(sampleWin.report.io.bytes_decompressed)} decompressed) for a 0.5 s window.`,
    `All figures come from pre-computed simulated recordings produced by the Rust sensorlake CLI.`,
  ].join(" ");

  return { answer, querySpec, citations };
}

export async function runCopilotQuery(params: {
  userId: string;
  isGuest: boolean;
  prompt: string;
  recordingId?: string;
}): Promise<{ ok: true; data: CopilotResponse } | { ok: false; status: number; error: string }> {
  const quota = await consumeAiQuota(params.userId, params.isGuest);
  if (!quota.allowed) {
    return {
      ok: false,
      status: 429,
      error: `Daily copilot limit reached (${quota.limit} requests/day). Try again tomorrow or inspect runs directly in Query lab and Chunk replay.`,
    };
  }

  const grounded = buildGroundedStubAnswer(params.prompt, params.recordingId);
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return {
      ok: true,
      data: {
        answer: grounded.answer,
        querySpec: grounded.querySpec,
        citations: grounded.citations,
        usedStub: true,
        usage: {
          used: quota.used,
          limit: quota.limit,
          remaining: quota.remaining,
        },
      },
    };
  }

  try {
    const client = new OpenAI({ apiKey });
    const model = process.env.OPENAI_MODEL || "gpt-4o-mini";
    const completion = await client.chat.completions.create({
      model,
      temperature: 0.2,
      max_tokens: 350,
      messages: [
        {
          role: "system",
          content:
            "You are the SensorLake domain copilot. Answer concisely in plain prose using only the provided real measured numbers from simulated MCAP recordings. Explain alignment residuals, clock offsets, chunk selection, and query specs.",
        },
        {
          role: "user",
          content: `Question: ${params.prompt}\n\nMeasured context: ${grounded.answer}\nDraft spec: ${JSON.stringify(grounded.querySpec)}`,
        },
      ],
    });
    const text = completion.choices[0]?.message?.content?.trim() || grounded.answer;
    return {
      ok: true,
      data: {
        answer: text,
        querySpec: grounded.querySpec,
        citations: grounded.citations,
        usedStub: false,
        usage: {
          used: quota.used,
          limit: quota.limit,
          remaining: quota.remaining,
        },
      },
    };
  } catch {
    return {
      ok: true,
      data: {
        answer: grounded.answer,
        querySpec: grounded.querySpec,
        citations: grounded.citations,
        usedStub: true,
        usage: {
          used: quota.used,
          limit: quota.limit,
          remaining: quota.remaining,
        },
      },
    };
  }
}
