// End-to-end test of the running server (next start / next dev), over HTTP.
//   1. start it on a test database:  DATABASE_URL=pglite:./test-data  ADMIN_PASSWORD=admin-test-123  npm run build && npm start
//   2. npm test   (NOVA_URL=http://localhost:3000 by default)
import crypto from "node:crypto";
const BASE = process.env.NOVA_URL ?? "http://localhost:3000";
const clientSecret = (email: string, password: string) => crypto.pbkdf2Sync(password, "nova.auth|" + email.trim().toLowerCase(), 100000, 32, "sha256").toString("base64");
let ok = 0, bad = 0;
const check = (name: string, cond: boolean, extra = "") => { if (cond) ok++; else bad++; console.log((cond ? "  ✓ " : "  ✗ ") + name + (extra ? "  " + extra : "")); };
const call = (method: string, path: string, body?: unknown, token?: string, raw?: Uint8Array) =>
  fetch(BASE + path, {
    method,
    headers: { ...(raw ? { "content-type": "application/octet-stream" } : { "content-type": "application/json" }), ...(token ? { authorization: "Bearer " + token } : {}), "x-forwarded-for": "10.0.0." + Math.floor(Math.random() * 250) },
    body: raw ? (raw as unknown as BodyInit) : body ? JSON.stringify(body) : undefined,
  });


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

// a bill (PDF or photo): kept apart from the copies
const pp = `${uid}/argent/piece-abc.nova`;
r = await call("PUT", `/api/sauvegardes?path=${encodeURIComponent(pp)}&app=argent&kind=piece&nb=1&device=pc1`, undefined, j2.access_token, blob);
check("facture jointe envoyée", r.status === 200);
r = await call("GET", "/api/sauvegardes?app=argent", undefined, j2.access_token);
check("elle n'est pas dans la liste des sauvegardes", (await r.json() as any[]).every((x) => x.kind !== "piece"));
r = await call("GET", "/api/sauvegardes?app=argent&kind=piece", undefined, j2.access_token);
check("elle est dans la liste des factures jointes", (await r.json() as any[]).length === 1);
r = await call("GET", "/api/sauvegardes/fichier?path=" + encodeURIComponent(pp), undefined, j2.access_token);
check("facture jointe récupérée", r.status === 200 && new Uint8Array(await r.arrayBuffer()).length === 5000);
r = await call("POST", "/api/sauvegardes/supprimer", { paths: [pp] }, j2.access_token);
check("facture jointe supprimée", (await r.json() as any).supprimees === 1);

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
check("ancien jeton encore bon 2 minutes (deux apps du même PC)", r.status === 200);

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
check("page d'accueil = connexion admin", r.status === 200 && (await r.text()).includes("Tableau de bord Nova"));
r = await call("GET", "/admin");
check("ancienne adresse /admin renvoie à l'accueil", r.status === 200 && r.url.endsWith("/"));

// forgotten password: the code of Nova Argent gives the key back, then a new password
const kin = (path: string, b: unknown) => fetch(BASE + path, { method: "POST", headers: { "content-type": "application/json", "x-vercel-ip-country": "CD", "x-vercel-ip-city": "Kinshasa", "x-forwarded-for": "10.1.0." + Math.floor(Math.random() * 250) }, body: JSON.stringify(b) });
const pinOk = clientSecret("paul@mail.com", "pin:4821"), pinBad = clientSecret("paul@mail.com", "pin:0000");
r = await kin("/api/auth/inscription", { email: "paul@mail.com", password: clientSecret("paul@mail.com", "ancien-mdp"), wrap_pw: "SCELLE-MDP", wrap_pin: "SCELLE-CODE", pin_secret: pinOk, device: "PC de Paul" });
const pj = await r.json() as any;
check("inscription avec code de récupération", r.status === 201 && pj.recuperation === true);
r = await kin("/api/auth/connexion", { email: "paul@mail.com", password: clientSecret("paul@mail.com", "ancien-mdp") });
const pj2 = await r.json() as any;
check("connexion rend la clé scellée", r.status === 200 && pj2.wrap_pw === "SCELLE-MDP" && pj2.recuperation === true);
r = await kin("/api/auth/recuperer", { email: "paul@mail.com", pin_secret: pinBad });
check("code faux refusé", r.status === 401 && (await r.json() as any).message.includes("encore 4"));
r = await kin("/api/auth/recuperer", { email: "paul@mail.com", pin_secret: pinOk });
const rec = await r.json() as any;
check("bon code : clé et jeton", r.status === 200 && rec.wrap_pin === "SCELLE-CODE" && !!rec.reset_token);
r = await kin("/api/auth/nouveau-mot-de-passe", { reset_token: j2.access_token, password: clientSecret("paul@mail.com", "x"), wrap_pw: "Z" });
check("jeton ordinaire refusé pour changer le mot de passe", r.status === 401);
r = await kin("/api/auth/nouveau-mot-de-passe", { reset_token: rec.reset_token, password: clientSecret("paul@mail.com", "nouveau-mdp"), wrap_pw: "SCELLE-MDP-2", device: "Autre PC" });
check("nouveau mot de passe", r.status === 200 && !!(await r.json() as any).access_token);
r = await call("POST", "/api/auth/renouveler", { refresh_token: pj2.refresh_token });
check("les autres PC sont déconnectés", r.status === 401);
r = await kin("/api/auth/connexion", { email: "paul@mail.com", password: clientSecret("paul@mail.com", "ancien-mdp") });
check("ancien mot de passe refusé", r.status === 401);
r = await kin("/api/auth/connexion", { email: "paul@mail.com", password: clientSecret("paul@mail.com", "nouveau-mdp") });
const pj3 = await r.json() as any;
check("nouveau mot de passe accepté, nouvelle clé scellée", r.status === 200 && pj3.wrap_pw === "SCELLE-MDP-2" && !!pj3.mot_de_passe_change);
r = await call("POST", "/api/compte/recuperation", { pin_secret: clientSecret("paul@mail.com", "pin:7777"), wrap_pin: "SCELLE-CODE-2", device: "Autre PC" }, pj3.access_token);
check("nouveau code enregistré", r.status === 200);
for (let i = 0; i < 5; i++) r = await kin("/api/auth/recuperer", { email: "paul@mail.com", pin_secret: pinBad });
check("5 codes faux : bloqué", r.status === 401 && (await r.json() as any).message.includes("bloquée"));
r = await kin("/api/auth/recuperer", { email: "paul@mail.com", pin_secret: clientSecret("paul@mail.com", "pin:7777") });
check("même le bon code attend la fin du blocage", r.status === 429);
r = await call("GET", "/api/admin/stats", undefined, ad.access_token);
const st3 = await r.json() as any;
const paul = st3.derniers.find((u: any) => u.email === "paul@mail.com");
check("admin : pays des comptes", paul?.pays === "CD" && paul?.ville === "Kinshasa" && st3.pays.some((p: any) => p.pays === "CD"));
r = await call("GET", "/api/admin/utilisateur?id=" + paul?.id, undefined, ad.access_token);
const det = await r.json() as any;
const types = det.journal?.map((j: any) => j.type) ?? [];
check("admin : fiche d'un compte", r.status === 200 && det.email === "paul@mail.com" && det.recuperation && types.includes("inscription") && types.includes("nouveau mot de passe") && types.includes("code faux") && det.journal.filter((j: any) => j.type !== "code de récupération").every((j: any) => j.pays === "CD"), types.slice(0, 5).join(", "));
r = await call("GET", "/api/admin/utilisateur?id=" + paul?.id, undefined, pj3.access_token);
check("un utilisateur n'ouvre pas la fiche", r.status === 401);
r = await call("GET", "/api/admin/sauvegardes", undefined, ad.access_token);
const allc = await r.json() as any;
check("admin : toutes les sauvegardes", r.status === 200 && allc.sauvegardes.length > 0 && allc.sauvegardes.every((c: any) => c.email && c.user_id && !("data" in c)), String(allc.sauvegardes?.length));
r = await call("GET", "/api/admin/activite", undefined, ad.access_token);
const act = await r.json() as any;
check("admin : activité de tous", r.status === 200 && act.activite.some((a: any) => a.type === "inscription") && act.activite.some((a: any) => a.type === "sauvegarde") && act.activite.every((a: any) => a.email));
r = await call("GET", "/api/admin/sauvegardes", undefined, pj3.access_token);
check("un utilisateur ne voit pas les sauvegardes des autres", r.status === 401);

// Nova Notes copies, restore history, recommended copy
r = await call("PUT", `/api/sauvegardes?path=${encodeURIComponent(`${uid}/notes/jour-2026-12-18.nova`)}&app=notes&kind=jour&nb=57&device=pc-notes`, undefined, j3.access_token, blob);
check("Nova Notes : copie acceptée", r.status === 200);
const tpath = `${uid}/taches/jour-2026-12-18.nova`;
r = await call("POST", "/api/sauvegardes/restauration", { app: "taches", path: tpath, kind: "jour", copy_at: "2026-12-18T08:00:00Z", ok: false, error: "La copie ne s'ouvre pas", source: "manuelle", device: "pc1" }, j3.access_token);
check("restauration échouée notée", r.status === 200);
r = await call("POST", "/api/sauvegardes/restauration", { app: "notes", path: `autre/notes/x.nova`, ok: true }, j3.access_token);
check("restauration d'une copie d'un autre refusée", r.status === 403);
r = await call("POST", "/api/admin/conseil", { user_id: uid, path: tpath }, ad.access_token);
check("admin : conseiller une copie", r.status === 200);
r = await call("GET", "/api/sauvegardes?app=taches", undefined, j3.access_token);
check("l'app voit la copie conseillée", (await r.json() as any[]).some((c) => c.path === tpath && c.conseillee));
r = await call("POST", "/api/admin/conseil", { user_id: uid, path: tpath }, j3.access_token);
check("un utilisateur ne peut pas conseiller", r.status === 401);
r = await call("POST", "/api/sauvegardes/restauration", { app: "taches", path: tpath, kind: "jour", ok: true, source: "manuelle", device: "pc1" }, j3.access_token);
r = await call("GET", "/api/sauvegardes?app=taches", undefined, j3.access_token);
check("conseil effacé une fois restaurée", !(await r.json() as any[]).some((c) => c.conseillee));
r = await call("GET", "/api/admin/utilisateur?id=" + uid, undefined, ad.access_token);
const du = await r.json() as any;
check("admin : historique des restaurations", du.restaurations?.length === 2 && du.restaurations.some((x: any) => !x.ok && x.erreur) && du.journal.some((j: any) => j.type === "restauration échouée"));
r = await call("GET", "/api/admin/stats", undefined, ad.access_token);
const st4 = await r.json() as any;
check("admin : Nova Notes et restaurations comptées", st4.par_app_sauvegardes.notes === 1 && st4.restaurations_7j === 2 && st4.restaurations_echouees_7j === 1);

// support chat
r = await call("POST", "/api/support", { texte: "Bonjour, ma restauration ne marche pas", app: "taches", device: "pc1" }, j3.access_token);
const m1 = await r.json() as any;
check("support : message envoyé", r.status === 200 && m1.de === "moi");
r = await call("POST", "/api/support", { texte: "   " }, j3.access_token);
check("support : message vide refusé", r.status === 400);
r = await call("GET", "/api/admin/support", undefined, ad.access_token);
const cv = await r.json() as any;
check("admin : conversation en attente", cv.conversations?.[0]?.user_id === uid && cv.conversations[0].non_lus === 1);
r = await call("GET", "/api/admin/support?id=" + uid, undefined, ad.access_token);
check("admin : lire la conversation", (await r.json() as any).messages?.length === 1);
r = await call("POST", "/api/admin/support", { user_id: uid, texte: "Restaure la copie conseillée en tête de liste." }, ad.access_token);
check("admin : réponse envoyée", r.status === 200);
r = await call("GET", "/api/support?depuis=" + m1.id + "&lu=0", undefined, j3.access_token);
const rep = await r.json() as any;
check("l'app reçoit la réponse (non lue)", rep.messages?.length === 1 && rep.messages[0].de === "support" && rep.non_lus === 1);
r = await call("GET", "/api/support", undefined, j3.access_token);
r = await call("GET", "/api/support?lu=0", undefined, j3.access_token);
check("réponse marquée lue à l'ouverture du chat", (await r.json() as any).non_lus === 0);
r = await call("GET", "/api/admin/support", undefined, j3.access_token);
check("un utilisateur ne voit pas le support des autres", r.status === 401);
r = await call("GET", "/api/admin/activite", undefined, ad.access_token);
check("admin : restaurations dans l'activité", (await r.json() as any).activite.some((a: any) => a.type === "restauration échouée" && a.erreur));

// apps of an account, updates, block, download
const asApp = (app: string, version: string, method: string, path: string, token: string) =>
  fetch(BASE + path, { method, headers: { authorization: "Bearer " + token, "x-nova-app": app, "x-nova-version": version, "x-nova-device": "pc-test" } });
r = await asApp("auth", "3.15.0", "GET", "/api/sauvegardes?app=auth", j3.access_token);
check("app : Nova Authentificateur associée", r.status === 200);
r = await asApp("auth", "3.16.0", "GET", "/api/sauvegardes?app=auth", j3.access_token);
r = await call("GET", "/api/admin/utilisateur?id=" + uid, undefined, ad.access_token);
const du2 = await r.json() as any;
check("admin : apps du compte avec version", du2.apps?.some((a: any) => a.app === "auth" && a.version === "3.16.0") && !du2.apps.some((a: any) => a.app === "argent"));
check("admin : mise à jour notée", du2.journal.some((j: any) => j.type === "mise à jour" && j.app === "auth" && j.detail === "3.15.0 → 3.16.0") && du2.journal.some((j: any) => j.type === "première utilisation" && j.app === "auth"));
r = await call("GET", "/api/admin/stats", undefined, ad.access_token);
const st5 = await r.json() as any;
check("admin : comptes par app et versions", st5.par_app.auth === 1 && st5.versions.some((v: any) => v.app === "auth" && v.version === "3.16.0") && st5.derniers.find((u: any) => u.id === uid)?.apps.some((a: any) => a.app === "auth"));
r = await call("GET", "/api/admin/copie?user_id=" + uid + "&path=" + encodeURIComponent(tpath), undefined, ad.access_token);
check("admin : télécharger une copie", r.status === 200 && (r.headers.get("content-disposition") ?? "").includes("attachment") && (await r.arrayBuffer()).byteLength > 0);
r = await call("GET", "/api/admin/copie?user_id=" + uid + "&path=" + encodeURIComponent(tpath), undefined, j3.access_token);
check("un utilisateur ne télécharge pas par l'admin", r.status === 401);
r = await call("POST", "/api/admin/bloquer", { user_id: uid, bloquer: true, raison: "test" }, ad.access_token);
check("admin : bloquer", r.status === 200);
r = await call("GET", "/api/sauvegardes?app=taches", undefined, j3.access_token);
check("bloqué : plus de sauvegardes", r.status === 403 && (await r.json() as any).error === "account_blocked");
r = await call("POST", "/api/auth/connexion", { email: "jean@mail.com", password: s1 });
check("bloqué : connexion refusée", r.status === 403);
r = await call("POST", "/api/support", { texte: "Pourquoi suis-je bloqué ?" }, j3.access_token);
check("bloqué : le support reste ouvert", r.status === 200);
r = await call("GET", "/api/admin/stats", undefined, ad.access_token);
check("admin : comptes bloqués comptés", (await r.json() as any).bloques === 1);
r = await call("POST", "/api/admin/bloquer", { user_id: uid, bloquer: false }, ad.access_token);
r = await call("POST", "/api/auth/connexion", { email: "jean@mail.com", password: s1 });
const j4 = await r.json() as any;
check("débloqué : connexion à nouveau", r.status === 200 && !!j4.access_token);
j3.access_token = j4.access_token;

// admin: delete one copy, go back to a date, reset to zero; the app sees the reset marker
const putNotes = (name: string, at: string) => call("PUT", `/api/sauvegardes?path=${encodeURIComponent(`${uid}/notes/${name}.nova`)}&app=notes&kind=manuel&nb=3&device=pc1&updated_at=${at}`, undefined, j3.access_token, blob);
await putNotes("manuel-a", "2026-12-12T05:00:00Z"); await putNotes("manuel-b", "2026-12-12T09:00:00Z"); await putNotes("manuel-c", "2026-12-13T09:00:00Z");
r = await call("GET", "/api/sauvegardes?app=notes", undefined, j3.access_token);
check("pas de remise à zéro au début", r.headers.get("x-nova-reset") === null);
const nNotes = (await r.json() as any[]).length;
r = await call("POST", "/api/admin/sauvegarde-supprimer", { user_id: uid, path: `${uid}/notes/manuel-c.nova` }, ad.access_token);
check("admin : supprimer une sauvegarde", r.status === 200);
r = await call("POST", "/api/admin/sauvegarde-supprimer", { user_id: uid, path: `${uid}/notes/manuel-c.nova` }, ad.access_token);
check("supprimer deux fois : introuvable", r.status === 404);
r = await call("POST", "/api/admin/reinitialiser", { user_id: uid, app: "notes", mode: "date", depuis: "2026-12-12T06:00:00Z" }, ad.access_token);
const rd = await r.json() as any;
check("admin : revenir à une date", r.status === 200 && rd.supprimees === nNotes - 2, JSON.stringify(rd));
r = await call("GET", "/api/sauvegardes?app=notes", undefined, j3.access_token);
const left = await r.json() as any[];
check("seule la copie d'avant reste", left.length === 1 && left[0].path.endsWith("manuel-a.nova"));
check("l'app reçoit la remise (date)", /\|date$/.test(r.headers.get("x-nova-reset") ?? ""), r.headers.get("x-nova-reset") ?? "");
r = await call("POST", "/api/admin/reinitialiser", { user_id: uid, app: "notes", mode: "date", depuis: "2099-01-01T00:00:00Z" }, ad.access_token);
check("date dans le futur refusée", r.status === 400);
r = await call("POST", "/api/admin/reinitialiser", { user_id: uid, app: "notes", mode: "zero" }, j3.access_token);
check("un utilisateur ne peut pas réinitialiser", r.status === 401);
r = await call("POST", "/api/admin/reinitialiser", { user_id: uid, app: "toutes", mode: "zero" }, ad.access_token);
check("admin : tout remettre à zéro", r.status === 200);
r = await call("GET", "/api/sauvegardes", undefined, j3.access_token);
check("plus aucune sauvegarde", (await r.json() as any[]).length === 0);
r = await call("POST", "/api/admin/reinitialiser", { user_id: uid, app: "notes", mode: "zero" }, ad.access_token);
check("rien à réinitialiser : refusé", r.status === 409);
r = await call("GET", "/api/sauvegardes?app=taches", undefined, j3.access_token);
check("l'app reçoit la remise (zéro)", /\|zero$/.test(r.headers.get("x-nova-reset") ?? ""));
r = await call("GET", "/api/admin/utilisateur?id=" + uid, undefined, ad.access_token);
check("admin : réinitialisation dans l'historique", (await r.json() as any).journal.some((j: any) => j.type === "réinitialisation" && j.app === "notes"));

// account deletion takes everything with it
r = await call("POST", "/api/compte/supprimer", {}, j3.access_token);
r = await call("GET", "/api/admin/stats", undefined, ad.access_token);
const st2 = await r.json() as any;
check("compte supprimé avec ses copies", st2.utilisateurs === 2 && st2.sauvegardes === 0);

console.log(`\n${ok} réussis, ${bad} échoués`);
process.exit(bad ? 1 : 0);
