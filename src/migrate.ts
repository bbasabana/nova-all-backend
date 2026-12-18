import { migrate, closeDb } from "./db.ts";
import { ensureDefaultAdmin } from "./admin.ts";

await migrate();
const a = await ensureDefaultAdmin();
console.log("Tables à jour." + (a.created ? ` Admin par défaut créé : ${a.email}` + (a.file ? ` (mot de passe dans ${a.file})` : "") : ""));
await closeDb();
