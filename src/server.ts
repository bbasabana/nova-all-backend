import { serve } from "@hono/node-server";
import { app } from "./app.js";
import { ready } from "./init.js";

// a classic server (Docker, VPS, local): start-up first, then listen
await ready();
const port = Number(process.env.PORT ?? 3000);
serve({ fetch: app.fetch, port, hostname: process.env.HOST ?? "0.0.0.0" }, (i) => console.log(`Nova serveur prêt sur le port ${i.port}`));