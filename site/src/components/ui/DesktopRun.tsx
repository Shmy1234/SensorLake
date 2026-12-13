import { and, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { getSessionContext } from "@/server/auth";
import { ensureDbReady, schema } from "@/server/db";

export async function DesktopRun({ runId, feature }: { runId: string; feature: string }) {
  const session = await getSessionContext();
  if (!session) notFound();
  const db = await ensureDbReady();
  const { items } = schema;
  const [run] = await db.select().from(items).where(and(
    eq(items.workspaceId, session.workspaceId),
    eq(items.feature, feature),
    eq(items.source, "desktop"),
    eq(items.runId, runId),
  )).limit(1);
  if (!run) notFound();

  return (
    <article className="space-y-4">
      <p className="text-sm text-[var(--secondary)]">SensorLake Desktop</p>
      <h1 className="font-display text-3xl font-semibold">{run.name}</h1>
      <p>{run.subtitle}</p>
      <pre className="overflow-auto rounded-xl bg-[var(--surface)] p-4 text-sm">
        {JSON.stringify(run.metadata, null, 2)}
      </pre>
    </article>
  );
}
