import { serve } from "@hono/node-server";
import { app } from "./app.ts";
import { migrate } from "./db.ts";
import { ensureDefaultAdmin } from "./admin.ts";

// the tables are created or updated at every start (drizzle/ migrations), then the default admin if there is none
await migrate();
const a = await ensureDefaultAdmin();
if (a.created) console.log(`Admin par défaut créé : ${a.email}` + (a.file ? ` (mot de passe dans ${a.file})` : " (mot de passe : ADMIN_PASSWORD)"));

const port = Number(process.env.PORT ?? 3000);
serve({ fetch: app.fetch, port, hostname: process.env.HOST ?? "0.0.0.0" }, (i) => console.log(`Nova serveur prêt sur le port ${i.port}`));
