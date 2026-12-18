export const dynamic = "force-dynamic";
import { sql } from "drizzle-orm";
import { route } from "@/lib/http";

export const GET = route("public", async (_req, { db }) => {
  await db.execute(sql`select 1`);
  return Response.json({ ok: true, service: "nova", heure: new Date().toISOString() });
});