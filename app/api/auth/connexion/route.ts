export const dynamic = "force-dynamic";
import { eq } from "drizzle-orm";
import { route, fail, ip } from "@/lib/http";
import { schema } from "@/lib/db";
import { DUMMY_HASH, checkSecret, tooMany } from "@/lib/security";
import { blockedMessage, event, newSession, readCredentials, touchApp } from "@/lib/accounts";

export const POST = route("public", async (req, { db }) => {
  if (tooMany(ip(req))) return fail(429, "rate_limit", "Trop d'essais : réessaie dans quelques minutes.");
  const c = await readCredentials(req);
  const [u] = await db.select().from(schema.users).where(eq(schema.users.email, c.email)).limit(1);
  const ok = checkSecret(c.secret, u?.passwordHash ?? DUMMY_HASH);
  if (!u || !ok) return fail(401, "invalid_credentials", "E-mail ou mot de passe incorrect.");
  if (u.blockedAt) { await event(db, req, u.id, "connexion refusée (bloqué)", c.device); return fail(403, "account_blocked", blockedMessage(u.blockedReason)); }
  await event(db, req, u.id, "connexion", c.device);
  await touchApp(db, req, u.id).catch(() => {});
  return Response.json({
    ...(await newSession(db, u.id, u.email)),
    wrap_pw: u.wrapPw, recuperation: !!u.pinHash,
    mot_de_passe_change: u.passwordChangedAt ? u.passwordChangedAt.toISOString() : null,
  });
});