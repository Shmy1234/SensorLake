import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getSessionContext } from "@/server/auth";
import { ensureDbReady, schema } from "@/server/db";

const patchSchema = z.object({
  target: z.enum(["item", "folder"]).default("item"),
  name: z.string().trim().min(1).max(120).optional(),
  starred: z.boolean().optional(),
  folderId: z.string().nullable().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await getSessionContext();
  if (!session) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }
  if (session.isReadOnly) {
    return NextResponse.json(
      { error: "The guest demo workspace is read-only." },
      { status: 403 },
    );
  }

  const { id } = await context.params;
  const parsed = patchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid update payload" }, { status: 400 });
  }

  const db = await ensureDbReady();
  const data = parsed.data;

  if (data.target === "folder") {
    if (data.folderId) {
    const targetFolder = await db
      .select({ id: schema.folders.id })
      .from(schema.folders)
      .where(
        and(
          eq(schema.folders.id, data.folderId),
          eq(schema.folders.workspaceId, session.workspaceId),
        ),
      )
      .limit(1);
    if (targetFolder.length === 0) {
      return NextResponse.json({ error: "Target folder not found in workspace" }, { status: 400 });
    }
  }

  const [updated] = await db
      .update(schema.folders)
      .set({
        ...(data.name !== undefined ? { name: data.name } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(schema.folders.id, id), eq(schema.folders.workspaceId, session.workspaceId)))
      .returning();
    if (!updated) {
      return NextResponse.json({ error: "Folder not found" }, { status: 404 });
    }
    return NextResponse.json({ folder: updated });
  }

  if (data.folderId) {
    const targetFolder = await db
      .select({ id: schema.folders.id })
      .from(schema.folders)
      .where(
        and(
          eq(schema.folders.id, data.folderId),
          eq(schema.folders.workspaceId, session.workspaceId),
        ),
      )
      .limit(1);
    if (targetFolder.length === 0) {
      return NextResponse.json({ error: "Target folder not found in workspace" }, { status: 400 });
    }
  }

  const [updated] = await db
    .update(schema.items)
    .set({
      ...(data.name !== undefined ? { name: data.name } : {}),
      ...(data.starred !== undefined ? { starred: data.starred } : {}),
      ...(data.folderId !== undefined ? { folderId: data.folderId } : {}),
      updatedAt: new Date(),
    })
    .where(and(eq(schema.items.id, id), eq(schema.items.workspaceId, session.workspaceId)))
    .returning();

  if (!updated) {
    return NextResponse.json({ error: "Item not found" }, { status: 404 });
  }
  return NextResponse.json({ item: updated });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await getSessionContext();
  if (!session) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }
  if (session.isReadOnly) {
    return NextResponse.json(
      { error: "The guest demo workspace is read-only." },
      { status: 403 },
    );
  }

  const { id } = await context.params;
  const url = new URL(request.url);
  const target = url.searchParams.get("target") ?? "item";
  const db = await ensureDbReady();

  if (target === "folder") {
    const [existingFolder] = await db
      .select()
      .from(schema.folders)
      .where(and(eq(schema.folders.id, id), eq(schema.folders.workspaceId, session.workspaceId)))
      .limit(1);
    if (!existingFolder) {
      return NextResponse.json({ error: "Folder not found" }, { status: 404 });
    }
    await db
      .update(schema.folders)
      .set({ parentId: existingFolder.parentId, updatedAt: new Date() })
      .where(
        and(
          eq(schema.folders.parentId, id),
          eq(schema.folders.workspaceId, session.workspaceId),
        ),
      );
    await db
      .delete(schema.folders)
      .where(and(eq(schema.folders.id, id), eq(schema.folders.workspaceId, session.workspaceId)));
    return NextResponse.json({ ok: true });
  }

  const [deleted] = await db
    .delete(schema.items)
    .where(and(eq(schema.items.id, id), eq(schema.items.workspaceId, session.workspaceId)))
    .returning();
  return NextResponse.json({ ok: true, deleted });
}
