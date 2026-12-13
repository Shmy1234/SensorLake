import { desc, eq } from "drizzle-orm";
import { LibraryBrowser } from "@/components/library/LibraryBrowser";
import { getSessionContext } from "@/server/auth";
import { ensureDbReady, schema } from "@/server/db";
import { loadCatalog } from "@/server/runs/data";

export default async function LibraryFolderPage({
  params,
}: {
  params: Promise<{ folderId: string }>;
}) {
  const session = await getSessionContext();
  if (!session) {
    return null;
  }

  const { folderId } = await params;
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

  const catalog = loadCatalog().map((c) => ({
    id: c.id,
    title: c.title,
    subtitle: c.subtitle,
    feature: c.feature,
  }));

  return (
    <LibraryBrowser
      initialFolders={folderRows}
      initialItems={itemRows}
      isReadOnly={session.isReadOnly}
      activeFolderId={folderId}
      catalog={catalog}
    />
  );
}
