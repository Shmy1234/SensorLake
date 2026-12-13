import { NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimit, getSessionContext, verifyTurnstileToken } from "@/server/auth";
import { getAiUsageToday, runCopilotQuery } from "@/server/ai/copilot";

const askSchema = z.object({
  prompt: z.string().trim().min(2).max(1200),
  recordingId: z.string().optional(),
  turnstileToken: z.string().optional(),
});

export async function GET(): Promise<Response> {
  const session = await getSessionContext();
  if (!session) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }
  const usage = await getAiUsageToday(session.userId, session.isGuest);
  return NextResponse.json({
    usage,
    configured: Boolean(process.env.OPENAI_API_KEY),
    model: process.env.OPENAI_MODEL || "gpt-4o-mini",
  });
}

export async function POST(request: Request): Promise<Response> {
  const session = await getSessionContext();
  if (!session) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "127.0.0.1";
  const rate = await checkRateLimit("ai-ask", ip, 120);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many AI requests from this address. Pause briefly and try again." },
      { status: 429 },
    );
  }

  const parsed = askSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Enter a question about a recording, query spec, or residual." }, { status: 400 });
  }

  if (session.isGuest) {
    const valid = await verifyTurnstileToken(parsed.data.turnstileToken);
    if (!valid) {
      return NextResponse.json({ error: "Verification check required for guest AI." }, { status: 400 });
    }
  }

  const result = await runCopilotQuery({
    userId: session.userId,
    isGuest: session.isGuest,
    prompt: parsed.data.prompt,
    recordingId: parsed.data.recordingId,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json(result.data);
}
