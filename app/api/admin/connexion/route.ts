export const dynamic = "force-dynamic";
import { eq } from "drizzle-orm";
import { route, fail, ip } from "@/lib/http";
import { schema } from "@/lib/db";
import { DUMMY_HASH, checkSecret, signAccess, tooMany } from "@/lib/security";
import { readCredentials } from "@/lib/accounts";

export const POST = route("public", async (req, { db }) => {
  if (tooMany("admin|" + ip(req), 8)) return fail(429, "rate_limit", "Trop d'essais : réessaie dans quelques minutes.");
  const { email, secret } = await readCredentials(req);
  const [a] = await db.select().from(schema.admins).where(eq(schema.admins.email, email)).limit(1);
  const ok = checkSecret(secret, a?.passwordHash ?? DUMMY_HASH);
  if (!a || !ok) return fail(401, "invalid_credentials", "E-mail ou mot de passe incorrect.");
  await db.update(schema.admins).set({ lastLogin: new Date() }).where(eq(schema.admins.id, a.id));
  return Response.json({ access_token: await signAccess(a.id, "admin", a.email, 8 * 3600), email: a.email });
});