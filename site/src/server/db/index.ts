import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { neon } from "@neondatabase/serverless";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-http";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { drizzle as drizzlePostgres } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

type AppDb = ReturnType<typeof drizzlePglite<typeof schema>>;

const globalStore = globalThis as unknown as {
  __sensorlakeDb?: AppDb;
  __sensorlakeReady?: Promise<void>;
  __sensorlakePglite?: PGlite;
};

function readInitialSql(): string {
  const candidates = [
    path.join(process.cwd(), "drizzle", "0000_initial.sql"),
    path.join(process.cwd(), "site", "drizzle", "0000_initial.sql"),
  ];
  for (const file of candidates) {
    if (fs.existsSync(file)) {
      return fs.readFileSync(file, "utf8");
    }
  }
  throw new Error("initial migration SQL not found");
}

function createConnection(): { db: AppDb; ready: Promise<void> } {
  const url = process.env.DATABASE_URL ?? "pglite://./.local/sensorlake_dev";

  if (url.includes("neon.tech")) {
    const client = neon(url);
    const db = drizzleNeon(client, { schema }) as unknown as AppDb;
    return { db, ready: Promise.resolve() };
  }

  if (url.startsWith("postgres://") || url.startsWith("postgresql://")) {
    const client = postgres(url, { max: 5, prepare: false });
    const db = drizzlePostgres(client, { schema }) as unknown as AppDb;
    const ready = (async () => {
      const statements = readInitialSql()
        .split(";\n\n")
        .map((s) => s.trim())
        .filter(Boolean);
      for (const stmt of statements) {
        await client.unsafe(stmt);
      }
    })();
    return { db, ready };
  }

  const targetDir = url.startsWith("pglite://")
    ? path.resolve(process.cwd(), url.replace("pglite://", ""))
    : path.resolve(process.cwd(), ".local", "sensorlake_dev");
  fs.mkdirSync(targetDir, { recursive: true });
  const pg = new PGlite(targetDir);
  globalStore.__sensorlakePglite = pg;
  const db = drizzlePglite(pg, { schema });
  const ready = (async () => {
    await pg.waitReady;
    await pg.exec(readInitialSql());
  })();
  return { db, ready };
}

export function getDb(): AppDb {
  if (!globalStore.__sensorlakeDb) {
    const conn = createConnection();
    globalStore.__sensorlakeDb = conn.db;
    globalStore.__sensorlakeReady = conn.ready;
  }
  return globalStore.__sensorlakeDb;
}

export async function ensureDbReady(): Promise<AppDb> {
  const db = getDb();
  if (globalStore.__sensorlakeReady) {
    await globalStore.__sensorlakeReady;
  }
  return db;
}

export { schema };
