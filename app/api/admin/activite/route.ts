export const dynamic = "force-dynamic";
import { desc, eq } from "drizzle-orm";
import { route } from "@/lib/http";
import { schema } from "@/lib/db";

const { users, synchros, evenements } = schema;
const iso = (d: Date | null) => (d ? new Date(d).toISOString() : null);

/** What happened lately on all accounts: sign-ups, sign-ins, backups, recoveries — with when, where and which PC. */
export const GET = route("admin", async (_req, { db }) => {
  const [syncs, events] = await Promise.all([
    db.select({ s: synchros, email: users.email }).from(synchros).innerJoin(users, eq(users.id, synchros.userId)).orderBy(desc(synchros.at)).limit(300),
    db.select({ e: evenements, email: users.email }).from(evenements).innerJoin(users, eq(users.id, evenements.userId)).orderBy(desc(evenements.at)).limit(300),
  ]);
  const activite = [
    ...syncs.map(({ s, email }) => ({ at: iso(s.at), type: "sauvegarde", app: s.app, size: s.size, device: s.device, pays: s.country, ville: s.city, user_id: s.userId, email })),
    ...events.map(({ e, email }) => ({ at: iso(e.at), type: e.type, app: null, size: null, device: e.device, pays: e.country, ville: e.city, user_id: e.userId, email })),
  ].sort((a, b) => (b.at ?? "").localeCompare(a.at ?? "")).slice(0, 300);
  return Response.json({ activite });
});
