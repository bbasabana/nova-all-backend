import { and, eq } from "drizzle-orm";
import type { getDb } from "./db";
import { schema } from "./db";
import { ACCESS_SECONDS, REFRESH_DAYS, normEmail, randomToken, sha256, signAccess } from "./security";
import { body, place } from "./http";

type Db = Awaited<ReturnType<typeof getDb>>;
export type Creds = { email: string; secret: string; device: string | null; wrapPw: string | null; wrapPin: string | null; pinSecret: string | null };

const short = (v: unknown, max: number) => { const s = typeof v === "string" ? v.trim() : ""; return s && s.length <= max ? s : null; };

/** Something happened on an account: kept with the place and the PC, for the dashboard. */
export async function event(db: Db, req: Request, userId: string, type: string, device: string | null, app: string | null = null, detail: string | null = null) {
  const p = place(req);
  await db.insert(schema.evenements).values({ userId, type, device, app, detail, country: p.country, city: p.city });
  await db.update(schema.users).set({ lastSeen: new Date(), ...(p.country ? { lastCountry: p.country, lastCity: p.city } : {}) }).where(eq(schema.users.id, userId));
}

/** A new sign-in for a PC: a short access token and a one-use refresh token (stored hashed). */
export async function newSession(db: Db, userId: string, email: string) {
  const refresh = randomToken();
  await db.insert(schema.sessions).values({ userId, tokenHash: sha256(refresh), expiresAt: new Date(Date.now() + REFRESH_DAYS * 86400000) });
  return {
    access_token: await signAccess(userId, "user", email),
    refresh_token: refresh,
    expires_in: ACCESS_SECONDS,
    token_type: "bearer",
    user: { id: userId, email },
  };
}

const APP_NAMES = new Set(["argent", "taches", "notes", "auth"]);

/** The app that calls (headers X-Nova-App and X-Nova-Version, sent by the Windows apps). */
export function caller(req: Request): { app: string | null; version: string | null; device: string | null } {
  const a = (req.headers.get("x-nova-app") ?? "").trim().toLowerCase();
  const v = (req.headers.get("x-nova-version") ?? "").trim();
  const d = (req.headers.get("x-nova-device") ?? "").trim();
  return { app: APP_NAMES.has(a) ? a : null, version: /^[0-9][0-9.]{0,19}$/.test(v) ? v : null, device: d ? d.slice(0, 60) : null };
}

/**
 * The account uses this app: the first time, the app becomes "active" for it (event "première utilisation");
 * a new version is an update (event "mise à jour" with "3.14.0 → 3.15.0").
 */
export async function touchApp(db: Db, req: Request, userId: string) {
  const c = caller(req);
  if (!c.app) return;
  const ua = schema.userApps;
  const [had] = await db.select().from(ua).where(and(eq(ua.userId, userId), eq(ua.app, c.app))).limit(1);
  if (!had) {
    await db.insert(ua).values({ userId, app: c.app, version: c.version, device: c.device }).onConflictDoNothing();
    await event(db, req, userId, "première utilisation", c.device, c.app, c.version);
    return;
  }
  const now = new Date();
  // at most one write a minute per app (the apps call often)
  if (now.getTime() - new Date(had.lastAt).getTime() < 60000 && (!c.version || c.version === had.version)) return;
  await db.update(ua).set({ lastAt: now, ...(c.version ? { version: c.version } : {}), ...(c.device ? { device: c.device } : {}) }).where(and(eq(ua.userId, userId), eq(ua.app, c.app)));
  if (c.version && had.version && c.version !== had.version) await event(db, req, userId, "mise à jour", c.device, c.app, had.version + " → " + c.version);
}

/** A blocked account: the message the apps show. */
export function blockedMessage(reason: string | null) {
  return "Ton compte Nova est suspendu" + (reason ? " : " + reason : ".") + " Écris au support depuis l'application (bouton Aide) pour en savoir plus.";
}

export async function readCredentials(req: Request): Promise<Creds> {
  const b = await body<Record<string, unknown>>(req);
  return {
    email: normEmail(String(b?.email ?? "")), secret: String(b?.password ?? ""), device: short(b?.device, 60),
    wrapPw: short(b?.wrap_pw, 600), wrapPin: short(b?.wrap_pin, 600), pinSecret: short(b?.pin_secret, 200),
  };
}