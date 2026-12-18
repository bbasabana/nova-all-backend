export const dynamic = "force-dynamic";
import { eq } from "drizzle-orm";
import { route, fail, body } from "@/lib/http";
import { schema } from "@/lib/db";
import { event } from "@/lib/accounts";

const { users, sessions } = schema;

/**
 * Block an account (no sign-in, no backup, no restore; the support chat stays open) or unblock it.
 * Blocking also signs it out of every PC.
 */
export const POST = route("admin", async (req, { db, who }) => {
  const b = await body<{ user_id?: string; bloquer?: boolean; raison?: string }>(req);
  if (!b?.user_id || !/^[0-9a-f-]{36}$/i.test(b.user_id)) return fail(400, "bad_request", "Utilisateur inconnu.");
  const [u] = await db.select({ id: users.id }).from(users).where(eq(users.id, b.user_id)).limit(1);
  if (!u) return fail(404, "not_found", "Utilisateur introuvable.");
  const raison = (b.raison ?? "").trim().slice(0, 200) || null;
  if (b.bloquer) {
    await db.update(users).set({ blockedAt: new Date(), blockedReason: raison }).where(eq(users.id, u.id));
    await db.delete(sessions).where(eq(sessions.userId, u.id));
    await event(db, req, u.id, "bloqué par l'admin", null, null, (raison ?? "") + " · " + who.email);
  } else {
    await db.update(users).set({ blockedAt: null, blockedReason: null }).where(eq(users.id, u.id));
    await event(db, req, u.id, "débloqué par l'admin", null, null, who.email);
  }
  return Response.json({ ok: true, bloque: !!b.bloquer });
});
