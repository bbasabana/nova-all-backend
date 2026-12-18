export const dynamic = "force-dynamic";
import { route, fail, ip } from "@/lib/http";
import { schema } from "@/lib/db";
import { hashSecret, tooMany, validEmail } from "@/lib/security";
import { event, newSession, readCredentials, touchApp } from "@/lib/accounts";

export const POST = route("public", async (req, { db }) => {
  if (tooMany(ip(req))) return fail(429, "rate_limit", "Trop d'essais : réessaie dans quelques minutes.");
  const c = await readCredentials(req);
  if (!validEmail(c.email)) return fail(400, "email_address_invalid", "Cette adresse e-mail n'est pas valide.");
  if (c.secret.length < 32) return fail(400, "weak_password", "Mot de passe refusé.");
  if (process.env.SIGNUPS_OPEN === "false") return fail(403, "signup_disabled", "La création de comptes est fermée pour le moment.");
  const rec = c.wrapPin && c.pinSecret ? { wrapPin: c.wrapPin, pinHash: hashSecret(c.pinSecret) } : {};
  const made = await db.insert(schema.users).values({ email: c.email, passwordHash: hashSecret(c.secret), wrapPw: c.wrapPw, ...rec }).onConflictDoNothing().returning({ id: schema.users.id });
  if (made.length === 0) return fail(409, "user_already_exists", "Un compte existe déjà avec cet e-mail.");
  await event(db, req, made[0].id, "inscription", c.device);
  await touchApp(db, req, made[0].id).catch(() => {});
  return Response.json({ ...(await newSession(db, made[0].id, c.email)), wrap_pw: c.wrapPw, recuperation: !!rec.pinHash }, { status: 201 });
});