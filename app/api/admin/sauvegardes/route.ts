export const dynamic = "force-dynamic";
import { desc, eq, ne } from "drizzle-orm";
import { route } from "@/lib/http";
import { schema } from "@/lib/db";
import { PIECE, cols, row } from "@/lib/copies";

const { users, sauvegardes } = schema;

/** Every online copy of every account, newest first (never their content: it is encrypted on the PC). */
export const GET = route("admin", async (_req, { db }) => {
  const list = await db.select({ ...cols, userId: sauvegardes.userId, email: users.email })
    .from(sauvegardes).innerJoin(users, eq(users.id, sauvegardes.userId))
    .where(ne(sauvegardes.kind, PIECE)).orderBy(desc(sauvegardes.updatedAt)).limit(1000);
  return Response.json({ sauvegardes: list.map((r) => ({ ...row(r), user_id: r.userId, email: r.email })) });
});
