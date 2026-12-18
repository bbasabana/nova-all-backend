export const dynamic = "force-dynamic";
import { and, eq } from "drizzle-orm";
import { route, fail, body } from "@/lib/http";
import { schema } from "@/lib/db";

const { users, sauvegardes } = schema;

/** The support recommends one copy to restore (path), or clears the advice (path null): the app shows it first, marked "Conseillée par le support". */
export const POST = route("admin", async (req, { db }) => {
  const b = await body<{ user_id?: string; path?: string | null }>(req);
  if (!b?.user_id || !/^[0-9a-f-]{36}$/i.test(b.user_id)) return fail(400, "bad_request", "Utilisateur inconnu.");
  if (b.path) {
    const [c] = await db.select({ path: sauvegardes.path }).from(sauvegardes).where(and(eq(sauvegardes.userId, b.user_id), eq(sauvegardes.path, b.path))).limit(1);
    if (!c) return fail(404, "not_found", "Cette copie n'existe plus.");
  }
  await db.update(users).set({ conseilPath: b.path ?? null, conseilAt: b.path ? new Date() : null }).where(eq(users.id, b.user_id));
  return Response.json({ ok: true });
});
