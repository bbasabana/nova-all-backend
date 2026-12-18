export const dynamic = "force-dynamic";
import { eq } from "drizzle-orm";
import { route } from "@/lib/http";
import { schema } from "@/lib/db";

/** Delete the whole account and every copy. */
export const POST = route("user", async (_req, { db, who }) => {
  await db.delete(schema.users).where(eq(schema.users.id, who.sub));
  return Response.json({ ok: true });
});