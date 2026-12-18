export const dynamic = "force-dynamic";
import { route } from "@/lib/http";
import { stats } from "@/lib/stats";

export const GET = route("admin", async (_req, { db }) => Response.json(await stats(db)));