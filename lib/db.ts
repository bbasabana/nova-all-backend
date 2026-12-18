import fs from "node:fs";
import path from "node:path";
import * as schema from "./schema";

/** The migrations folder: next to the project (local, Vercel: /var/task). */
export const migrationsFolder = (() => {
  const a = path.join(process.cwd(), "drizzle");
  return fs.existsSync(a) ? a : path.join(__dirname, "..", "drizzle");
})();

/**
 * DATABASE_URL = postgres://… (production), or "pglite:memory" / "pglite:<folder>" for tests (a Postgres running inside Node).
 * One connection pool per server instance (kept on globalThis so hot reloads do not open new ones).
 */
type Opened = { db: import("drizzle-orm/postgres-js").PostgresJsDatabase<typeof schema>; migrate: () => Promise<void>; close: () => Promise<void> };
const g = globalThis as unknown as { __novaDb?: Promise<Opened> };

async function open(): Promise<Opened> {
  const url = process.env.DATABASE_URL ?? "";
  if (!url) throw new Error("DATABASE_URL manque dans les variables d'environnement");
  if (url.startsWith("pglite:")) {
    const { PGlite } = await import("@electric-sql/pglite");
    const { drizzle } = await import("drizzle-orm/pglite");
    const { migrate } = await import("drizzle-orm/pglite/migrator");
    const where = url.slice(7);
    const client = new PGlite(where === "memory" ? undefined : where);
    const db = drizzle(client, { schema });
    return { db: db as unknown as Opened["db"], migrate: () => migrate(db, { migrationsFolder }), close: () => client.close() };
  }
  const { default: postgres } = await import("postgres");
  const { drizzle } = await import("drizzle-orm/postgres-js");
  const { migrate } = await import("drizzle-orm/postgres-js/migrator");
  const ssl = process.env.DATABASE_SSL === "true" ? "require" : undefined;
  const client = postgres(url, {
    max: Number(process.env.DATABASE_POOL ?? (process.env.VERCEL ? 3 : 10)),
    ssl,
    prepare: process.env.DATABASE_PREPARE !== "false",
    idle_timeout: 20,
    connect_timeout: 10,
  });
  const db = drizzle(client, { schema });
  return { db, migrate: () => migrate(db, { migrationsFolder }), close: () => client.end() };
}

export function database(): Promise<Opened> {
  g.__novaDb ??= open().catch((e) => { g.__novaDb = undefined; throw e; });
  return g.__novaDb;
}

export async function getDb() { return (await database()).db; }
export { schema };
