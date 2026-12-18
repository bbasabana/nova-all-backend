export const dynamic = "force-dynamic";
import { and, eq, inArray } from "drizzle-orm";
import { route, body } from "@/lib/http";
import { schema } from "@/lib/db";

export const POST = route("user", async (req, { db, who }) => {
  const b = await body<{ paths?: string[] }>(req);
  const paths = (b?.paths ?? []).filter((x) => typeof x === "string").slice(0, 500);
  if (paths.length === 0) return Response.json({ supprimees: 0 });
  const gone = await db.delete(schema.sauvegardes).where(and(eq(schema.sauvegardes.userId, who.sub), inArray(schema.sauvegardes.path, paths))).returning({ path: schema.sauvegardes.path });
  return Response.json({ supprimees: gone.length });
});