import { NextResponse } from "next/server";
import { resetGuestWorkspace } from "@/server/auth";

export async function POST(request: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  await resetGuestWorkspace();
  return NextResponse.json({ ok: true });
}
