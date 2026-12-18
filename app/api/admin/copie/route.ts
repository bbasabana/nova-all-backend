export const dynamic = "force-dynamic";
import { and, eq } from "drizzle-orm";
import { route, fail } from "@/lib/http";
import { schema } from "@/lib/db";

const { sauvegardes, users } = schema;

/**
 * Download one copy, as it is stored: encrypted on the person's PC (we cannot read it).
 * Used to send it back to the person if their PC or their copy has a problem: the app opens it with their password.
 */
export const GET = route("admin", async (req, { db }) => {
  const q = new URL(req.url).searchParams;
  const id = q.get("user_id") ?? "", p = q.get("path") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(id) || !p) return fail(400, "bad_request", "Copie inconnue.");
  const [r] = await db.select({ data: sauvegardes.data, app: sauvegardes.app, updatedAt: sauvegardes.updatedAt, email: users.email })
    .from(sauvegardes).innerJoin(users, eq(users.id, sauvegardes.userId))
    .where(and(eq(sauvegardes.userId, id), eq(sauvegardes.path, p))).limit(1);
  if (!r) return fail(404, "not_found", "Cette copie n'existe plus.");
  const day = new Date(r.updatedAt).toISOString().slice(0, 16).replace("T", "_").replace(":", "h");
  const name = ("nova-" + r.app + "-" + r.email.split("@")[0] + "-" + day + ".nova").replace(/[^a-zA-Z0-9._-]/g, "_");
  return new Response(new Uint8Array(r.data), { headers: { "content-type": "application/octet-stream", "content-disposition": 'attachment; filename="' + name + '"' } });
});
