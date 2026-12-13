import { NextResponse } from "next/server";
import { checkRateLimit, verifyTurnstileToken } from "@/server/auth";

export async function POST(request: Request): Promise<Response> {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "127.0.0.1";
  const rate = await checkRateLimit("signup", ip, 30);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many sign-up attempts from this address. Try again later." },
      { status: 429 },
    );
  }
  const body = (await request.json().catch(() => ({}))) as { turnstileToken?: string };
  const valid = await verifyTurnstileToken(body.turnstileToken);
  if (!valid) {
    return NextResponse.json(
      { error: "Verification check failed. Please complete the challenge and try again." },
      { status: 400 },
    );
  }
  return NextResponse.json({ ok: true });
}
