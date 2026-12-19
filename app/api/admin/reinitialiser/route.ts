export const dynamic = "force-dynamic";
import { and, count, eq, gt, inArray } from "drizzle-orm";
import { route, fail, body } from "@/lib/http";
import { schema } from "@/lib/db";
import { APPS } from "@/lib/copies";

const { users, sauvegardes, userApps, evenements } = schema;

/**
 * Reset an app of an account (or all its apps).
 * - "zero": every online copy is deleted; on each PC the app becomes empty (the PC keeps a local copy of what it had, just in case).
 * - "date": the copies made after that moment are deleted; each PC goes back to the last copy before it.
 */
export const POST = route("admin", async (req, { db, who }) => {
  const b = await body<{ user_id?: string; app?: string; mode?: string; depuis?: string }>(req);
  if (!b?.user_id || !/^[0-9a-f-]{36}$/i.test(b.user_id)) return fail(400, "bad_request", "Utilisateur inconnu.");
  const mode = b.mode === "date" ? "date" : b.mode === "zero" ? "zero" : "";
  if (!mode) return fail(400, "bad_request", "Mode inconnu.");
  const apps = b.app === "toutes" ? [...APPS] : APPS.has(b.app ?? "") ? [b.app as string] : [];
  if (apps.length === 0) return fail(400, "bad_request", "Application inconnue.");
  let cut: Date | null = null;
  if (mode === "date") {
    cut = b.depuis && !isNaN(Date.parse(b.depuis)) ? new Date(b.depuis) : null;
    if (!cut) return fail(400, "bad_request", "Date manquante.");
    if (cut.getTime() > Date.now()) return fail(400, "bad_request", "Cette date est dans le futur.");
  }
  const [u] = await db.select({ id: users.id, conseil: users.conseilPath }).from(users).where(eq(users.id, b.user_id)).limit(1);
  if (!u) return fail(404, "not_found", "Utilisateur introuvable.");
  const [{ n }] = await db.select({ n: count() }).from(sauvegardes).where(and(eq(sauvegardes.userId, u.id), inArray(sauvegardes.app, apps), ...(cut ? [gt(sauvegardes.updatedAt, cut)] : [])));
  if (Number(n) === 0) return fail(409, "nothing", "Aucune sauvegarde à supprimer : rien à réinitialiser.");
  const now = new Date();
  let total = 0;
  const gone: string[] = [];
  for (const app of apps) {
    const where = cut
      ? and(eq(sauvegardes.userId, u.id), eq(sauvegardes.app, app), gt(sauvegardes.updatedAt, cut))
      : and(eq(sauvegardes.userId, u.id), eq(sauvegardes.app, app));
    const del = await db.delete(sauvegardes).where(where).returning({ path: sauvegardes.path });
    total += del.length;
    gone.push(...del.map((d) => d.path));
    await db.insert(userApps).values({ userId: u.id, app, resetAt: now, resetMode: mode })
      .onConflictDoUpdate({ target: [userApps.userId, userApps.app], set: { resetAt: now, resetMode: mode } });
    const what = mode === "zero" ? "tout remis à zéro"
      : "retour au " + cut!.toLocaleString("fr-FR", { timeZone: "Africa/Kinshasa", weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
    await db.insert(evenements).values({ userId: u.id, type: "réinitialisation", app, detail: `${what} · ${del.length} sauvegarde(s) supprimée(s) · ${who.email}` });
  }
  if (u.conseil && gone.includes(u.conseil)) await db.update(users).set({ conseilPath: null, conseilAt: null }).where(eq(users.id, u.id));
  return Response.json({ ok: true, supprimees: total, apps });
});
