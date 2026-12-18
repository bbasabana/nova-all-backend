export const dynamic = "force-dynamic";
import { eq } from "drizzle-orm";
import { route, fail, body } from "@/lib/http";
import { schema } from "@/lib/db";
import { hashSecret, readAccess } from "@/lib/security";
import { event, newSession } from "@/lib/accounts";

export const POST = route("public", async (req, { db }) => {
  const b = await body<{ reset_token?: string; password?: string; wrap_pw?: string; device?: string }>(req);
  const who = await readAccess(String(b?.reset_token ?? ""));
  if (!who || who.role !== "reset") return fail(401, "unauthorized", "Le délai est passé : recommence.");
  const secret = String(b?.password ?? ""), wrap = String(b?.wrap_pw ?? "");
  if (secret.length < 32 || !wrap || wrap.length > 600) return fail(400, "bad_request", "Mot de passe refusé.");
  await db.update(schema.users).set({ passwordHash: hashSecret(secret), wrapPw: wrap, passwordChangedAt: new Date() }).where(eq(schema.users.id, who.sub));
  await db.delete(schema.sessions).where(eq(schema.sessions.userId, who.sub));
  await event(db, req, who.sub, "nouveau mot de passe", typeof b?.device === "string" ? b.device.slice(0, 60) : null);
  return Response.json(await newSession(db, who.sub, who.email));
});