import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { secureHeaders } from "hono/secure-headers";
import { and, count, countDistinct, desc, eq, gt, inArray, sql, sum } from "drizzle-orm";
import { db, schema } from "./db.ts";
import { setAdminSecret } from "./admin.ts";
import {
  ACCESS_SECONDS, DUMMY_HASH, REFRESH_DAYS, checkSecret, hashSecret, normEmail, randomToken,
  readAccess, sha256, signAccess, tooMany, validEmail,
} from "./security.ts";

const { users, sessions, sauvegardes, synchros, admins } = schema;
const APPS = new Set(["argent", "taches"]);
const KINDS = new Set(["jour", "manuel", "ancienne"]);
const here = path.dirname(fileURLToPath(import.meta.url));
const dashboard = path.join(here, "..", "public", "tableau-de-bord.html");

type Who = { sub: string; role: string; email: string };
export const app = new Hono<{ Variables: { who: Who } }>();

app.use("*", secureHeaders({ contentSecurityPolicy: undefined, crossOriginResourcePolicy: false }));

const fail = (c: Context, status: 400 | 401 | 403 | 404 | 409 | 413 | 429, error: string, message: string) => c.json({ error, message }, status);
const ip = (c: Context) => (c.req.header("x-forwarded-for") ?? "").split(",")[0].trim() || c.req.header("x-real-ip") || "local";

// ------------------------------------------------------------------ health and the dashboard
app.get("/api/sante", async (c) => {
  await db.execute(sql`select 1`);
  return c.json({ ok: true, service: "nova", heure: new Date().toISOString() });
});
const page = (c: Context) => c.html(fs.readFileSync(dashboard, "utf8"));
app.get("/", page);
app.get("/admin", page);

// ------------------------------------------------------------------ accounts
async function newSession(userId: string, email: string) {
  const refresh = randomToken();
  await db.insert(sessions).values({ userId, tokenHash: sha256(refresh), expiresAt: new Date(Date.now() + REFRESH_DAYS * 86400000) });
  await db.update(users).set({ lastSeen: new Date() }).where(eq(users.id, userId));
  return {
    access_token: await signAccess(userId, "user", email),
    refresh_token: refresh,
    expires_in: ACCESS_SECONDS,
    token_type: "bearer",
    user: { id: userId, email },
  };
}

async function readCredentials(c: Context) {
  const b = await c.req.json().catch(() => null) as { email?: string; password?: string } | null;
  return { email: normEmail(b?.email ?? ""), secret: String(b?.password ?? "") };
}

app.post("/api/auth/inscription", async (c) => {
  if (tooMany(ip(c))) return fail(c, 429, "rate_limit", "Trop d'essais : réessaie dans quelques minutes.");
  const { email, secret } = await readCredentials(c);
  if (!validEmail(email)) return fail(c, 400, "email_address_invalid", "Cette adresse e-mail n'est pas valide.");
  if (secret.length < 32) return fail(c, 400, "weak_password", "Mot de passe refusé.");
  if (process.env.SIGNUPS_OPEN === "false") return fail(c, 403, "signup_disabled", "La création de comptes est fermée pour le moment.");
  const made = await db.insert(users).values({ email, passwordHash: hashSecret(secret) }).onConflictDoNothing().returning({ id: users.id });
  if (made.length === 0) return fail(c, 409, "user_already_exists", "Un compte existe déjà avec cet e-mail.");
  return c.json(await newSession(made[0].id, email), 201);
});

app.post("/api/auth/connexion", async (c) => {
  if (tooMany(ip(c))) return fail(c, 429, "rate_limit", "Trop d'essais : réessaie dans quelques minutes.");
  const { email, secret } = await readCredentials(c);
  const [u] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  const ok = checkSecret(secret, u?.passwordHash ?? DUMMY_HASH);
  if (!u || !ok) return fail(c, 401, "invalid_credentials", "E-mail ou mot de passe incorrect.");
  return c.json(await newSession(u.id, u.email));
});

app.post("/api/auth/renouveler", async (c) => {
  const b = await c.req.json().catch(() => null) as { refresh_token?: string } | null;
  const h = sha256(String(b?.refresh_token ?? ""));
  const [s] = await db.select().from(sessions).where(and(eq(sessions.tokenHash, h), gt(sessions.expiresAt, new Date()))).limit(1);
  if (!s) return fail(c, 401, "invalid_refresh", "Ta connexion a expiré : reconnecte-toi.");
  await db.delete(sessions).where(eq(sessions.id, s.id));             // one use: a new token every time
  const [u] = await db.select().from(users).where(eq(users.id, s.userId)).limit(1);
  if (!u) return fail(c, 401, "invalid_refresh", "Ta connexion a expiré : reconnecte-toi.");
  return c.json(await newSession(u.id, u.email));
});

app.post("/api/auth/deconnexion", async (c) => {
  const b = await c.req.json().catch(() => null) as { refresh_token?: string } | null;
  if (b?.refresh_token) await db.delete(sessions).where(eq(sessions.tokenHash, sha256(b.refresh_token)));
  return c.json({ ok: true });
});

// ------------------------------------------------------------------ the copies (signed-in users only)
const user = async (c: Context, next: () => Promise<void>) => {
  const t = (c.req.header("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const who = await readAccess(t);
  if (!who || who.role !== "user") return fail(c, 401, "unauthorized", "Ta connexion a expiré : reconnecte-toi.");
  c.set("who", who);
  await next();
};

const row = (r: { path: string; app: string; kind: string; size: number; nb: number; device: string | null; createdAt: Date; updatedAt: Date }) => ({
  path: r.path, app: r.app, kind: r.kind, size: r.size, nb: r.nb, device: r.device,
  created_at: r.createdAt.toISOString(), updated_at: r.updatedAt.toISOString(),
});
const cols = { path: sauvegardes.path, app: sauvegardes.app, kind: sauvegardes.kind, size: sauvegardes.size, nb: sauvegardes.nb, device: sauvegardes.device, createdAt: sauvegardes.createdAt, updatedAt: sauvegardes.updatedAt };

app.get("/api/sauvegardes", user, async (c) => {
  const who = c.get("who");
  const a = c.req.query("app") ?? "";
  const where = APPS.has(a) ? and(eq(sauvegardes.userId, who.sub), eq(sauvegardes.app, a)) : eq(sauvegardes.userId, who.sub);
  const l = await db.select(cols).from(sauvegardes).where(where).orderBy(desc(sauvegardes.updatedAt)).limit(1000);
  return c.json(l.map(row));
});

const maxMb = Number(process.env.MAX_FICHIER_MO ?? 25);
app.put("/api/sauvegardes", user, bodyLimit({ maxSize: maxMb * 1024 * 1024, onError: (c) => fail(c, 413, "too_large", "Fichier trop gros.") }), async (c) => {
  const who = c.get("who");
  const q = c.req.query();
  const p = String(q.path ?? ""), appName = String(q.app ?? ""), kind = String(q.kind ?? "");
  if (!APPS.has(appName) || !KINDS.has(kind)) return fail(c, 400, "bad_request", "Application ou type de copie inconnu.");
  if (!p.startsWith(who.sub + "/" + appName + "/") || p.includes("..") || p.length > 300) return fail(c, 403, "forbidden", "Chemin refusé.");
  const data = Buffer.from(await c.req.arrayBuffer());
  if (data.length === 0) return fail(c, 400, "empty", "Fichier vide.");
  const when = q.updated_at && !isNaN(Date.parse(q.updated_at)) ? new Date(q.updated_at) : new Date();
  const values = { userId: who.sub, app: appName, kind, path: p, size: data.length, nb: Math.max(0, parseInt(q.nb ?? "0") || 0), device: (q.device ?? "").slice(0, 40) || null, data, updatedAt: when };
  const [r] = await db.insert(sauvegardes).values(values)
    .onConflictDoUpdate({ target: sauvegardes.path, set: { kind: values.kind, size: values.size, nb: values.nb, device: values.device, data, updatedAt: when }, setWhere: eq(sauvegardes.userId, who.sub) })
    .returning(cols);
  if (!r) return fail(c, 403, "forbidden", "Chemin refusé.");
  await db.insert(synchros).values({ userId: who.sub, app: appName, kind, size: data.length });
  await db.update(users).set({ lastSeen: new Date() }).where(eq(users.id, who.sub));
  return c.json(row(r));
});

app.get("/api/sauvegardes/fichier", user, async (c) => {
  const who = c.get("who");
  const [r] = await db.select({ data: sauvegardes.data }).from(sauvegardes)
    .where(and(eq(sauvegardes.path, c.req.query("path") ?? ""), eq(sauvegardes.userId, who.sub))).limit(1);
  if (!r) return fail(c, 404, "not_found", "Cette sauvegarde n'existe plus.");
  return c.body(new Uint8Array(r.data), 200, { "content-type": "application/octet-stream" });
});

app.post("/api/sauvegardes/supprimer", user, async (c) => {
  const who = c.get("who");
  const b = await c.req.json().catch(() => null) as { paths?: string[] } | null;
  const paths = (b?.paths ?? []).filter((x) => typeof x === "string").slice(0, 500);
  if (paths.length === 0) return c.json({ supprimees: 0 });
  const gone = await db.delete(sauvegardes).where(and(eq(sauvegardes.userId, who.sub), inArray(sauvegardes.path, paths))).returning({ path: sauvegardes.path });
  return c.json({ supprimees: gone.length });
});

/** Delete the whole account and every copy. */
app.post("/api/compte/supprimer", user, async (c) => {
  await db.delete(users).where(eq(users.id, c.get("who").sub));
  return c.json({ ok: true });
});

// ------------------------------------------------------------------ the dashboard
app.post("/api/admin/connexion", async (c) => {
  if (tooMany("admin|" + ip(c), 8)) return fail(c, 429, "rate_limit", "Trop d'essais : réessaie dans quelques minutes.");
  const { email, secret } = await readCredentials(c);
  const [a] = await db.select().from(admins).where(eq(admins.email, email)).limit(1);
  const ok = checkSecret(secret, a?.passwordHash ?? DUMMY_HASH);
  if (!a || !ok) return fail(c, 401, "invalid_credentials", "E-mail ou mot de passe incorrect.");
  await db.update(admins).set({ lastLogin: new Date() }).where(eq(admins.id, a.id));
  return c.json({ access_token: await signAccess(a.id, "admin", a.email, 8 * 3600), email: a.email });
});

const admin = async (c: Context, next: () => Promise<void>) => {
  const who = await readAccess((c.req.header("authorization") ?? "").replace(/^Bearer\s+/i, ""));
  if (!who || who.role !== "admin") return fail(c, 401, "unauthorized", "Reconnecte-toi.");
  c.set("who", who);
  await next();
};

app.post("/api/admin/mot-de-passe", admin, async (c) => {
  const b = await c.req.json().catch(() => null) as { password?: string } | null;
  if (String(b?.password ?? "").length < 32) return fail(c, 400, "weak_password", "Mot de passe refusé.");
  await setAdminSecret(c.get("who").sub, String(b!.password));
  return c.json({ ok: true });
});

app.get("/api/admin/stats", admin, async (c) => {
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
    one(db.select({ n: count(), octets: sum(sauvegardes.size) }).from(sauvegardes)),
    one(db.select({ n: count() }).from(sauvegardes).where(eq(sauvegardes.kind, "ancienne"))),
  ]);
  const perApp = await db.select({ app: sauvegardes.app, n: countDistinct(sauvegardes.userId) }).from(sauvegardes).groupBy(sauvegardes.app);
  const dayOf = (col: typeof synchros.at | typeof users.createdAt) => sql<string>`to_char(${col} at time zone 'UTC', 'YYYY-MM-DD')`;
  const syncDays = await db.select({ d: dayOf(synchros.at), n: count() }).from(synchros).where(gt(synchros.at, month)).groupBy(dayOf(synchros.at));
  const userDays = await db.select({ d: dayOf(users.createdAt), n: count() }).from(users).where(gt(users.createdAt, month)).groupBy(dayOf(users.createdAt));
  const days = [];
  for (let i = 29; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
    days.push({ jour: d, synchros: Number(syncDays.find((x) => x.d === d)?.n ?? 0), inscrits: Number(userDays.find((x) => x.d === d)?.n ?? 0) });
  }
  const latest = await db.select({
    email: users.email, created_at: users.createdAt,
    derniere: sql<string | null>`(select max(s.at) from synchros s where s.user_id = "users"."id")`,
    synchros: sql<number>`(select count(*) from synchros s where s.user_id = "users"."id")`,
    apps: sql<string | null>`(select string_agg(distinct b.app, ', ') from sauvegardes b where b.user_id = "users"."id")`,
  }).from(users).orderBy(desc(users.createdAt)).limit(50);
  return c.json({
    utilisateurs: Number(u.n), nouveaux_7j: Number(u7.n), nouveaux_30j: Number(u30.n),
    actifs_7j: Number(a7.n), actifs_jour: Number(a1.n),
    synchros_jour: Number(s1.n), synchros_7j: Number(s7.n), synchros_total: Number(sAll.n),
    sauvegardes: Number(b.n), anciennes: Number(old.n), octets: Number(b.octets ?? 0),
    par_app: Object.fromEntries(perApp.map((x) => [x.app, Number(x.n)])),
    par_jour: days,
    derniers: latest.map((x) => ({ ...x, synchros: Number(x.synchros) })),
  });
});

app.notFound((c) => fail(c, 404, "not_found", "Introuvable."));
app.onError((err, c) => {
  console.error(new Date().toISOString(), c.req.method, c.req.path, err);
  return c.json({ error: "server_error", message: "Le serveur a un problème. Réessaie plus tard." }, 500);
});
