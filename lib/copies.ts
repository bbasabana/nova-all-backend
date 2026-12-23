import { schema } from "./db";

export const APPS = new Set(["argent", "taches", "notes", "auth"]);
export const KINDS = new Set(["jour", "manuel", "ancienne", "piece"]);
/** "piece": a bill as a PDF or a photo, encrypted on the PC. Not a copy of the data: never listed with the copies. */
export const PIECE = "piece";
const s = schema.sauvegardes;
export const cols = { path: s.path, app: s.app, kind: s.kind, size: s.size, nb: s.nb, device: s.device, createdAt: s.createdAt, updatedAt: s.updatedAt };
export const row = (r: { path: string; app: string; kind: string; size: number; nb: number; device: string | null; createdAt: Date; updatedAt: Date }) => ({
  path: r.path, app: r.app, kind: r.kind, size: r.size, nb: r.nb, device: r.device,
  created_at: new Date(r.createdAt).toISOString(), updated_at: new Date(r.updatedAt).toISOString(),
});