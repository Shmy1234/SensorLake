import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getSessionContext } from "@/server/auth";
import { ensureDbReady, schema } from "@/server/db";
import { loadCatalog } from "@/server/runs/data";

const createSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create-folder"),
    name: z.string().trim().min(1).max(80),
    parentId: z.string().nullable().optional(),
  }),
  z.object({
    action: z.literal("save-run"),
    runId: z.string().min(1),
    name: z.string().trim().min(1).max(120).optional(),
    folderId: z.string().nullable().optional(),
  }),
  z.object({
    action: z.literal("restore-item"),
    item: z.object({
      id: z.string().min(1),
      folderId: z.string().nullable(),
      runId: z.string().min(1),
      kind: z.string().min(1),
      feature: z.string().min(1),
      name: z.string().min(1),
      subtitle: z.string(),
      starred: z.boolean(),
      source: z.string(),
      metadata: z.record(z.unknown()),
    }),
  }),
]);

export async function GET(): Promise<Response> {
  const session = await getSessionContext();
  if (!session) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }
  const db = await ensureDbReady();
  const folderRows = await db
    .select()
    .from(schema.folders)
    .where(eq(schema.folders.workspaceId, session.workspaceId))
    .orderBy(schema.folders.name);

  const itemRows = await db
    .select()
    .from(schema.items)
    .where(eq(schema.items.workspaceId, session.workspaceId))
    .orderBy(desc(schema.items.lastOpenedAt));

  return NextResponse.json({
    workspaceId: session.workspaceId,
    isReadOnly: session.isReadOnly,
    folders: folderRows,
    items: itemRows,
    recent: itemRows.slice(0, 6),
  });
}

export async function POST(request: Request): Promise<Response> {
  const session = await getSessionContext();
  if (!session) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }
  if (session.isReadOnly) {
    return NextResponse.json(
      { error: "The guest demo workspace is read-only. Create a free account to organize runs." },
      { status: 403 },
    );
  }

  const parsed = createSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid library request" }, { status: 400 });
  }

  const db = await ensureDbReady();
  const data = parsed.data;
  const workspaceId = session.workspaceId;

  async function folderBelongsToWorkspace(folderId: string | null | undefined): Promise<boolean> {
    if (!folderId) {
      return true;
    }
    const found = await db
      .select({ id: schema.folders.id })
      .from(schema.folders)
      .where(and(eq(schema.folders.id, folderId), eq(schema.folders.workspaceId, workspaceId)))
      .limit(1);
    return found.length > 0;
  }

  if (data.action === "create-folder") {
    if (!(await folderBelongsToWorkspace(data.parentId))) {
      return NextResponse.json({ error: "Parent folder not found in workspace" }, { status: 400 });
    }
    const id = `fld-${crypto.randomUUID()}`;
    const [created] = await db
      .insert(schema.folders)
      .values({
        id,
        workspaceId: session.workspaceId,
        parentId: data.parentId ?? null,
        name: data.name,
      })
      .returning();
    return NextResponse.json({ folder: created }, { status: 201 });
  }

  if (data.action === "restore-item") {
    const safeFolderId = (await folderBelongsToWorkspace(data.item.folderId))
      ? data.item.folderId
      : null;
    const [restored] = await db
      .insert(schema.items)
      .values({
        ...data.item,
        folderId: safeFolderId,
        workspaceId: session.workspaceId,
      })
      .onConflictDoNothing()
      .returning();
    return NextResponse.json({ item: restored ?? data.item }, { status: 201 });
  }

  if (!(await folderBelongsToWorkspace(data.folderId))) {
    return NextResponse.json({ error: "Target folder not found in workspace" }, { status: 400 });
  }

  const entry = loadCatalog().find((c) => c.id === data.runId);
  if (!entry) {
    return NextResponse.json({ error: "Run not found in catalog" }, { status: 404 });
  }

  const id = `itm-${crypto.randomUUID()}`;
  const [created] = await db
    .insert(schema.items)
    .values({
      id,
      workspaceId: session.workspaceId,
      folderId: data.folderId ?? null,
      runId: entry.id,
      kind: entry.kind,
      feature: entry.feature,
      name: data.name ?? entry.title,
      subtitle: entry.subtitle,
      starred: false,
      source: "seeded",
      metadata: entry as unknown as Record<string, unknown>,
    })
    .returning();

  return NextResponse.json({ item: created }, { status: 201 });
}
