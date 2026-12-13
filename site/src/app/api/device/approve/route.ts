import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getSessionContext } from "@/server/auth";
import { ensureDbReady, schema } from "@/server/db";

const approveSchema = z.object({
  userCode: z.string().trim().min(4).max(16),
});

export async function POST(request: Request): Promise<Response> {
  const session = await getSessionContext();
  if (!session) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }
  if (session.isReadOnly) {
    return NextResponse.json(
      { error: "Create an account to link the desktop app and push local runs." },
      { status: 403 },
    );
  }

  const parsed = approveSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Enter the device code shown in the desktop app." }, { status: 400 });
  }

  const db = await ensureDbReady();
  const normalized = parsed.data.userCode.toUpperCase();
  const [row] = await db
    .select()
    .from(schema.deviceCodes)
    .where(eq(schema.deviceCodes.userCode, normalized))
    .limit(1);

  if (!row) {
    return NextResponse.json({ error: "Device code not found or expired." }, { status: 404 });
  }
  if (row.expiresAt.getTime() < Date.now()) {
    return NextResponse.json({ error: "Device code has expired. Request a new code in the desktop app." }, { status: 410 });
  }

  const accessToken = `sl_dev_${crypto.randomBytes(24).toString("hex")}`;
  await db
    .update(schema.deviceCodes)
    .set({
      userId: session.userId,
      status: "approved",
      accessToken,
    })
    .where(eq(schema.deviceCodes.id, row.id));

  return NextResponse.json({ ok: true, status: "approved" });
}
