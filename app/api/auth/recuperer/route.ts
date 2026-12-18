export const dynamic = "force-dynamic";
import { eq } from "drizzle-orm";
import { route, fail, ip } from "@/lib/http";
import { schema } from "@/lib/db";
import { DUMMY_HASH, checkSecret, normEmail, signAccess, tooMany } from "@/lib/security";
import { body } from "@/lib/http";
import { event } from "@/lib/accounts";

const MAX_TRIES = 5, LOCK_MINUTES = 30;

/**
 * Forgotten password: the e-mail and the code of Nova Argent (as PBKDF2 made on the PC).
 * Right: the data key sealed with the code, and a 10-minute token to choose a new password.
 * 5 wrong codes: the recovery of this account is locked 30 minutes.
 */
export const POST = route("public", async (req, { db }) => {
  if (tooMany("recuperer|" + ip(req), 8)) return fail(429, "rate_limit", "Trop d'essais : réessaie dans quelques minutes.");
  const b = await body<{ email?: string; pin_secret?: string; device?: string }>(req);
  const email = normEmail(String(b?.email ?? "")), secret = String(b?.pin_secret ?? "");
  const [u] = await db.select().from(schema.users).where(eq(schema.users.email, email)).limit(1);
  if (!u) { checkSecret(secret, DUMMY_HASH); return fail(401, "invalid_code", "E-mail ou code incorrect."); }
  if (u.pinLockedUntil && u.pinLockedUntil > new Date()) {
    const h = u.pinLockedUntil.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kinshasa" });
    return fail(429, "locked", `Trop de codes faux : réessaie après ${h}.`);
  }
  if (!u.pinHash || !u.wrapPin) return fail(404, "no_recovery", "Ce compte n'a pas encore de code de récupération. Ouvre Nova Argent sur un PC où tu es connecté : il l'ajoute tout seul.");
  if (!checkSecret(secret, u.pinHash)) {
    const fails = u.pinFails + 1, lock = fails >= MAX_TRIES;
    await db.update(schema.users).set({ pinFails: lock ? 0 : fails, pinLockedUntil: lock ? new Date(Date.now() + LOCK_MINUTES * 60000) : null }).where(eq(schema.users.id, u.id));
    await event(db, req, u.id, "code faux", typeof b?.device === "string" ? b.device.slice(0, 60) : null);
    return fail(401, "invalid_code", lock ? `Code incorrect. Récupération bloquée ${LOCK_MINUTES} minutes.` : `Code incorrect : encore ${MAX_TRIES - fails} essai${MAX_TRIES - fails > 1 ? "s" : ""}.`);
  }
  await db.update(schema.users).set({ pinFails: 0, pinLockedUntil: null }).where(eq(schema.users.id, u.id));
  return Response.json({ wrap_pin: u.wrapPin, reset_token: await signAccess(u.id, "reset", u.email, 600) });
});