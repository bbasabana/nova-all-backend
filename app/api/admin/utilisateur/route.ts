export const dynamic = "force-dynamic";
import { and, desc, eq, ne, sql } from "drizzle-orm";
import { route, fail } from "@/lib/http";
import { schema } from "@/lib/db";
import { PIECE, cols, row } from "@/lib/copies";

const { users, sauvegardes, synchros, evenements, sessions, restaurations, messages, userApps } = schema;
const iso = (d: Date | null) => (d ? new Date(d).toISOString() : null);

/** One account in detail: its copies (never their content), its synchronisations and what happened, with when, where and which PC. */
export const GET = route("admin", async (req, { db }) => {
  const id = new URL(req.url).searchParams.get("id") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return fail(400, "bad_request", "Utilisateur inconnu.");
  const [u] = await db.select().from(users).where(eq(users.id, id)).limit(1);
  if (!u) return fail(404, "not_found", "Utilisateur introuvable.");
  const [copies, syncs, events, pcs, rest, msgs, apps] = await Promise.all([
    db.select(cols).from(sauvegardes).where(and(eq(sauvegardes.userId, id), ne(sauvegardes.kind, PIECE))).orderBy(desc(sauvegardes.updatedAt)).limit(200),
    db.select().from(synchros).where(eq(synchros.userId, id)).orderBy(desc(synchros.at)).limit(200),
    db.select().from(evenements).where(eq(evenements.userId, id)).orderBy(desc(evenements.at)).limit(200),
    db.select({ n: sql<number>`count(*)` }).from(sessions).where(eq(sessions.userId, id)),
    db.select().from(restaurations).where(eq(restaurations.userId, id)).orderBy(desc(restaurations.at)).limit(200),
    db.select({ n: sql<number>`count(*)`, nl: sql<number>`count(*) filter (where author = 'user' and read_at is null)` }).from(messages).where(eq(messages.userId, id)),
    db.select().from(userApps).where(eq(userApps.userId, id)),
  ]);
  const journal = [
    ...syncs.map((s) => ({ at: iso(s.at), type: "sauvegarde", app: s.app, kind: s.kind, size: s.size, device: s.device, pays: s.country, ville: s.city })),
    ...events.map((e) => ({ at: iso(e.at), type: e.type, app: e.app, kind: null, detail: e.detail, size: null, device: e.device, pays: e.country, ville: e.city })),
    ...rest.map((r) => ({ at: iso(r.at), type: r.ok ? "restauration" : "restauration échouée", app: r.app, kind: r.kind, size: null, device: r.device, pays: r.country, ville: r.city })),
  ].sort((a, b) => (b.at ?? "").localeCompare(a.at ?? "")).slice(0, 200);
  return Response.json({
    id: u.id, email: u.email, created_at: iso(u.createdAt), last_seen: iso(u.lastSeen), pays: u.lastCountry, ville: u.lastCity,
    bloque: u.blockedAt ? iso(u.blockedAt) : null, raison: u.blockedReason,
    apps: apps.map((a) => ({ app: a.app, version: a.version, device: a.device, depuis: iso(a.firstAt), dernier: iso(a.lastAt),
      sauvegardes: copies.filter((c) => c.app === a.app).length,
      derniere_sauvegarde: (() => { const c = copies.find((x) => x.app === a.app); return c ? iso(c.updatedAt) : null; })(),
      restaurations: rest.filter((r) => r.app === a.app).length,
      reinitialise: iso(a.resetAt), reinit_mode: a.resetMode })),
    recuperation: !!u.pinHash, mot_de_passe_change: iso(u.passwordChangedAt), connexions: Number(pcs[0]?.n ?? 0),
    sauvegardes: copies.map((c) => ({ ...row(c), conseillee: c.path === u.conseilPath })), journal,
    restaurations: rest.map((r) => ({ at: iso(r.at), app: r.app, path: r.path, kind: r.kind, copie_du: iso(r.copyAt), ok: !!r.ok, erreur: r.error, source: r.source, device: r.device, pays: r.country, ville: r.city })),
    messages: Number(msgs[0]?.n ?? 0), messages_non_lus: Number(msgs[0]?.nl ?? 0),
  });
});