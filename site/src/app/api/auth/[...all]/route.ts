import { NextResponse } from "next/server";
import { toNextJsHandler } from "better-auth/next-js";
import { getAuth, checkRateLimit, verifyTurnstileToken } from "@/server/auth";
import { ensureDbReady } from "@/server/db";

export async function GET(request: Request): Promise<Response> {
  await ensureDbReady();
  return toNextJsHandler(getAuth()).GET(request);
}

export async function POST(request: Request): Promise<Response> {
  await ensureDbReady();
  const url = new URL(request.url);
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "127.0.0.1";

  if (url.pathname.endsWith("/sign-in/email")) {
    const rate = await checkRateLimit("auth-signin", ip, 60);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many sign-in attempts from this address. Please wait." },
        { status: 429 },
      );
    }
  }

  if (url.pathname.endsWith("/sign-up/email")) {
    const rate = await checkRateLimit("auth-signup", ip, 30);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many sign-up attempts from this address. Try again later." },
        { status: 429 },
      );
    }
    const token = request.headers.get("x-turnstile-token") ?? undefined;
    const valid = await verifyTurnstileToken(token);
    if (!valid) {
      return NextResponse.json(
        { error: "Verification check failed. Complete the challenge and try again." },
        { status: 400 },
      );
    }
  }

  return toNextJsHandler(getAuth()).POST(request);
}
