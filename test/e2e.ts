// End-to-end test of the server on a Postgres that runs inside Node (no real database touched).
//   npm test
process.env.DATABASE_URL = "pglite:memory";
process.env.JWT_SECRET = "test-secret-test-secret-test-secret-123456";
process.env.ADMIN_EMAIL = "admin@nova.local";
process.env.ADMIN_PASSWORD = "admin-test-123";

const { migrate, closeDb } = await import("../src/db.js");
const { ensureDefaultAdmin } = await import("../src/admin.js");
const { app } = await import("../src/app.js");
const { clientSecret } = await import("../src/security.js");

let ok = 0, bad = 0;
const check = (name: string, cond: boolean, extra = "") => { if (cond) ok++; else bad++; console.log((cond ? "  ✓ " : "  ✗ ") + name + (extra ? "  " + extra : "")); };
const call = (method: string, path: string, body?: unknown, token?: string, raw?: Uint8Array) =>
  app.request(path, {
    method,
    headers: { ...(raw ? { "content-type": "application/octet-stream" } : { "content-type": "application/json" }), ...(token ? { authorization: "Bearer " + token } : {}), "x-forwarded-for": "10.0.0." + Math.floor(Math.random() * 250) },
    body: raw ? (raw as unknown as BodyInit) : body ? JSON.stringify(body) : undefined,
  });

await migrate();
const first = await ensureDefaultAdmin();
const again = await ensureDefaultAdmin();
check("admin par défaut créé une seule fois", first.created && !again.created);

const r0 = await call("GET", "/api/sante");
check("santé", r0.status === 200);

// accounts
const s1 = clientSecret("Jean@Mail.com ", "motdepasse1");
let r = await call("POST", "/api/auth/inscription", { email: "jean@mail.com", password: s1 });
const j1 = await r.json() as any;
check("inscription", r.status === 201 && !!j1.access_token && !!j1.refresh_token && !!j1.user?.id);
r = await call("POST", "/api/auth/inscription", { email: "JEAN@mail.com", password: s1 });
check("même e-mail refusé", r.status === 409 && (await r.json() as any).error === "user_already_exists");
r = await call("POST", "/api/auth/inscription", { email: "pas-une-adresse", password: s1 });
check("e-mail invalide refusé", r.status === 400);
r = await call("POST", "/api/auth/connexion", { email: "jean@mail.com", password: clientSecret("jean@mail.com", "mauvais") });
check("mauvais mot de passe refusé", r.status === 401);
r = await call("POST", "/api/auth/connexion", { email: "jean@mail.com", password: s1 });
const j2 = await r.json() as any;
check("connexion", r.status === 200 && j2.user.id === j1.user.id);

// copies
const uid = j1.user.id as string;
const blob = new Uint8Array(5000).map((_, i) => (i * 37) % 256);
const p = `${uid}/argent/jour-2026-12-18.nova`;
r = await call("PUT", `/api/sauvegardes?path=${encodeURIComponent(p)}&app=argent&kind=jour&nb=412&device=pc1`, undefined, j2.access_token, blob);
const put = await r.json() as any;
check("envoi d'une copie", r.status === 200 && put.size === 5000 && put.nb === 412, JSON.stringify(put).slice(0, 80));
r = await call("PUT", `/api/sauvegardes?path=${encodeURIComponent(p)}&app=argent&kind=jour&nb=413&device=pc1`, undefined, j2.access_token, blob.slice(0, 4000));
check("même jour remplacé", r.status === 200 && (await r.json() as any).nb === 413);
r = await call("GET", "/api/sauvegardes?app=argent", undefined, j2.access_token);
const list = await r.json() as any[];
check("liste", r.status === 200 && list.length === 1 && list[0].size === 4000);
r = await call("GET", "/api/sauvegardes/fichier?path=" + encodeURIComponent(p), undefined, j2.access_token);
const back = new Uint8Array(await r.arrayBuffer());
check("récupération identique", r.status === 200 && back.length === 4000 && back.every((b, i) => b === blob[i]));
r = await call("PUT", `/api/sauvegardes?path=${encodeURIComponent("autre-id/argent/x.nova")}&app=argent&kind=jour`, undefined, j2.access_token, blob);
check("chemin d'un autre refusé", r.status === 403);
r = await call("GET", "/api/sauvegardes", undefined, "faux");
check("sans connexion refusé", r.status === 401);

// another user cannot see or overwrite
r = await call("POST", "/api/auth/inscription", { email: "marie@mail.com", password: clientSecret("marie@mail.com", "secret-marie") });
const m = await r.json() as any;
r = await call("GET", "/api/sauvegardes/fichier?path=" + encodeURIComponent(p), undefined, m.access_token);
check("un autre ne lit pas la copie", r.status === 404);
r = await call("GET", "/api/sauvegardes", undefined, m.access_token);
check("un autre ne la voit pas", (await r.json() as any[]).length === 0);

// refresh (one use)
r = await call("POST", "/api/auth/renouveler", { refresh_token: j2.refresh_token });
const j3 = await r.json() as any;
check("renouvellement", r.status === 200 && !!j3.access_token && j3.refresh_token !== j2.refresh_token);
r = await call("POST", "/api/auth/renouveler", { refresh_token: j2.refresh_token });
check("ancien jeton refusé", r.status === 401);

// delete
r = await call("POST", "/api/sauvegardes/supprimer", { paths: [p] }, j3.access_token);
check("suppression", (await r.json() as any).supprimees === 1);
await call("PUT", `/api/sauvegardes?path=${encodeURIComponent(`${uid}/taches/jour-2026-12-18.nova`)}&app=taches&kind=jour&nb=20`, undefined, j3.access_token, blob);
await call("PUT", `/api/sauvegardes?path=${encodeURIComponent(`${uid}/argent/ancienne-1.nova`)}&app=argent&kind=ancienne&nb=300`, undefined, j3.access_token, blob);

// dashboard
r = await call("GET", "/api/admin/stats", undefined, j3.access_token);
check("un utilisateur n'ouvre pas le tableau de bord", r.status === 401);
r = await call("POST", "/api/admin/connexion", { email: "admin@nova.local", password: clientSecret("admin@nova.local", "mauvais") });
check("admin : mauvais mot de passe refusé", r.status === 401);
r = await call("POST", "/api/admin/connexion", { email: "admin@nova.local", password: clientSecret("admin@nova.local", "admin-test-123") });
const ad = await r.json() as any;
check("admin : connexion", r.status === 200 && !!ad.access_token);
r = await call("GET", "/api/admin/stats", undefined, ad.access_token);
const st = await r.json() as any;
check("statistiques", r.status === 200 && st.utilisateurs === 2 && st.sauvegardes === 2 && st.anciennes === 1 && st.synchros_total === 4 && st.par_jour.length === 30 && st.derniers.length === 2,
  JSON.stringify({ u: st.utilisateurs, s: st.sauvegardes, a: st.anciennes, sy: st.synchros_total, apps: st.par_app, jour: st.par_jour.at(-1) }));
r = await call("POST", "/api/admin/mot-de-passe", { password: clientSecret("admin@nova.local", "nouveau-mdp-456") }, ad.access_token);
check("admin : changer le mot de passe", r.status === 200);
r = await call("POST", "/api/admin/connexion", { email: "admin@nova.local", password: clientSecret("admin@nova.local", "nouveau-mdp-456") });
check("admin : nouveau mot de passe accepté", r.status === 200);
r = await call("GET", "/");
check("page du tableau de bord", r.status === 200 && (await r.text()).includes("Tableau de bord"));

// account deletion takes everything with it
r = await call("POST", "/api/compte/supprimer", {}, j3.access_token);
r = await call("GET", "/api/admin/stats", undefined, ad.access_token);
const st2 = await r.json() as any;
check("compte supprimé avec ses copies", st2.utilisateurs === 1 && st2.sauvegardes === 0);

await closeDb();
console.log(`\n${ok} réussis, ${bad} échoués`);
process.exit(bad ? 1 : 0);
