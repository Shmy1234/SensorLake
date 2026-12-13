import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { ensureUserWorkspace } from "@/server/auth";
import { ensureDbReady, schema } from "@/server/db";

const pushSchema = z.object({
  name: z.string().trim().min(1).max(120),
  subtitle: z.string().trim().max(240).default("Pushed from SensorLake Desktop"),
  feature: z.enum(["recordings", "query-lab", "chunk-replay", "benchmarks"]).default("recordings"),
  kind: z.enum(["recording", "query", "benchmark"]).default("recording"),
  runId: z.string().trim().min(1).max(120),
  metadata: z.record(z.unknown()).default({}),
});

export async function POST(request: Request): Promise<Response> {
  const authHeader = request.headers.get("authorization") ?? "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!token) {
    return NextResponse.json({ error: "Missing device access token" }, { status: 401 });
  }

  const db = await ensureDbReady();
  const [codeRow] = await db
    .select()
    .from(schema.deviceCodes)
    .where(eq(schema.deviceCodes.accessToken, token))
    .limit(1);

  if (!codeRow || !codeRow.userId || codeRow.status !== "approved") {
    return NextResponse.json({ error: "Invalid or revoked desktop token" }, { status: 401 });
  }

  const parsed = pushSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid push payload" }, { status: 400 });
  }

  const workspaceId = await ensureUserWorkspace(codeRow.userId, false);
  const id = `itm-${crypto.randomUUID()}`;
  const [created] = await db
    .insert(schema.items)
    .values({
      id,
      workspaceId,
      folderId: null,
      runId: parsed.data.runId,
      kind: parsed.data.kind,
      feature: parsed.data.feature,
      name: parsed.data.name,
      subtitle: parsed.data.subtitle,
      starred: false,
      source: "desktop",
      metadata: parsed.data.metadata,
    })
    .returning();

  return NextResponse.json({ ok: true, item: created }, { status: 201 });
}
