// Vercel: every request comes here (see vercel.json); the same app as the classic server.
import { app } from "../src/app.js";
import { ready } from "../src/init.js";

async function handle(request: Request): Promise<Response> {
  try { await ready(); }
  catch (e) {
    console.error("démarrage", e);
    return Response.json({ error: "server_error", message: "Le serveur n'arrive pas à joindre sa base de données." }, { status: 503 });
  }
  return app.fetch(request);
}

export const GET = handle, POST = handle, PUT = handle, DELETE = handle, PATCH = handle, OPTIONS = handle, HEAD = handle;