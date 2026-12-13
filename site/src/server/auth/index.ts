import crypto from "node:crypto";
import { headers } from "next/headers";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { eq, sql } from "drizzle-orm";
import { ensureDbReady, getDb, schema } from "@/server/db";
import { loadCatalog } from "@/server/runs/data";

export const GUEST_EMAIL = "demo@sensorlake.local";
export const GUEST_PASSWORD = "sensorlake-guest-demo-password-2026";
export const GUEST_USER_ID = "user-sensorlake-guest";
export const GUEST_WORKSPACE_ID = "ws-sensorlake-guest";

const socialProviders: Record<string, { clientId: string; clientSecret: string }> = {};
if (process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET) {
  socialProviders.github = {
    clientId: process.env.GITHUB_CLIENT_ID,
    clientSecret: process.env.GITHUB_CLIENT_SECRET,
  };
}
if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
  socialProviders.google = {
    clientId: process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
  };
}

const createAuth = () => betterAuth({
  database: drizzleAdapter(getDb(), {
    provider: "pg",
    schema: {
      user: schema.user,
      session: schema.session,
      account: schema.account,
      verification: schema.verification,
    },
  }),
  secret:
    process.env.BETTER_AUTH_SECRET ??
    "sensorlake-local-dev-secret-key-at-least-32-chars",
  baseURL: process.env.BETTER_AUTH_URL ?? "http://localhost:3000",
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
  },
  socialProviders,
  user: {
    additionalFields: {
      role: {
        type: "string",
        defaultValue: "user",
      },
      isGuest: {
        type: "boolean",
        defaultValue: false,
      },
    },
  },
});

// Build workers import routes concurrently. Open the local database only on demand.
let auth: ReturnType<typeof createAuth> | undefined;

export function getAuth() {
  return (auth ??= createAuth());
}

export function getAuthProviders(): { github: boolean; google: boolean; turnstileSiteKey: string } {
  return {
    github: Boolean(process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET),
    google: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
    turnstileSiteKey: process.env.TURNSTILE_SITE_KEY ?? "",
  };
}

export async function verifyTurnstileToken(token: string | undefined): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) {
    return true;
  }
  if (!token) {
    return false;
  }
  const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ secret, response: token }),
  });
  const data = (await response.json()) as { success?: boolean };
  return Boolean(data.success);
}

export async function checkRateLimit(
  bucket: string,
  ipAddress: string,
  maxPerWindow: number,
): Promise<{ allowed: boolean; remaining: number }> {
  const db = await ensureDbReady();
  const windowKey = new Date().toISOString().slice(0, 13);
  const id = `${bucket}:${ipAddress}:${windowKey}`;

  const rows = await db
    .insert(schema.rateLimits)
    .values({
      id,
      bucket,
      ipAddress,
      windowKey,
      count: 1,
    })
    .onConflictDoUpdate({
      target: [schema.rateLimits.bucket, schema.rateLimits.ipAddress, schema.rateLimits.windowKey],
      set: {
        count: sql`${schema.rateLimits.count} + 1`,
        updatedAt: new Date(),
      },
      setWhere: sql`${schema.rateLimits.count} < ${maxPerWindow}`,
    })
    .returning({ count: schema.rateLimits.count });

  if (rows.length === 0) {
    return { allowed: false, remaining: 0 };
  }
  return { allowed: true, remaining: Math.max(0, maxPerWindow - rows[0].count) };
}

export async function seedRunsAndGuestWorkspace(): Promise<void> {
  const db = await ensureDbReady();
  const catalog = loadCatalog();

  for (const entry of catalog) {
    await db
      .insert(schema.runs)
      .values({
        id: entry.id,
        kind: entry.kind,
        feature: entry.feature,
        title: entry.title,
        subtitle: entry.subtitle,
        seed: entry.seed ?? null,
        recordingId: entry.recording_id ?? null,
        payload: entry as unknown as Record<string, unknown>,
      })
      .onConflictDoNothing();
  }

  const existingGuest = await db
    .select()
    .from(schema.user)
    .where(eq(schema.user.email, GUEST_EMAIL))
    .limit(1);

  let guestId = existingGuest[0]?.id;
  if (!guestId) {
    try {
      const created = await getAuth().api.signUpEmail({
        body: {
          email: GUEST_EMAIL,
          password: GUEST_PASSWORD,
          name: "Demo Guest",
        },
      });
      guestId = created?.user?.id;
    } catch {
      const again = await db
        .select()
        .from(schema.user)
        .where(eq(schema.user.email, GUEST_EMAIL))
        .limit(1);
      guestId = again[0]?.id;
    }
  }

  if (!guestId) {
    return;
  }

  await db
    .update(schema.user)
    .set({ isGuest: true, role: "guest", name: "Demo Guest" })
    .where(eq(schema.user.id, guestId));

  const existingWs = await db
    .select()
    .from(schema.workspaces)
    .where(eq(schema.workspaces.userId, guestId))
    .limit(1);

  const wsId = existingWs[0]?.id ?? GUEST_WORKSPACE_ID;
  if (existingWs.length === 0) {
    await db.insert(schema.workspaces).values({
      id: wsId,
      userId: guestId,
      name: "Shared Demo Workspace",
      isReadOnly: true,
    });
  }

  const existingFolders = await db
    .select()
    .from(schema.folders)
    .where(eq(schema.folders.workspaceId, wsId));

  if (existingFolders.length === 0) {
    const recFolderId = `${wsId}-f-recordings`;
    const queryFolderId = `${wsId}-f-queries`;
    const benchFolderId = `${wsId}-f-benchmarks`;

    await db.insert(schema.folders).values([
      { id: recFolderId, workspaceId: wsId, parentId: null, name: "Seeded recordings" },
      { id: queryFolderId, workspaceId: wsId, parentId: null, name: "Aligned query windows" },
      { id: benchFolderId, workspaceId: wsId, parentId: null, name: "Benchmarks" },
    ]);

    const itemRows = catalog.slice(0, 8).map((entry, idx) => ({
      id: `${wsId}-item-${idx + 1}`,
      workspaceId: wsId,
      folderId:
        entry.kind === "recording"
          ? recFolderId
          : entry.kind === "benchmark"
            ? benchFolderId
            : queryFolderId,
      runId: entry.id,
      kind: entry.kind,
      feature: entry.feature,
      name: entry.title,
      subtitle: entry.subtitle,
      starred: idx < 3,
      source: "seeded",
      metadata: entry as unknown as Record<string, unknown>,
    }));
    await db.insert(schema.items).values(itemRows);
  }
}

export async function ensureUserWorkspace(userId: string, isGuest: boolean): Promise<string> {
  const db = await ensureDbReady();
  const existing = await db
    .select()
    .from(schema.workspaces)
    .where(eq(schema.workspaces.userId, userId))
    .limit(1);

  if (existing.length > 0) {
    return existing[0].id;
  }

  if (isGuest) {
    await seedRunsAndGuestWorkspace();
    const after = await db
      .select()
      .from(schema.workspaces)
      .where(eq(schema.workspaces.userId, userId))
      .limit(1);
    if (after.length > 0) {
      return after[0].id;
    }
  }

  const wsId = `ws-${crypto.randomUUID()}`;
  await db.insert(schema.workspaces).values({
    id: wsId,
    userId,
    name: "My SensorLake Workspace",
    isReadOnly: isGuest,
  });

  const folderId = `fld-${crypto.randomUUID()}`;
  await db.insert(schema.folders).values({
    id: folderId,
    workspaceId: wsId,
    parentId: null,
    name: "Getting started",
  });

  const catalog = loadCatalog();
  const starter = [
    catalog.find((c) => c.id === "rec-seed-7-60s"),
    catalog.find((c) => c.id === "query-7-short-20hz-corrected"),
    catalog.find((c) => c.id === "bench-seed-7-60s"),
  ].filter((c): c is NonNullable<typeof c> => Boolean(c));

  await db.insert(schema.items).values(
    starter.map((entry, idx) => ({
      id: `itm-${crypto.randomUUID()}`,
      workspaceId: wsId,
      folderId,
      runId: entry.id,
      kind: entry.kind,
      feature: entry.feature,
      name: entry.title,
      subtitle: entry.subtitle,
      starred: idx === 0,
      source: "seeded",
      metadata: entry as unknown as Record<string, unknown>,
    })),
  );

  return wsId;
}

export async function resetGuestWorkspace(): Promise<void> {
  const db = await ensureDbReady();
  const guest = await db
    .select()
    .from(schema.user)
    .where(eq(schema.user.email, GUEST_EMAIL))
    .limit(1);

  if (guest.length === 0) {
    await seedRunsAndGuestWorkspace();
    return;
  }

  const wsList = await db
    .select()
    .from(schema.workspaces)
    .where(eq(schema.workspaces.userId, guest[0].id));

  for (const ws of wsList) {
    await db.delete(schema.items).where(eq(schema.items.workspaceId, ws.id));
    await db.delete(schema.folders).where(eq(schema.folders.workspaceId, ws.id));
    await db.delete(schema.workspaces).where(eq(schema.workspaces.id, ws.id));
  }

  await seedRunsAndGuestWorkspace();
}

export type SessionContext = {
  userId: string;
  name: string;
  email: string;
  isGuest: boolean;
  role: string;
  workspaceId: string;
  isReadOnly: boolean;
};

export async function getSessionContext(): Promise<SessionContext | null> {
  await ensureDbReady();
  const reqHeaders = await headers();
  const result = await getAuth().api.getSession({ headers: reqHeaders });
  if (!result?.user) {
    return null;
  }
  const db = await ensureDbReady();
  const [userRow] = await db
    .select()
    .from(schema.user)
    .where(eq(schema.user.id, result.user.id))
    .limit(1);

  const isGuest = Boolean(userRow?.isGuest || result.user.email === GUEST_EMAIL);
  const workspaceId = await ensureUserWorkspace(result.user.id, isGuest);
  return {
    userId: result.user.id,
    name: userRow?.name ?? result.user.name,
    email: result.user.email,
    isGuest,
    role: userRow?.role ?? (isGuest ? "guest" : "user"),
    workspaceId,
    isReadOnly: isGuest,
  };
}
