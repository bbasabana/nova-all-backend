export const dynamic = "force-dynamic";
import { route, fail, body } from "@/lib/http";
import { setAdminSecret } from "@/lib/init";

export const POST = route("admin", async (req, { who }) => {
  const b = await body<{ password?: string }>(req);
  if (String(b?.password ?? "").length < 32) return fail(400, "weak_password", "Mot de passe refusé.");
  await setAdminSecret(who.sub, String(b!.password));
  return Response.json({ ok: true });
});