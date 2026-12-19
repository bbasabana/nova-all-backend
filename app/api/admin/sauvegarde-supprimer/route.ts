export const dynamic = "force-dynamic";
import { and, eq } from "drizzle-orm";
import { route, fail, body } from "@/lib/http";
import { schema } from "@/lib/db";

const { users, sauvegardes, evenements } = schema;

/** Delete one online copy of an account. */
export const POST = route("admin", async (req, { db, who }) => {
  const b = await body<{ user_id?: string; path?: string }>(req);
  if (!b?.user_id || !/^[0-9a-f-]{36}$/i.test(b.user_id) || !b.path) return fail(400, "bad_request", "Copie inconnue.");
  const [c] = await db.delete(sauvegardes).where(and(eq(sauvegardes.userId, b.user_id), eq(sauvegardes.path, b.path)))
    .returning({ app: sauvegardes.app, at: sauvegardes.updatedAt });
  if (!c) return fail(404, "not_found", "Cette copie n'existe plus.");
  await db.update(users).set({ conseilPath: null, conseilAt: null }).where(and(eq(users.id, b.user_id), eq(users.conseilPath, b.path)));
  await db.insert(evenements).values({
    userId: b.user_id, type: "sauvegarde supprimée", app: c.app,
    detail: "copie du " + new Date(c.at).toLocaleString("fr-FR", { timeZone: "Africa/Kinshasa" }) + " · " + who.email,
  });
  return Response.json({ ok: true });
});
