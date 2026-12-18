import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { count } from "drizzle-orm";
import { db, schema } from "./db.js";
import { clientSecret, hashSecret, normEmail } from "./security.js";

/**
 * The default admin: created at start-up when the "admins" table is empty.
 * E-mail: ADMIN_EMAIL (default admin@nova.local). Password: ADMIN_PASSWORD; if it is not set, one is made
 * and written to the file .admin-mot-de-passe.txt next to the server (never in the logs).
 */
export async function ensureDefaultAdmin(): Promise<{ created: boolean; email: string; file?: string }> {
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
    file = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", ".admin-mot-de-passe.txt");
    fs.writeFileSync(file, `Tableau de bord Nova\nE-mail : ${email}\nMot de passe : ${password}\n\nChange-le après la première connexion, puis efface ce fichier.\n`, { mode: 0o600 });
  }
  await db.insert(schema.admins).values({ email, passwordHash: hashSecret(clientSecret(email, password)) }).onConflictDoNothing();
  return { created: true, email, file };
}

/** Change an admin's password (the dashboard sends the derived value, like the apps). */
export async function setAdminSecret(id: string, secret: string) {
  const { eq } = await import("drizzle-orm");
  await db.update(schema.admins).set({ passwordHash: hashSecret(secret) }).where(eq(schema.admins.id, id));
}
