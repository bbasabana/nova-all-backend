export const dynamic = "force-dynamic";
import { and, desc, eq } from "drizzle-orm";
import { route, fail, place } from "@/lib/http";
import { schema } from "@/lib/db";
import { APPS, KINDS, cols, row } from "@/lib/copies";

const { sauvegardes, synchros, users, userApps } = schema;

/** My copies (without their content). */
export const GET = route("user", async (req, { db, who }) => {
  const a = new URL(req.url).searchParams.get("app") ?? "";
  const where = APPS.has(a) ? and(eq(sauvegardes.userId, who.sub), eq(sauvegardes.app, a)) : eq(sauvegardes.userId, who.sub);
  const [l, [u]] = await Promise.all([
    db.select(cols).from(sauvegardes).where(where).orderBy(desc(sauvegardes.updatedAt)).limit(1000),
    db.select({ conseil: users.conseilPath }).from(users).where(eq(users.id, who.sub)).limit(1),
  ]);
  // an admin reset this app: each PC follows once (header read by the apps from 3.23; older ones ignore it)
  const headers: Record<string, string> = {};
  if (APPS.has(a)) {
    const [ua] = await db.select({ at: userApps.resetAt, mode: userApps.resetMode }).from(userApps).where(and(eq(userApps.userId, who.sub), eq(userApps.app, a))).limit(1);
    if (ua?.at) headers["X-Nova-Reset"] = new Date(ua.at).toISOString() + "|" + (ua.mode ?? "zero");
  }
  return Response.json(l.map((r) => ({ ...row(r), conseillee: !!u?.conseil && r.path === u.conseil })), { headers });
});

/** Send an encrypted copy (raw bytes); the same path is replaced. */
export const PUT = route("user", async (req, { db, who }) => {
  const q = new URL(req.url).searchParams;
  const p = q.get("path") ?? "", app = q.get("app") ?? "", kind = q.get("kind") ?? "";
  if (!APPS.has(app) || !KINDS.has(kind)) return fail(400, "bad_request", "Application ou type de copie inconnu.");
  if (!p.startsWith(who.sub + "/" + app + "/") || p.includes("..") || p.length > 300) return fail(403, "forbidden", "Chemin refusé.");
  const max = Number(process.env.MAX_FICHIER_MO ?? (process.env.VERCEL ? 4 : 25)) * 1024 * 1024;
  if (Number(req.headers.get("content-length") ?? 0) > max) return fail(413, "too_large", "Fichier trop gros.");
  const data = Buffer.from(await req.arrayBuffer());
  if (data.length === 0) return fail(400, "empty", "Fichier vide.");
  if (data.length > max) return fail(413, "too_large", "Fichier trop gros.");
  const u = q.get("updated_at");
  const when = u && !isNaN(Date.parse(u)) ? new Date(u) : new Date();
  const values = { userId: who.sub, app, kind, path: p, size: data.length, nb: Math.max(0, parseInt(q.get("nb") ?? "0") || 0), device: (q.get("device") ?? "").slice(0, 40) || null, data, updatedAt: when };
  const [r] = await db.insert(sauvegardes).values(values)
    .onConflictDoUpdate({ target: sauvegardes.path, set: { kind, size: values.size, nb: values.nb, device: values.device, data, updatedAt: when }, setWhere: eq(sauvegardes.userId, who.sub) })
    .returning(cols);
  if (!r) return fail(403, "forbidden", "Chemin refusé.");
  const where = place(req);
  await db.insert(synchros).values({ userId: who.sub, app, kind, size: data.length, device: values.device, country: where.country, city: where.city });
  await db.update(users).set({ lastSeen: new Date(), ...(where.country ? { lastCountry: where.country, lastCity: where.city } : {}) }).where(eq(users.id, who.sub));
  return Response.json(row(r));
});