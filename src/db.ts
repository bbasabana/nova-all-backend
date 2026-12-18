import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as schema from "./schema.js";

const here = path.dirname(fileURLToPath(import.meta.url));
/** A folder of the project (drizzle/, public/), next to src/ or in the current folder (Vercel). */
export function projectDir(name: string): string {
  const a = path.join(here, "..", name);
  return fs.existsSync(a) ? a : path.join(process.cwd(), name);
}
export const migrationsFolder = projectDir("drizzle");

/**
 * DATABASE_URL = postgres://… (production), or "pglite:memory" / "pglite:<folder>" for tests (a Postgres that runs inside Node).
 */
async function open() {
  const url = process.env.DATABASE_URL ?? "";
  if (!url) throw new Error("DATABASE_URL manque (voir .env.example)");
  if (url.startsWith("pglite:")) {
    const { PGlite } = await import("@electric-sql/pglite");
    const { drizzle } = await import("drizzle-orm/pglite");
    const { migrate } = await import("drizzle-orm/pglite/migrator");
    const where = url.slice(7);
    const client = new PGlite(where === "memory" ? undefined : where);
    const db = drizzle(client, { schema });
    return { db, migrate: () => migrate(db, { migrationsFolder }), close: () => client.close() };
  }
  const { default: postgres } = await import("postgres");
  const { drizzle } = await import("drizzle-orm/postgres-js");
  const { migrate } = await import("drizzle-orm/postgres-js/migrator");
  const ssl = process.env.DATABASE_SSL === "true" ? "require" : undefined;
  // on Vercel each function instance keeps few connections; DATABASE_PREPARE=false behind a pooler (PgBouncer, Neon, Supabase…)
  const client = postgres(url, { max: Number(process.env.DATABASE_POOL ?? (process.env.VERCEL ? 3 : 10)), ssl, prepare: process.env.DATABASE_PREPARE !== "false", idle_timeout: 20 });
  const db = drizzle(client, { schema });
  return { db, migrate: () => migrate(db, { migrationsFolder }), close: () => client.end() };
}

const opened = await open();
// one type for both drivers: the queries are the same
export const db = opened.db as unknown as import("drizzle-orm/postgres-js").PostgresJsDatabase<typeof schema>;
export const migrate = opened.migrate;
export const closeDb = opened.close;
export { schema };
