import { migrate, closeDb } from "./db.js";
import { ensureDefaultAdmin } from "./admin.js";

await migrate();
const a = await ensureDefaultAdmin();
console.log("Tables à jour." + (a.created ? ` Admin par défaut créé : ${a.email}` + (a.file ? ` (mot de passe dans ${a.file})` : "") : ""));
await closeDb();
