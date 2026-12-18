import { eq } from "drizzle-orm";
import type { getDb } from "./db";
import { schema } from "./db";
import { ACCESS_SECONDS, REFRESH_DAYS, normEmail, randomToken, sha256, signAccess } from "./security";
import { body, place } from "./http";

type Db = Awaited<ReturnType<typeof getDb>>;
export type Creds = { email: string; secret: string; device: string | null; wrapPw: string | null; wrapPin: string | null; pinSecret: string | null };

const short = (v: unknown, max: number) => { const s = typeof v === "string" ? v.trim() : ""; return s && s.length <= max ? s : null; };

/** Something happened on an account: kept with the place and the PC, for the dashboard. */
export async function event(db: Db, req: Request, userId: string, type: string, device: string | null) {
  const p = place(req);
  await db.insert(schema.evenements).values({ userId, type, device, country: p.country, city: p.city });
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

export async function readCredentials(req: Request): Promise<Creds> {
  const b = await body<Record<string, unknown>>(req);
  return {
    email: normEmail(String(b?.email ?? "")), secret: String(b?.password ?? ""), device: short(b?.device, 60),
    wrapPw: short(b?.wrap_pw, 600), wrapPin: short(b?.wrap_pin, 600), pinSecret: short(b?.pin_secret, 200),
  };
}