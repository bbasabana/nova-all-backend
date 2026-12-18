export {};
// npm run db:migrate : create or update the tables and the default admin by hand (DATABASE_URL in the environment or .env).
process.loadEnvFile?.(".env");
const { ready } = await import("../lib/init");
const { database } = await import("../lib/db");
await ready();
console.log("Tables à jour.");
await (await database()).close();