import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { ensureDbReady, schema } from "@/server/db";

function generateUserCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let partA = "";
  let partB = "";
  for (let i = 0; i < 4; i += 1) {
    partA += chars[crypto.randomInt(chars.length)];
    partB += chars[crypto.randomInt(chars.length)];
  }
  return `${partA}-${partB}`;
}

export async function POST(): Promise<Response> {
  const db = await ensureDbReady();
  const id = `dc-${crypto.randomUUID()}`;
  const userCode = generateUserCode();
  const deviceCode = crypto.randomBytes(24).toString("hex");
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

  await db.insert(schema.deviceCodes).values({
    id,
    userCode,
    deviceCode,
    status: "pending",
    expiresAt,
  });

  return NextResponse.json(
    {
      userCode,
      deviceCode,
      verificationUri: "/app/settings",
      expiresInSeconds: 600,
    },
    { status: 201 },
  );
}

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const deviceCode = url.searchParams.get("deviceCode");
  if (!deviceCode) {
    return NextResponse.json({ error: "deviceCode is required" }, { status: 400 });
  }
  const db = await ensureDbReady();
  const [row] = await db
    .select()
    .from(schema.deviceCodes)
    .where(eq(schema.deviceCodes.deviceCode, deviceCode))
    .limit(1);

  if (!row) {
    return NextResponse.json({ error: "Device code not found" }, { status: 404 });
  }
  if (row.expiresAt.getTime() < Date.now()) {
    return NextResponse.json({ status: "expired" }, { status: 410 });
  }
  return NextResponse.json({
    status: row.status,
    accessToken: row.status === "approved" ? row.accessToken : null,
  });
}
