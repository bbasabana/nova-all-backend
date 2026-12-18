import { migrate } from "./db.js";
import { ensureDefaultAdmin } from "./admin.js";

let started: Promise<void> | undefined;

/** Tables created or updated (drizzle/ migrations), then the default admin if there is none. Once per process. */
export function ready(): Promise<void> {
  started ??= (async () => {
    await migrate();
    const a = await ensureDefaultAdmin();
    if (a.created) console.log(`Admin par défaut créé : ${a.email}` + (a.file ? ` (mot de passe dans ${a.file})` : " (mot de passe : ADMIN_PASSWORD)"));
  })().catch((e) => { started = undefined; throw e; });
  return started;
}