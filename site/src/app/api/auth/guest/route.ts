import { NextResponse } from "next/server";
import {
  getAuth,
  checkRateLimit,
  GUEST_EMAIL,
  GUEST_PASSWORD,
  seedRunsAndGuestWorkspace,
} from "@/server/auth";

export async function POST(request: Request): Promise<Response> {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "127.0.0.1";
  const rate = await checkRateLimit("guest-signin", ip, 60);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many demo sign-in attempts from this address. Please wait a bit." },
      { status: 429 },
    );
  }

  await seedRunsAndGuestWorkspace();

  const res = await getAuth().api.signInEmail({
    body: {
      email: GUEST_EMAIL,
      password: GUEST_PASSWORD,
    },
    asResponse: true,
  });

  if (!res.ok) {
    return NextResponse.json({ error: "Demo sign-in unavailable right now." }, { status: 500 });
  }

  const out = NextResponse.json({ ok: true, email: GUEST_EMAIL });
  const setCookie = res.headers.get("set-cookie");
  if (setCookie) {
    out.headers.set("set-cookie", setCookie);
  }
  return out;
}
