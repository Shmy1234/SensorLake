import { NextResponse } from "next/server";
import { resetGuestWorkspace } from "@/server/auth";

async function reset() {
  await resetGuestWorkspace();
  return NextResponse.json({ ok: true, resetAt: new Date().toISOString() });
}

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return reset();
}

export const POST = GET;
