export const dynamic = "force-dynamic";
import { desc, eq, sql } from "drizzle-orm";
import { route, fail } from "@/lib/http";
import { schema } from "@/lib/db";
import { cols, row } from "@/lib/copies";

const { users, sauvegardes, synchros, evenements, sessions } = schema;
const iso = (d: Date | null) => (d ? new Date(d).toISOString() : null);

/** One account in detail: its copies (never their content), its synchronisations and what happened, with when, where and which PC. */
export const GET = route("admin", async (req, { db }) => {
  const id = new URL(req.url).searchParams.get("id") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return fail(400, "bad_request", "Utilisateur inconnu.");
  const [u] = await db.select().from(users).where(eq(users.id, id)).limit(1);
  if (!u) return fail(404, "not_found", "Utilisateur introuvable.");
  const [copies, syncs, events, pcs] = await Promise.all([
    db.select(cols).from(sauvegardes).where(eq(sauvegardes.userId, id)).orderBy(desc(sauvegardes.updatedAt)).limit(200),
    db.select().from(synchros).where(eq(synchros.userId, id)).orderBy(desc(synchros.at)).limit(200),
    db.select().from(evenements).where(eq(evenements.userId, id)).orderBy(desc(evenements.at)).limit(200),
    db.select({ n: sql<number>`count(*)` }).from(sessions).where(eq(sessions.userId, id)),
  ]);
  const journal = [
    ...syncs.map((s) => ({ at: iso(s.at), type: "sauvegarde", app: s.app, kind: s.kind, size: s.size, device: s.device, pays: s.country, ville: s.city })),
    ...events.map((e) => ({ at: iso(e.at), type: e.type, app: null, kind: null, size: null, device: e.device, pays: e.country, ville: e.city })),
  ].sort((a, b) => (b.at ?? "").localeCompare(a.at ?? "")).slice(0, 200);
  return Response.json({
    id: u.id, email: u.email, created_at: iso(u.createdAt), last_seen: iso(u.lastSeen), pays: u.lastCountry, ville: u.lastCity,
    recuperation: !!u.pinHash, mot_de_passe_change: iso(u.passwordChangedAt), connexions: Number(pcs[0]?.n ?? 0),
    sauvegardes: copies.map(row), journal,
  });
});