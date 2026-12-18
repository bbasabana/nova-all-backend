export const dynamic = "force-dynamic";
import { and, asc, eq, gt, isNull } from "drizzle-orm";
import { route, fail, body } from "@/lib/http";
import { tooMany } from "@/lib/security";
import { schema } from "@/lib/db";

const { messages } = schema;
const iso = (d: Date | null) => (d ? new Date(d).toISOString() : null);

/** My conversation with the support. ?depuis=<id> gives only newer messages (the app asks every few seconds while the chat is open). Reading marks our answers as read. */
export const GET = route("user", async (req, { db, who }) => {
  const since = Number(new URL(req.url).searchParams.get("depuis") ?? 0) || 0;
  const list = await db.select().from(messages).where(and(eq(messages.userId, who.sub), gt(messages.id, since))).orderBy(asc(messages.id)).limit(500);
  const unread = list.filter((m) => m.author === "admin" && !m.readAt).length;
  if (new URL(req.url).searchParams.get("lu") !== "0" && unread)
    await db.update(messages).set({ readAt: new Date() }).where(and(eq(messages.userId, who.sub), eq(messages.author, "admin"), isNull(messages.readAt)));
  return Response.json({ messages: list.map((m) => ({ id: m.id, de: m.author === "admin" ? "support" : "moi", texte: m.body, app: m.app, at: iso(m.at), lu: !!m.readAt || m.author === "admin" })), non_lus: unread });
});

/** Write to the support. */
export const POST = route("user", async (req, { db, who }) => {
  if (tooMany("support|" + who.sub, 20)) return fail(429, "rate_limit", "Trop de messages d'un coup : attends une minute.");
  const b = await body<{ texte?: string; app?: string; device?: string }>(req);
  const t = (b?.texte ?? "").trim();
  if (!t) return fail(400, "empty", "Message vide.");
  if (t.length > 4000) return fail(400, "too_long", "Message trop long (4 000 caractères au plus).");
  const [m] = await db.insert(messages).values({ userId: who.sub, author: "user", body: t, app: (b?.app ?? "").slice(0, 20) || null, device: (b?.device ?? "").slice(0, 60) || null }).returning();
  return Response.json({ id: m.id, de: "moi", texte: m.body, app: m.app, at: iso(m.at), lu: false });
});
