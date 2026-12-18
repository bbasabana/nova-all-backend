export const dynamic = "force-dynamic";
import { eq } from "drizzle-orm";
import { route, body } from "@/lib/http";
import { schema } from "@/lib/db";
import { sha256 } from "@/lib/security";

export const POST = route("public", async (req, { db }) => {
  const b = await body<{ refresh_token?: string }>(req);
  if (b?.refresh_token) await db.delete(schema.sessions).where(eq(schema.sessions.tokenHash, sha256(b.refresh_token)));
  return Response.json({ ok: true });
});