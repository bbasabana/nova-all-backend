import { getDb } from "./db";
import { connectionLost, ready } from "./init";
import { readAccess } from "./security";
import { eq } from "drizzle-orm";
import { schema } from "./db";

export type Who = { sub: string; role: string; email: string };
type Status = 400 | 401 | 403 | 404 | 409 | 413 | 429 | 500 | 503;

export function fail(status: Status, error: string, message: string) {
  return Response.json({ error, message }, { status });
}

export function ip(req: Request): string {
  return (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || req.headers.get("x-real-ip") || "local";
}

/** Country and city of the caller (Vercel adds them; elsewhere unknown). */
export function place(req: Request): { country: string | null; city: string | null } {
  const c = req.headers.get("x-vercel-ip-country"), city = req.headers.get("x-vercel-ip-city");
  let ci: string | null = null;
  try { ci = city ? decodeURIComponent(city) : null; } catch { ci = city; }
  return { country: c ? c.slice(0, 2).toUpperCase() : null, city: ci ? ci.slice(0, 60) : null };
}

export async function body<T>(req: Request): Promise<T | null> {
  try { return await req.json() as T; } catch { return null; }
}

/**
 * Every route goes through here: the database is ready (tables, default admin), the caller is checked
 * when a role is asked, and any crash becomes a clean French message.
 */
export function route(role: "public" | "user" | "admin", fn: (req: Request, ctx: { db: Awaited<ReturnType<typeof getDb>>; who: Who }) => Promise<Response>) {
  return async (req: Request): Promise<Response> => {
    try { await ready(); }
    catch (e) {
      console.error("démarrage", e);
      return fail(503, "database_unreachable", "La base de données ne répond pas (elle dort peut-être). Réessaie dans une minute.");
    }
    let who: Who = { sub: "", role: "public", email: "" };
    if (role !== "public") {
      const t = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
      const w = await readAccess(t);
      if (!w || w.role !== role) return fail(401, "unauthorized", role === "admin" ? "Reconnecte-toi." : "Ta connexion a expiré : reconnecte-toi.");
      who = w;
    }
    try {
      const db = await getDb();
      if (role === "user") {
        const [u] = await db.select({ blockedAt: schema.users.blockedAt, reason: schema.users.blockedReason }).from(schema.users).where(eq(schema.users.id, who.sub)).limit(1);
        if (!u) return fail(401, "unauthorized", "Ta connexion a expiré : reconnecte-toi.");
        // the support chat stays open, so a blocked person can still ask why
        if (u.blockedAt && !new URL(req.url).pathname.startsWith("/api/support")) {
          const { blockedMessage } = await import("./accounts");
          return fail(403, "account_blocked", blockedMessage(u.reason));
        }
        const { touchApp } = await import("./accounts");
        await touchApp(db, req, who.sub).catch((e) => console.error("apps", e));
      }
      return await fn(req, { db, who });
    }
    catch (e) {
      console.error(new Date().toISOString(), req.method, new URL(req.url).pathname, e);
      if (connectionLost(e)) return fail(503, "database_unreachable", "La base de données se réveille. Réessaie dans une minute.");
      return fail(500, "server_error", "Le serveur a un problème. Réessaie plus tard.");
    }
  };
}
