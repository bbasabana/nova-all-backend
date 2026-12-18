export const dynamic = "force-dynamic";
import { and, eq } from "drizzle-orm";
import { route, fail } from "@/lib/http";
import { schema } from "@/lib/db";

export const GET = route("user", async (req, { db, who }) => {
  const p = new URL(req.url).searchParams.get("path") ?? "";
  const [r] = await db.select({ data: schema.sauvegardes.data }).from(schema.sauvegardes)
    .where(and(eq(schema.sauvegardes.path, p), eq(schema.sauvegardes.userId, who.sub))).limit(1);
  if (!r) return fail(404, "not_found", "Cette sauvegarde n'existe plus.");
  return new Response(new Uint8Array(r.data), { headers: { "content-type": "application/octet-stream" } });
});