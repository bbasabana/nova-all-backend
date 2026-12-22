import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { count, eq } from "drizzle-orm";
import { database, schema } from "./db";
import { clientSecret, hashSecret, normEmail } from "./security";

const g = globalThis as unknown as { __novaReady?: Promise<void> };

/**
 * The default admin: created when the "admins" table is empty.
 * E-mail: ADMIN_EMAIL (default admin@nova.local). Password: ADMIN_PASSWORD. Without it (not on Vercel),
 * one is made and written to .admin-mot-de-passe.txt next to the project (never in the logs).
 */
export async function ensureDefaultAdmin(): Promise<{ created: boolean; email: string; file?: string }> {
  const { db } = await database();
  const [{ n }] = await db.select({ n: count() }).from(schema.admins);
  const email = normEmail(process.env.ADMIN_EMAIL || "admin@nova.local");
  if (n > 0) return { created: false, email };
  let password = process.env.ADMIN_PASSWORD ?? "";
  let file: string | undefined;
  if (!password && process.env.VERCEL) {
    console.error("ADMIN_PASSWORD manque : ajoute-le dans les variables d'environnement de Vercel, puis redéploie. Aucun admin n'a été créé.");
    return { created: false, email };
  }
  if (!password) {
    password = crypto.randomBytes(12).toString("base64url");
    file = path.join(process.cwd(), ".admin-mot-de-passe.txt");
    fs.writeFileSync(file, `Tableau de bord Nova\nE-mail : ${email}\nMot de passe : ${password}\n\nChange-le après la première connexion, puis efface ce fichier.\n`, { mode: 0o600 });
  }
  await db.insert(schema.admins).values({ email, passwordHash: hashSecret(clientSecret(email, password)) }).onConflictDoNothing();
  return { created: true, email, file };
}

/** The database did not answer (asleep, restarting, connection cut), as opposed to a refused query. */
export function connectionLost(e: unknown): boolean {
  for (let x = e as { code?: string; cause?: unknown } | undefined, i = 0; x && i < 5; x = x.cause as typeof x, i++)
    if (/^(CONNECT_TIMEOUT|CONNECTION_(CLOSED|ENDED|DESTROYED)|ECONNREFUSED|ECONNRESET|ETIMEDOUT|EPIPE|ENOTFOUND|EAI_AGAIN|57P0[123]|08\w{3})$/.test(String(x.code ?? ""))) return true;
  return false;
}

/** Tables created or updated (drizzle/ migrations), then the default admin. Once per server instance. */
export function ready(): Promise<void> {
  g.__novaReady ??= (async () => {
    const { migrate } = await database();
    // a sleeping database needs a few seconds to wake up: try again before giving up
    for (let turn = 1; ; turn++) {
      try { await migrate(); break; }
      catch (e) { if (turn >= 3 || !connectionLost(e)) throw e; await new Promise((r) => setTimeout(r, 1500 * turn)); }
    }
    const a = await ensureDefaultAdmin();
    if (a.created) console.log(`Admin par défaut créé : ${a.email}` + (a.file ? ` (mot de passe dans ${a.file})` : " (mot de passe : ADMIN_PASSWORD)"));
  })().catch((e) => { g.__novaReady = undefined; throw e; });
  return g.__novaReady;
}

export async function setAdminSecret(id: string, secret: string) {
  const { db } = await database();
  await db.update(schema.admins).set({ passwordHash: hashSecret(secret) }).where(eq(schema.admins.id, id));
}
