import { count, countDistinct, desc, eq, gt, sql, sum } from "drizzle-orm";
import type { getDb } from "./db";
import { schema } from "./db";

const { users, sauvegardes, synchros, restaurations, messages, userApps } = schema;

/** Everything the dashboard shows. No amount, no task: the data itself is encrypted. */
export async function stats(db: Awaited<ReturnType<typeof getDb>>) {
  const day = new Date(Date.now() - 86400000), week = new Date(Date.now() - 7 * 86400000), month = new Date(Date.now() - 30 * 86400000);
  const one = async <T,>(q: Promise<T[]>) => (await q)[0];
  const [u, u7, u30, a7, a1, s1, s7, sAll, b, old] = await Promise.all([
    one(db.select({ n: count() }).from(users)),
    one(db.select({ n: count() }).from(users).where(gt(users.createdAt, week))),
    one(db.select({ n: count() }).from(users).where(gt(users.createdAt, month))),
    one(db.select({ n: countDistinct(synchros.userId) }).from(synchros).where(gt(synchros.at, week))),
    one(db.select({ n: countDistinct(synchros.userId) }).from(synchros).where(gt(synchros.at, day))),
    one(db.select({ n: count() }).from(synchros).where(gt(synchros.at, day))),
    one(db.select({ n: count() }).from(synchros).where(gt(synchros.at, week))),
    one(db.select({ n: count() }).from(synchros)),
    one(db.select({ n: sql<number>`count(*) filter (where ${sauvegardes.kind} <> 'piece')`, octets: sum(sauvegardes.size) }).from(sauvegardes)),
    one(db.select({ n: count() }).from(sauvegardes).where(eq(sauvegardes.kind, "ancienne"))),
  ]);
  const [r7, rKo, msgNl] = await Promise.all([
    one(db.select({ n: count() }).from(restaurations).where(gt(restaurations.at, week))),
    one(db.select({ n: count() }).from(restaurations).where(sql`${restaurations.ok} = 0 and ${restaurations.at} > ${week.toISOString()}::timestamptz`)),
    one(db.select({ n: count() }).from(messages).where(sql`${messages.author} = 'user' and ${messages.readAt} is null`)),
  ]);
  const perApp = await db.select({ app: userApps.app, n: countDistinct(userApps.userId), n7: sql<number>`count(distinct ${userApps.userId}) filter (where ${userApps.lastAt} > ${week.toISOString()}::timestamptz)` }).from(userApps).groupBy(userApps.app);
  const perAppCopies = await db.select({ app: sauvegardes.app, n: countDistinct(sauvegardes.userId) }).from(sauvegardes).groupBy(sauvegardes.app);
  const [blocked] = await db.select({ n: count() }).from(users).where(sql`${users.blockedAt} is not null`);
  const versions = await db.select({ app: userApps.app, version: userApps.version, n: count() }).from(userApps).groupBy(userApps.app, userApps.version);
  const syncDays = await db.select({ d: sql<string>`to_char(${synchros.at} at time zone 'UTC', 'YYYY-MM-DD')`, n: count() }).from(synchros).where(gt(synchros.at, month)).groupBy(sql`1`);
  const userDays = await db.select({ d: sql<string>`to_char(${users.createdAt} at time zone 'UTC', 'YYYY-MM-DD')`, n: count() }).from(users).where(gt(users.createdAt, month)).groupBy(sql`1`);
  const days = [];
  for (let i = 29; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
    days.push({ jour: d, synchros: Number(syncDays.find((x) => x.d === d)?.n ?? 0), inscrits: Number(userDays.find((x) => x.d === d)?.n ?? 0) });
  }
  const countries = await db.select({ pays: users.lastCountry, n: count() }).from(users).groupBy(users.lastCountry).orderBy(desc(count()));
  const latest = await db.select({
    id: users.id, email: users.email, created_at: users.createdAt, pays: users.lastCountry, ville: users.lastCity,
    recuperation: sql<boolean>`${users.pinHash} is not null`,
    derniere: sql<string | null>`(select max(s.at) from synchros s where s.user_id = "users"."id")`,
    synchros: sql<number>`(select count(*) from synchros s where s.user_id = "users"."id")`,
    apps: sql<string | null>`(select string_agg(a.app || ':' || coalesce(a.version, '') || ':' || to_char(a.last_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), ',') from user_apps a where a.user_id = "users"."id")`,
    copies: sql<string | null>`(select string_agg(distinct b.app, ',') from sauvegardes b where b.user_id = "users"."id")`,
    derniere_copie: sql<string | null>`(select max(b.updated_at) from sauvegardes b where b.user_id = "users"."id" and b.kind <> 'piece')`,
    restaurations: sql<number>`(select count(*) from restaurations r where r.user_id = "users"."id")`,
    bloque: users.blockedAt, last_seen: users.lastSeen,
  }).from(users).orderBy(desc(users.createdAt)).limit(500);
  return {
    utilisateurs: Number(u.n), nouveaux_7j: Number(u7.n), nouveaux_30j: Number(u30.n),
    actifs_7j: Number(a7.n), actifs_jour: Number(a1.n),
    synchros_jour: Number(s1.n), synchros_7j: Number(s7.n), synchros_total: Number(sAll.n),
    sauvegardes: Number(b.n), anciennes: Number(old.n), octets: Number(b.octets ?? 0),
    restaurations_7j: Number(r7.n), restaurations_echouees_7j: Number(rKo.n), support_non_lus: Number(msgNl.n),
    par_app: Object.fromEntries(perApp.map((x) => [x.app, Number(x.n)])),
    par_app_actifs_7j: Object.fromEntries(perApp.map((x) => [x.app, Number(x.n7)])),
    par_app_sauvegardes: Object.fromEntries(perAppCopies.map((x) => [x.app, Number(x.n)])),
    bloques: Number(blocked.n),
    versions: versions.map((v) => ({ app: v.app, version: v.version, n: Number(v.n) })),
    par_jour: days,
    pays: countries.map((x) => ({ pays: x.pays, n: Number(x.n) })),
    derniers: latest.map((x) => ({
      ...x, synchros: Number(x.synchros), restaurations: Number(x.restaurations),
      apps: (x.apps ?? "").split(",").filter(Boolean).map((s) => { const [app, version, ...rest] = s.split(":"); return { app, version: version || null, dernier: rest.join(":") || null }; }),
      copies: (x.copies ?? "").split(",").filter(Boolean),
    })),
  };
}