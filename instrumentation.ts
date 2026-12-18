// Runs once when a server instance starts: tables and default admin are ready before the first visitor.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || !process.env.DATABASE_URL) return;
  try { const { ready } = await import("./lib/init"); await ready(); }
  catch (e) { console.error("Nova : démarrage de la base impossible (les routes réessaieront)", e); }
}