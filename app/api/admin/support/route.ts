export const dynamic = "force-dynamic";
import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import { route, fail, body } from "@/lib/http";
import { schema } from "@/lib/db";

const { messages, users } = schema;
const iso = (d: Date | null) => (d ? new Date(d).toISOString() : null);

/**
 * Without ?id: the conversations, the ones waiting for us first (unread messages, then the most recent).
 * With ?id=<user>: that conversation (our view marks the person's messages as read).
 */
export const GET = route("admin", async (req, { db }) => {
  const id = new URL(req.url).searchParams.get("id");
  if (!id) {
    const rows = await db.select({
      user_id: messages.userId, email: users.email,
      dernier: sql<string>`max(${messages.at})`,
      total: sql<number>`count(*)`,
      non_lus: sql<number>`count(*) filter (where ${messages.author} = 'user' and ${messages.readAt} is null)`,
      apercu: sql<string>`(array_agg(${messages.body} order by ${messages.id} desc))[1]`,
      de: sql<string>`(array_agg(${messages.author} order by ${messages.id} desc))[1]`,
    }).from(messages).innerJoin(users, eq(users.id, messages.userId)).groupBy(messages.userId, users.email).orderBy(desc(sql`count(*) filter (where ${messages.author} = 'user' and ${messages.readAt} is null) > 0`), desc(sql`max(${messages.at})`)).limit(300);
    return Response.json({ conversations: rows.map((r) => ({ ...r, dernier: iso(new Date(r.dernier)), total: Number(r.total), non_lus: Number(r.non_lus), apercu: (r.apercu ?? "").slice(0, 140) })) });
  }
  if (!/^[0-9a-f-]{36}$/i.test(id)) return fail(400, "bad_request", "Conversation inconnue.");
  const [u] = await db.select({ email: users.email }).from(users).where(eq(users.id, id)).limit(1);
  if (!u) return fail(404, "not_found", "Utilisateur introuvable.");
  const list = await db.select().from(messages).where(eq(messages.userId, id)).orderBy(asc(messages.id)).limit(1000);
  await db.update(messages).set({ readAt: new Date() }).where(and(eq(messages.userId, id), eq(messages.author, "user"), isNull(messages.readAt)));
  return Response.json({ email: u.email, messages: list.map((m) => ({ id: m.id, de: m.author, texte: m.body, app: m.app, device: m.device, at: iso(m.at), lu: !!m.readAt })) });
});

/** Answer someone. */
export const POST = route("admin", async (req, { db }) => {
  const b = await body<{ user_id?: string; texte?: string }>(req);
  const t = (b?.texte ?? "").trim();
  if (!b?.user_id || !/^[0-9a-f-]{36}$/i.test(b.user_id)) return fail(400, "bad_request", "Conversation inconnue.");
  if (!t) return fail(400, "empty", "Message vide.");
  const [m] = await db.insert(messages).values({ userId: b.user_id, author: "admin", body: t.slice(0, 4000) }).returning();
  return Response.json({ id: m.id, de: "admin", texte: m.body, at: iso(m.at), lu: false });
});
