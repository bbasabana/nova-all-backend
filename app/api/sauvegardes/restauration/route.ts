export const dynamic = "force-dynamic";
import { eq } from "drizzle-orm";
import { route, fail, body, place } from "@/lib/http";
import { schema } from "@/lib/db";
import { APPS } from "@/lib/copies";

const { restaurations, users } = schema;
const short = (v: unknown, n: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, n) : null);

/** An app tells which copy it restored (or tried to): the dashboard keeps the history, to help when something goes wrong. */
export const POST = route("user", async (req, { db, who }) => {
  const b = await body<{ app?: string; path?: string; kind?: string; copy_at?: string; ok?: boolean; error?: string; source?: string; device?: string }>(req);
  if (!b || !APPS.has(b.app ?? "")) return fail(400, "bad_request", "Application inconnue.");
  const path = short(b.path, 300);
  if (path && !path.startsWith(who.sub + "/")) return fail(403, "forbidden", "Copie refusée.");
  const at = b.copy_at && !isNaN(Date.parse(b.copy_at)) ? new Date(b.copy_at) : null;
  const where = place(req);
  await db.insert(restaurations).values({
    userId: who.sub, app: b.app!, path, kind: short(b.kind, 20), copyAt: at, ok: b.ok === false ? 0 : 1,
    error: short(b.error, 400), source: b.source === "synchro" ? "synchro" : "manuelle", device: short(b.device, 60), country: where.country, city: where.city,
  });
  // once the recommended copy is restored, the advice is done
  if (b.ok !== false && path) await db.update(users).set({ conseilPath: null, conseilAt: null }).where(eq(users.id, who.sub));
  return Response.json({ ok: true });
});
