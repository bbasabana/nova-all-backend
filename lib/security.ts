import crypto from "node:crypto";
import { SignJWT, jwtVerify } from "jose";

/**
 * The apps never send the password: they send base64(PBKDF2-SHA256(password, "nova.auth|" + email, 100 000)).
 * The server hashes that value again (scrypt, own salt), so the database holds nothing reusable.
 */
export function clientSecret(email: string, password: string): string {
  return crypto.pbkdf2Sync(password, "nova.auth|" + normEmail(email), 100000, 32, "sha256").toString("base64");
}

export function normEmail(e: string): string { return (e ?? "").trim().toLowerCase(); }
export function validEmail(e: string): boolean { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) && e.length <= 200; }

export function hashSecret(secret: string): string {
  const salt = crypto.randomBytes(16);
  const h = crypto.scryptSync(secret, salt, 32, { N: 16384, r: 8, p: 1 });
  return `scrypt$16384$${salt.toString("base64")}$${h.toString("base64")}`;
}

export function checkSecret(secret: string, stored: string): boolean {
  const [alg, n, salt, hash] = (stored ?? "").split("$");
  if (alg !== "scrypt" || !salt || !hash) return false;
  const h = crypto.scryptSync(secret ?? "", Buffer.from(salt, "base64"), 32, { N: Number(n), r: 8, p: 1 });
  const want = Buffer.from(hash, "base64");
  return want.length === h.length && crypto.timingSafeEqual(h, want);
}

/** A hash that costs the same time, for unknown e-mails (no way to tell who has an account). */
export const DUMMY_HASH = hashSecret(crypto.randomBytes(32).toString("base64"));

export function randomToken(): string { return crypto.randomBytes(32).toString("base64url"); }
export function sha256(s: string): string { return crypto.createHash("sha256").update(s).digest("base64"); }

function key(): Uint8Array {
  const s = process.env.JWT_SECRET ?? "";
  if (s.length < 32) throw new Error("JWT_SECRET manque ou trop court (32 caractères au moins)");
  return new TextEncoder().encode(s);
}

export const ACCESS_SECONDS = 3600;
export const REFRESH_DAYS = 90;

export async function signAccess(sub: string, role: "user" | "admin" | "reset", email: string, seconds = ACCESS_SECONDS): Promise<string> {
  return new SignJWT({ role, email }).setProtectedHeader({ alg: "HS256" }).setSubject(sub)
    .setIssuedAt().setExpirationTime(Math.floor(Date.now() / 1000) + seconds).setIssuer("nova").sign(key());
}

export async function readAccess(token: string): Promise<{ sub: string; role: string; email: string } | null> {
  try {
    const { payload } = await jwtVerify(token, key(), { issuer: "nova" });
    return { sub: String(payload.sub), role: String(payload.role), email: String(payload.email) };
  } catch { return null; }
}

/** A few tries per minute per address, for sign-up and sign-in. */
const hits = new Map<string, number[]>();
export function tooMany(ip: string, max = 12, windowMs = 60000): boolean {
  const now = Date.now();
  const l = (hits.get(ip) ?? []).filter((t) => now - t < windowMs);
  l.push(now);
  hits.set(ip, l);
  if (hits.size > 5000) for (const [k, v] of hits) if (v.every((t) => now - t > windowMs)) hits.delete(k);
  return l.length > max;
}
