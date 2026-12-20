export const dynamic = "force-dynamic";
import { and, eq, gt } from "drizzle-orm";
import { route, fail, body } from "@/lib/http";
import { schema } from "@/lib/db";
import { sha256 } from "@/lib/security";
import { blockedMessage, newSession } from "@/lib/accounts";

export const POST = route("public", async (req, { db }) => {
  const b = await body<{ refresh_token?: string }>(req);
  const h = sha256(String(b?.refresh_token ?? ""));
  const [s] = await db.select().from(schema.sessions).where(and(eq(schema.sessions.tokenHash, h), gt(schema.sessions.expiresAt, new Date()))).limit(1);
  if (!s) return fail(401, "invalid_refresh", "Ta connexion a expiré : reconnecte-toi.");
  // a new token every time; the old one still works 2 minutes (two Nova apps of the same PC may renew at the same moment)
  const grace = new Date(Date.now() + 120000);
  if (s.expiresAt.getTime() > grace.getTime()) await db.update(schema.sessions).set({ expiresAt: grace }).where(eq(schema.sessions.id, s.id));
  const [u] = await db.select().from(schema.users).where(eq(schema.users.id, s.userId)).limit(1);
  if (!u) return fail(401, "invalid_refresh", "Ta connexion a expiré : reconnecte-toi.");
  if (u.blockedAt) return fail(403, "account_blocked", blockedMessage(u.blockedReason));
  return Response.json(await newSession(db, u.id, u.email));
});