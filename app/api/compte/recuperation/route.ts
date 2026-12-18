export const dynamic = "force-dynamic";
import { eq } from "drizzle-orm";
import { route, fail, body } from "@/lib/http";
import { schema } from "@/lib/db";
import { hashSecret } from "@/lib/security";
import { event } from "@/lib/accounts";

export const POST = route("user", async (req, { db, who }) => {
  const b = await body<{ pin_secret?: string; wrap_pin?: string; wrap_pw?: string; device?: string }>(req);
  const s = String(b?.pin_secret ?? ""), w = String(b?.wrap_pin ?? ""), wp = typeof b?.wrap_pw === "string" ? b.wrap_pw : "";
  if (s.length < 32 || s.length > 200 || !w || w.length > 600 || wp.length > 600) return fail(400, "bad_request", "Code de récupération refusé.");
  await db.update(schema.users).set({ pinHash: hashSecret(s), wrapPin: w, pinFails: 0, pinLockedUntil: null, ...(wp ? { wrapPw: wp } : {}) }).where(eq(schema.users.id, who.sub));
  await event(db, req, who.sub, "code de récupération", typeof b?.device === "string" ? b.device.slice(0, 60) : null);
  return Response.json({ ok: true });
});