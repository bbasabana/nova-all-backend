"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { NovaLogo, Icon } from "./logo";

type Day = { jour: string; synchros: number; inscrits: number };
type AppUse = { app: string; version: string | null; dernier: string | null };
type UserRow = { id: string; email: string; created_at: string; derniere: string | null; derniere_copie: string | null; synchros: number; restaurations: number; apps: AppUse[]; copies: string[]; pays: string | null; ville: string | null; recuperation: boolean; bloque: string | null; last_seen: string | null };
type Stats = {
  utilisateurs: number; nouveaux_7j: number; nouveaux_30j: number; actifs_7j: number; actifs_jour: number;
  synchros_jour: number; synchros_7j: number; synchros_total: number; sauvegardes: number; anciennes: number; octets: number;
  restaurations_7j: number; restaurations_echouees_7j: number; support_non_lus: number;
  par_app: Record<string, number>; par_app_actifs_7j: Record<string, number>; par_app_sauvegardes: Record<string, number>; bloques: number;
  versions: { app: string; version: string | null; n: number }[];
  par_jour: Day[]; derniers: UserRow[]; pays: { pays: string | null; n: number }[];
};

const fr = new Intl.NumberFormat("fr-FR");
const APP_NAMES: Record<string, string> = { argent: "Argent", taches: "Tâches", notes: "Notes", auth: "Authentificateur" };
const APPS = ["argent", "taches", "notes", "auth"] as const;
type AppId = typeof APPS[number];
const APP_COLORS: Record<string, string> = { argent: "#0e9f6e", taches: "#4f46e5", notes: "#7c4dff", auth: "#1f5bff" };
/** The four apps of an account: the ones it uses (coloured, with the version), the others faded. */
const AppDots = ({ apps }: { apps: AppUse[] }) => (
  <span className="appdots">{APPS.map((a) => { const u = apps.find((x) => x.app === a); return (
    <span key={a} className={"appdot" + (u ? " on" : "")} style={u ? { borderColor: APP_COLORS[a], color: APP_COLORS[a] } : undefined} title={u ? `Nova ${appName(a)} · ${u.version ? "v" + u.version : "version inconnue"}${u.dernier ? " · utilisée le " + when(u.dernier) : ""}` : `Nova ${appName(a)} : pas utilisée`}>
      {appName(a)}{u?.version ? <small>{u.version}</small> : null}
    </span>); })}</span>
);
const appName = (a: string | null) => (a ? APP_NAMES[a] ?? a : "");
const AppTag = ({ a }: { a: string }) => <span className={`tag tag-${a}`}>{appName(a)}</span>;

/** Like the apps: the password never leaves the browser, only PBKDF2-SHA256(password, "nova.auth|" + email). */
async function authSecret(email: string, password: string) {
  const enc = new TextEncoder();
  const base = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: enc.encode("nova.auth|" + email.trim().toLowerCase()), iterations: 100000 }, base, 256);
  return btoa(String.fromCharCode(...new Uint8Array(bits)));
}

async function api<T>(method: string, path: string, body?: unknown, token?: string): Promise<T> {
  const r = await fetch(path, { method, headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text();
  const d = t ? JSON.parse(t) : null;
  if (!r.ok) throw new Error((d && d.message) || `Le serveur a refusé (${r.status}).`);
  return d as T;
}

const bulletOf = (t: string) => t === "sauvegarde" ? "sync" : t === "code faux" || t === "restauration échouée" || t.startsWith("bloqué") || t.startsWith("connexion refusée") || t === "réinitialisation" || t === "sauvegarde supprimée" ? "bad" : t === "restauration" ? "restore" : t === "mise à jour" || t === "première utilisation" ? "update" : "event";
const labelOf = (t: string, app: string | null, detail?: string | null) => {
  const base = t === "sauvegarde" ? `Sauvegarde Nova ${appName(app)}`
    : t.startsWith("restauration") ? `${t[0].toUpperCase() + t.slice(1)} · Nova ${appName(app)}`
    : t === "mise à jour" ? `Mise à jour de Nova ${appName(app)}`
    : t === "première utilisation" ? `Nova ${appName(app)} associée au compte`
    : t[0].toUpperCase() + t.slice(1) + (app ? ` · Nova ${appName(app)}` : "");
  return detail ? `${base} · ${detail}` : base;
};
const when = (s: string | null) => s ? new Date(s).toLocaleString("fr-FR", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : null;

type Section = "apercu" | "applications" | "utilisateurs" | "sauvegardes" | "activite" | "support";
const MENU: { id: Section; label: string; icon: "home" | "users" | "cloud" | "pulse" | "chat" | "chart" }[] = [
  { id: "apercu", label: "Vue d'ensemble", icon: "home" },
  { id: "applications", label: "Applications", icon: "chart" },
  { id: "utilisateurs", label: "Utilisateurs", icon: "users" },
  { id: "sauvegardes", label: "Sauvegardes", icon: "cloud" },
  { id: "activite", label: "Activité", icon: "pulse" },
  { id: "support", label: "Support", icon: "chat" },
];
const INTRO: Record<Section, string> = {
  apercu: "Les comptes Nova et leurs quatre applications : sauvegardes, restaurations, mises à jour. Les données de chacun sont chiffrées : on ne voit ni montants, ni tâches, ni notes, ni codes.",
  applications: "Chaque application : combien de comptes l'utilisent, combien sont actifs, quelles versions sont installées. Une application devient active pour un compte dès qu'elle s'y connecte.",
  utilisateurs: "Tous les comptes : leurs applications (en couleur celles qu'ils utilisent, avec la version), leurs sauvegardes et leur statut. Clique sur un compte pour tout voir et agir.",
  sauvegardes: "Toutes les sauvegardes en ligne, de tous les comptes. Le contenu reste chiffré : seuls la date, le PC et la taille sont visibles.",
  activite: "Ce qui s'est passé dernièrement : inscriptions, connexions, sauvegardes, restaurations, récupérations, avec le lieu et le PC.",
  support: "Les messages écrits depuis Nova Argent, Nova Tâches, Nova Notes et Nova Authentificateur. Réponds ici : la personne le voit dans son application.",
};

/** A password field with an eye to show or hide what is typed. */
function PasswordInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  const [shown, setShown] = useState(false);
  return (
    <div className="pw">
      <input className="input" {...props} type={shown ? "text" : "password"} />
      <button type="button" className="pw-eye" aria-label={shown ? "Cacher le mot de passe" : "Voir le mot de passe"} aria-pressed={shown} onClick={(e) => { e.preventDefault(); setShown(!shown); }}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" />
          {shown && <path d="M4 20 20 4" />}
        </svg>
      </button>
    </div>
  );
}

export default function Admin() {
  const [token, setToken] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [section, setSection] = useState<Section>("apercu");
  const [open, setOpen] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [chatWith, setChatWith] = useState<string | null>(null);
  const [appFilter, setAppFilter] = useState<string>("tous");

  useEffect(() => {
    setToken(sessionStorage.getItem("nova.token"));
    setEmail(sessionStorage.getItem("nova.email") ?? "");
    const fromHash = () => { const h = location.hash.slice(1) as Section; if (MENU.some((m) => m.id === h)) setSection(h); };
    fromHash(); addEventListener("hashchange", fromHash); return () => removeEventListener("hashchange", fromHash);
  }, []);

  const load = useCallback(async (t: string) => {
    try { setStats(await api<Stats>("GET", "/api/admin/stats", undefined, t)); }
    catch (e) { sessionStorage.removeItem("nova.token"); setToken(null); setError((e as Error).message); }
  }, []);
  useEffect(() => { if (token) load(token); }, [token, load]);

  const go = (s: Section) => { setSection(s); history.replaceState(null, "", "#" + s); scrollTo(0, 0); };
  const signOut = () => { sessionStorage.clear(); setToken(null); setStats(null); };
  const refresh = () => { if (token) { load(token); setTick((n) => n + 1); } };

  if (!token) return <Login onDone={(t, e) => { sessionStorage.setItem("nova.token", t); sessionStorage.setItem("nova.email", e); setEmail(e); setError(""); setToken(t); }} initialError={error} />;

  const counts: Partial<Record<Section, number>> = stats ? { applications: APPS.filter((a) => stats.par_app[a]).length, utilisateurs: stats.utilisateurs, sauvegardes: stats.sauvegardes, ...(stats.support_non_lus ? { support: stats.support_non_lus } : {}) } : {};
  const title = MENU.find((m) => m.id === section)!.label;
  return (
    <div className="shell">
      <aside className="nav">
        <div className="brand"><NovaLogo size={30} /> Nova <small>Admin</small></div>
        <nav>
          {MENU.map((m) => (
            <button key={m.id} className={section === m.id ? "on" : ""} onClick={() => go(m.id)}>
              <Icon name={m.icon} color={section === m.id ? "#c15f3c" : "#6b6a65"} /> <span>{m.label}</span>
              {counts[m.id] != null && <em className={m.id === "support" ? "hot" : ""}>{fr.format(counts[m.id]!)}</em>}
            </button>
          ))}
        </nav>
        <div className="grow" />
        <div className="nav-foot">
          <div className="me"><span className="avatar">{email[0]?.toUpperCase() ?? "A"}</span><span className="ellipsis">{email}</span></div>
          <button onClick={() => setShowPw(true)}><Icon name="key" color="#6b6a65" /> <span>Mot de passe</span></button>
          <button onClick={signOut}><Icon name="logout" color="#6b6a65" /> <span>Se déconnecter</span></button>
        </div>
      </aside>
      <main className="main">
        <div className="page-head">
          <div>
            <h1>{title}</h1>
            <div className="sub">{INTRO[section]}</div>
          </div>
          <div className="grow" />
          <button className="btn btn-ghost" onClick={refresh}>Actualiser</button>
        </div>
        {!stats ? <div className="card empty">Chargement…</div>
          : section === "apercu" ? <Overview s={stats} onOpen={setOpen} onAll={() => go("utilisateurs")} />
          : section === "applications" ? <Apps s={stats} onUsers={(a) => { setAppFilter(a); go("utilisateurs"); }} />
          : section === "utilisateurs" ? <Users s={stats} onOpen={setOpen} app={appFilter} onApp={setAppFilter} />
          : section === "sauvegardes" ? <Backups token={token} tick={tick} onOpen={setOpen} />
          : section === "activite" ? <Activity token={token} tick={tick} onOpen={setOpen} />
          : <Support token={token} tick={tick} start={chatWith} onOpen={setOpen} onRead={() => token && load(token)} />}
      </main>
      {open && <UserPanel id={open} token={token} onClose={() => setOpen(null)} onChanged={refresh} onChat={(id) => { setOpen(null); setChatWith(id); go("support"); }} />}
      {showPw && <PasswordDialog email={email} token={token} onClose={() => setShowPw(false)} />}
    </div>
  );
}

function Login({ onDone, initialError }: { onDone: (token: string, email: string) => void; initialError: string }) {
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(initialError);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      const r = await api<{ access_token: string; email: string }>("POST", "/api/admin/connexion", { email: email.trim().toLowerCase(), password: await authSecret(email, pw) });
      onDone(r.access_token, r.email);
    } catch (err) { setError((err as Error).message); }
    setBusy(false);
  };
  return (
    <main className="wrap login">
      <form className="card" onSubmit={submit}>
        <NovaLogo size={44} />
        <h1>Tableau de bord Nova</h1>
        <div className="sub">Connexion administrateur</div>
        <label className="field"><span>Adresse e-mail</span><input className="input" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
        <label className="field"><span>Mot de passe</span><PasswordInput autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} required /></label>
        <div style={{ marginTop: 22 }}><button className="btn btn-primary" style={{ width: "100%" }} disabled={busy}>{busy ? "Connexion…" : "Se connecter"}</button></div>
        <div className="error">{error}</div>
      </form>
    </main>
  );
}

function Kpis({ s }: { s: Stats }) {
  const kpis = [
    { icon: "users" as const, color: "#5b4cf0", label: "Utilisateurs", value: s.utilisateurs, note: `+${s.nouveaux_7j} cette semaine · +${s.nouveaux_30j} en 30 jours` },
    { icon: "chart" as const, color: "#18a058", label: "Actifs (7 jours)", value: s.actifs_7j, note: `${s.actifs_jour} aujourd'hui` },
    { icon: "sync" as const, color: "#2f6fed", label: "Synchronisations (7 jours)", value: s.synchros_7j, note: `${s.synchros_jour} aujourd'hui · ${fr.format(s.synchros_total)} en tout` },
    { icon: "cloud" as const, color: "#e08a00", label: "Sauvegardes en ligne", value: s.sauvegardes, note: `${size(s.octets)} · ${s.anciennes} anciennes reprises` },
    { icon: "restore" as const, color: s.restaurations_echouees_7j ? "#d93a2b" : "#7a5af8", label: "Restaurations (7 jours)", value: s.restaurations_7j, note: s.restaurations_echouees_7j ? `${s.restaurations_echouees_7j} échouée(s) : à regarder` : "Aucune n'a échoué" },
    { icon: "key" as const, color: s.bloques ? "#d93a2b" : "#8d909a", label: "Comptes bloqués", value: s.bloques, note: s.bloques ? "Ils ne peuvent ni se connecter ni sauvegarder" : "Aucun" },
  ];
  return (
    <div className="kpis">
      {kpis.map((k) => (
        <div key={k.label} className="card kpi">
          <div className="label"><Icon name={k.icon} color={k.color} /> {k.label}</div>
          <div className="value">{fr.format(k.value)}</div>
          <div className="note">{k.note}</div>
        </div>
      ))}
    </div>
  );
}

function Countries({ s }: { s: Stats }) {
  return (
    <div className="card">
      <h2>Pays</h2>
      <div className="sub">D&apos;où viennent les dernières connexions</div>
      <div className="countries">
        {s.pays.length === 0 && <div className="empty">Rien pour l&apos;instant.</div>}
        {s.pays.map((p) => {
          const pct = s.utilisateurs ? (p.n / s.utilisateurs) * 100 : 0;
          return (
            <div key={p.pays ?? "?"} className="country">
              <div className="country-row"><span>{p.pays ? <>{flag(p.pays)} {country(p.pays)}</> : <span className="muted">Inconnu</span>}</span><b>{fr.format(p.n)}</b></div>
              <div className="meter"><div style={{ width: `${Math.max(2, pct)}%` }} /></div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Overview({ s, onOpen, onAll }: { s: Stats; onOpen: (id: string) => void; onAll: () => void }) {
  return (
    <>
      <Kpis s={s} />
      <div className="grid2">
        <div className="card"><h2>Synchronisations par jour</h2><div className="sub">30 derniers jours</div><Bars data={s.par_jour.map((d) => ({ label: d.jour, v: d.synchros }))} color="#5b4cf0" unit="synchronisations" /></div>
        <div className="card"><h2>Nouveaux comptes par jour</h2><div className="sub">30 derniers jours</div><Bars data={s.par_jour.map((d) => ({ label: d.jour, v: d.inscrits }))} color="#18a058" unit="nouveaux comptes" /></div>
      </div>
      <div className="grid-side">
        <div className="card">
          <div className="card-head">
            <div><h2>Derniers inscrits</h2><div className="sub">{APPS.map((a) => `${appName(a)} : ${fr.format(s.par_app[a] ?? 0)}`).join(" · ")} comptes</div></div>
            <div className="grow" />
            <button className="btn btn-ghost" onClick={onAll}>Tous les utilisateurs</button>
          </div>
          <UserTable list={s.derniers.slice(0, 6)} onOpen={onOpen} empty="Aucun utilisateur pour l'instant." />
        </div>
        <Countries s={s} />
      </div>
    </>
  );
}

function Chips<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return <div className="chips">{options.map(([v, l]) => <button key={v} className={value === v ? "on" : ""} onClick={() => onChange(v)}>{l}</button>)}</div>;
}

function Users({ s, onOpen, app, onApp }: { s: Stats; onOpen: (id: string) => void; app: string; onApp: (a: string) => void }) {
  const [q, setQ] = useState("");
  const [st, setSt] = useState<"tous" | "actifs" | "jamais" | "sans" | "bloques">("tous");
  const [sort, setSort] = useState<"inscrit" | "activite" | "sauvegardes">("inscrit");
  const needle = q.trim().toLowerCase();
  const week = Date.now() - 7 * 86400000;
  const byApp = s.derniers.filter((u) => app === "tous" || u.apps.some((x) => x.app === app));
  const list = byApp
    .filter((u) => !needle || u.email.includes(needle) || country(u.pays).toLowerCase().includes(needle) || (u.ville ?? "").toLowerCase().includes(needle))
    .filter((u) => st === "tous" || (st === "bloques" ? !!u.bloque : st === "jamais" ? !u.derniere_copie : st === "sans" ? !u.recuperation : !!u.last_seen && new Date(u.last_seen).getTime() > week))
    .sort((a, b) => sort === "sauvegardes" ? b.synchros - a.synchros : sort === "activite" ? (b.last_seen ?? "").localeCompare(a.last_seen ?? "") : b.created_at.localeCompare(a.created_at));
  return (
    <div className="card">
      <div className="card-head">
        <Chips value={app} onChange={onApp} options={[["tous", `Toutes les apps (${s.derniers.length})`], ...APPS.map((a) => [a, `${appName(a)} (${s.par_app[a] ?? 0})`] as [string, string])]} />
      </div>
      <div className="card-head" style={{ marginTop: 10 }}>
        <Chips value={st} onChange={setSt} options={[["tous", "Tous"], ["actifs", "Actifs (7 j)"], ["jamais", "Jamais sauvegardé"], ["sans", "Sans code"], ["bloques", `Bloqués (${s.bloques})`]]} />
        <div className="grow" />
        <select className="input select" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
          <option value="inscrit">Plus récents</option><option value="activite">Dernière activité</option><option value="sauvegardes">Plus de sauvegardes</option>
        </select>
        <input className="input search" placeholder="Chercher un e-mail, un pays, une ville" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="sub" style={{ marginTop: 10 }}>{fr.format(list.length)} compte(s)</div>
      <UserTable list={list} onOpen={onOpen} empty={s.derniers.length === 0 ? "Aucun utilisateur pour l'instant." : "Aucun compte ne correspond."} />
    </div>
  );
}

/** One card per app: accounts, active this week, with an online copy, and the versions installed. */
function Apps({ s, onUsers }: { s: Stats; onUsers: (app: string) => void }) {
  return (
    <div className="apps-grid">
      {APPS.map((a) => {
        const n = s.par_app[a] ?? 0, act = s.par_app_actifs_7j[a] ?? 0, cp = s.par_app_sauvegardes[a] ?? 0;
        const vs = s.versions.filter((v) => v.app === a).sort((x, y) => (y.version ?? "").localeCompare(x.version ?? "", undefined, { numeric: true }));
        const latest = vs[0]?.version;
        return (
          <div key={a} className="card app-card">
            <div className="app-head"><span className="app-mark" style={{ background: APP_COLORS[a] }}>{appName(a)[0]}</span><div><h2>Nova {appName(a)}</h2><div className="sub">{latest ? `Dernière version vue : ${latest}` : "Pas encore utilisée"}</div></div></div>
            <div className="app-nums">
              <div><b>{fr.format(n)}</b><span>comptes</span></div>
              <div><b>{fr.format(act)}</b><span>actifs 7 j</span></div>
              <div><b>{fr.format(cp)}</b><span>avec sauvegarde</span></div>
            </div>
            <div className="meter"><div style={{ width: `${n ? Math.max(2, (cp / n) * 100) : 0}%`, background: APP_COLORS[a] }} /></div>
            <div className="sub" style={{ marginTop: 6 }}>{n ? `${Math.round((cp / n) * 100)} % des comptes ont une copie en ligne` : "—"}</div>
            {vs.length > 0 && <div className="versions">{vs.map((v) => <span key={v.version ?? "?"} className={v.version === latest ? "v on" : "v"}>{v.version ? "v" + v.version : "inconnue"} · {v.n}</span>)}</div>}
            <button className="btn btn-ghost" style={{ marginTop: 14, width: "100%" }} disabled={!n} onClick={() => onUsers(a)}>Voir les {fr.format(n)} comptes</button>
          </div>
        );
      })}
    </div>
  );
}

const shortDay = (s: string) => new Date(s).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "2-digit" });

function UserTable({ list, onOpen, empty }: { list: UserRow[]; onOpen: (id: string) => void; empty: string }) {
  if (list.length === 0) return <div className="empty">{empty}</div>;
  return (
    <div style={{ overflowX: "auto" }}>
      <table className="table">
        <thead><tr><th>Compte</th><th>Applications</th><th>Inscrit le</th><th>Dernière activité</th><th>Dernière sauvegarde</th><th className="num">Sauv.</th><th className="num">Rest.</th><th>Statut</th></tr></thead>
        <tbody>
          {list.map((u) => (
            <tr key={u.id} className={"clickable" + (u.bloque ? " blocked" : "")} onClick={() => onOpen(u.id)}>
              <td><span className="u-cell"><span className="avatar">{u.email[0]?.toUpperCase()}</span><span className="u-mail">{u.email}<small>{u.pays ? <>{flag(u.pays)} {u.ville ? `${u.ville}, ` : ""}{country(u.pays)}</> : "lieu inconnu"}</small></span></span></td>
              <td><AppDots apps={u.apps} /></td>
              <td className="nowrap">{shortDay(u.created_at)}</td>
              <td className="nowrap">{u.last_seen ? shortDay(u.last_seen) : <span className="muted">—</span>}</td>
              <td className="nowrap">{u.derniere_copie ? shortDay(u.derniere_copie) : <span className="muted">jamais</span>}</td>
              <td className="num">{fr.format(u.synchros)}</td>
              <td className="num">{fr.format(u.restaurations)}</td>
              <td>{u.bloque ? <span className="status bad">Bloqué</span> : <span className="status ok">Actif</span>}{!u.recuperation && <span className="tag tag-warn" title="Pas de code de récupération">sans code</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

type Copy = { path: string; app: string; kind: string; size: number; nb: number; device: string | null; updated_at: string; user_id: string; email: string };
type Person = { id: string; email: string; copies: Copy[]; total: number; last: string; apps: Record<string, number> };

/** Pages of `per` rows: « ‹ 1 2 3 › », with how many there are in all. */
function usePages<T>(list: T[], per: number, reset: unknown) {
  const [page, setPage] = useState(0);
  useEffect(() => setPage(0), [reset]);
  const pages = Math.max(1, Math.ceil(list.length / per));
  const p = Math.min(page, pages - 1);
  return { rows: list.slice(p * per, p * per + per), page: p, pages, setPage, from: list.length ? p * per + 1 : 0, to: Math.min(list.length, p * per + per), total: list.length };
}
function Pager({ pg, unit }: { pg: { page: number; pages: number; setPage: (n: number) => void; from: number; to: number; total: number }; unit: string }) {
  if (pg.total === 0) return null;
  const nums: (number | "…")[] = [];
  for (let i = 0; i < pg.pages; i++) if (i === 0 || i === pg.pages - 1 || Math.abs(i - pg.page) <= 1) nums.push(i); else if (nums[nums.length - 1] !== "…") nums.push("…");
  return (
    <div className="pager">
      <span className="sub">{fr.format(pg.from)}–{fr.format(pg.to)} sur {fr.format(pg.total)} {unit}</span>
      <div className="grow" />
      {pg.pages > 1 && <>
        <button className="mini" disabled={pg.page === 0} onClick={() => pg.setPage(pg.page - 1)}>‹ Précédent</button>
        {nums.map((n, i) => n === "…" ? <span key={"g" + i} className="muted">…</span> : <button key={n} className={"mini" + (n === pg.page ? " on" : "")} onClick={() => pg.setPage(n)}>{n + 1}</button>)}
        <button className="mini" disabled={pg.page >= pg.pages - 1} onClick={() => pg.setPage(pg.page + 1)}>Suivant ›</button>
      </>}
    </div>
  );
}
async function downloadCopy(token: string, userId: string, path: string) {
  const r = await fetch("/api/admin/copie?user_id=" + userId + "&path=" + encodeURIComponent(path), { headers: { Authorization: "Bearer " + token } });
  if (!r.ok) { const j = await r.json().catch(() => null); throw new Error(j?.message ?? `Le serveur a refusé (${r.status}).`); }
  const name = /filename="([^"]+)"/.exec(r.headers.get("content-disposition") ?? "")?.[1] ?? "copie.nova";
  const url = URL.createObjectURL(await r.blob());
  const a = document.createElement("a"); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/**
 * Backups, one line per person: their apps, how many copies, how big, the last one.
 * Click a person (or pick them in the list) to see only their copies, filter by app and type, download one.
 */
function Backups({ token, tick, onOpen }: { token: string; tick: number; onOpen: (id: string) => void }) {
  const [list, setList] = useState<Copy[] | null>(null);
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  const [app, setApp] = useState("tous");
  const [kind, setKind] = useState("tous");
  const [who, setWho] = useState<string>("");
  const [busy, setBusy] = useState("");
  useEffect(() => { api<{ sauvegardes: Copy[] }>("GET", "/api/admin/sauvegardes", undefined, token).then((d) => setList(d.sauvegardes)).catch((e) => setErr((e as Error).message)); }, [token, tick]);
  const people = useMemo(() => {
    const m = new Map<string, Person>();
    for (const c of list ?? []) {
      const p = m.get(c.user_id) ?? { id: c.user_id, email: c.email, copies: [], total: 0, last: c.updated_at, apps: {} };
      p.copies.push(c); p.total += c.size; p.apps[c.app] = (p.apps[c.app] ?? 0) + 1;
      if (c.updated_at > p.last) p.last = c.updated_at;
      m.set(c.user_id, p);
    }
    return [...m.values()].sort((a, b) => b.last.localeCompare(a.last));
  }, [list]);
  const needle = q.trim().toLowerCase();
  const shownPeople = people.filter((p) => (!needle || p.email.includes(needle)) && (app === "tous" || p.apps[app]));
  const person = people.find((p) => p.id === who) ?? null;
  const copies = person ? person.copies.filter((c) => (app === "tous" || c.app === app) && (kind === "tous" || c.kind === kind)) : [];
  const pgPeople = usePages(shownPeople, 15, needle + app);
  const pgCopies = usePages(copies, 15, who + app + kind);
  if (err) return <div className="card error">{err}</div>;
  if (!list) return <div className="card empty">Chargement…</div>;
  const dl = async (c: Copy) => { setBusy(c.path); setErr(""); try { await downloadCopy(token, c.user_id, c.path); } catch (e) { setErr((e as Error).message); } setBusy(""); };
  return (
    <div className="card">
      <div className="toolbar">
        <label className="field">
          <span>Personne</span>
          <select className="input select" value={who} onChange={(e) => setWho(e.target.value)}>
            <option value="">Toutes les personnes ({people.length})</option>
            {people.map((p) => <option key={p.id} value={p.id}>{p.email} · {p.copies.length}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Application</span>
          <select className="input select" value={app} onChange={(e) => setApp(e.target.value)}>
            <option value="tous">Toutes</option>
            {APPS.map((a) => <option key={a} value={a}>Nova {appName(a)}</option>)}
          </select>
        </label>
        {person && (
          <label className="field">
            <span>Type</span>
            <select className="input select" value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="tous">Tous</option>
              {Object.entries(kinds).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
        )}
        <div className="grow" />
        {!person && <input className="input search" placeholder="Chercher une personne" value={q} onChange={(e) => setQ(e.target.value)} />}
      </div>

      {!person ? (
        shownPeople.length === 0 ? <div className="empty">{people.length === 0 ? "Aucune sauvegarde en ligne pour l'instant." : "Personne ne correspond."}</div> : (
          <>
            <table className="table">
              <thead><tr><th>Personne</th><th>Applications sauvegardées</th><th className="num">Copies</th><th className="num">Taille</th><th>Dernière sauvegarde</th><th /></tr></thead>
              <tbody>{pgPeople.rows.map((p) => (
                <tr key={p.id} className="clickable" onClick={() => setWho(p.id)}>
                  <td><span className="u-cell"><span className="avatar">{p.email[0]?.toUpperCase()}</span>{p.email}</span></td>
                  <td>{APPS.filter((a) => p.apps[a]).map((a) => <span key={a} className={`tag tag-${a}`}>{appName(a)} · {p.apps[a]}</span>)}</td>
                  <td className="num">{fr.format(p.copies.length)}</td>
                  <td className="num">{size(p.total)}</td>
                  <td className="nowrap">{when(p.last)}</td>
                  <td className="num"><span className="muted">Voir ›</span></td>
                </tr>
              ))}</tbody>
            </table>
            <Pager pg={pgPeople} unit="personnes" />
          </>
        )
      ) : (
        <>
          <div className="person-head">
            <button className="mini" onClick={() => { setWho(""); setKind("tous"); }}>‹ Toutes les personnes</button>
            <span className="u-cell"><span className="avatar">{person.email[0]?.toUpperCase()}</span><b>{person.email}</b></span>
            <span className="muted">{person.copies.length} copie(s) · {size(person.total)}</span>
            <div className="grow" />
            <button className="btn btn-ghost" onClick={() => onOpen(person.id)}>Ouvrir sa fiche</button>
          </div>
          {copies.length === 0 ? <div className="empty">Aucune copie avec ces filtres.</div> : (
            <>
              <table className="table">
                <thead><tr><th>Date</th><th>Application</th><th>Type</th><th>PC</th><th className="num">Éléments</th><th className="num">Taille</th><th /></tr></thead>
                <tbody>{pgCopies.rows.map((c) => (
                  <tr key={c.path}>
                    <td className="nowrap">{when(c.updated_at)}</td>
                    <td><AppTag a={c.app} /></td>
                    <td>{kinds[c.kind] ?? c.kind}</td>
                    <td>{c.device ?? <span className="muted">—</span>}</td>
                    <td className="num">{fr.format(c.nb)}</td>
                    <td className="num">{size(c.size)}</td>
                    <td className="num"><button className="mini" disabled={!!busy} onClick={() => dl(c)}>{busy === c.path ? "…" : "Télécharger"}</button></td>
                  </tr>
                ))}</tbody>
              </table>
              <Pager pg={pgCopies} unit="copies" />
            </>
          )}
        </>
      )}
    </div>
  );
}

type Act = { at: string; type: string; app: string | null; detail?: string | null; size: number | null; device: string | null; pays: string | null; ville: string | null; user_id: string; email: string; erreur?: string | null };
/** Everything that happened, newest first, 25 per page; filter by kind, person and app. */
function Activity({ token, tick, onOpen }: { token: string; tick: number; onOpen: (id: string) => void }) {
  const [list, setList] = useState<Act[] | null>(null);
  const [err, setErr] = useState("");
  const [f, setF] = useState("tout");
  const [who, setWho] = useState("");
  const [app, setApp] = useState("tous");
  useEffect(() => { api<{ activite: Act[] }>("GET", "/api/admin/activite", undefined, token).then((d) => setList(d.activite)).catch((e) => setErr((e as Error).message)); }, [token, tick]);
  const people = useMemo(() => { const m = new Map<string, string>(); for (const a of list ?? []) m.set(a.user_id, a.email); return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1])); }, [list]);
  const security = ["code faux", "code de récupération", "nouveau mot de passe", "bloqué par l'admin", "débloqué par l'admin", "connexion refusée (bloqué)"];
  const shown = (list ?? []).filter((a) => (f === "tout" || (f === "securite" ? security.includes(a.type) : f === "restauration" ? a.type.startsWith("restauration") : f === "maj" ? a.type === "mise à jour" || a.type === "première utilisation" : a.type === f))
    && (!who || a.user_id === who) && (app === "tous" || a.app === app));
  const pg = usePages(shown, 25, f + who + app);
  if (err) return <div className="card error">{err}</div>;
  if (!list) return <div className="card empty">Chargement…</div>;
  return (
    <div className="card">
      <div className="toolbar">
        <label className="field">
          <span>Quoi</span>
          <select className="input select" value={f} onChange={(e) => setF(e.target.value)}>
            <option value="tout">Tout</option><option value="inscription">Inscriptions</option><option value="connexion">Connexions</option><option value="sauvegarde">Sauvegardes</option>
            <option value="restauration">Restaurations</option><option value="maj">Mises à jour</option><option value="securite">Sécurité</option>
          </select>
        </label>
        <label className="field">
          <span>Personne</span>
          <select className="input select" value={who} onChange={(e) => setWho(e.target.value)}>
            <option value="">Toutes ({people.length})</option>
            {people.map(([id, email]) => <option key={id} value={id}>{email}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Application</span>
          <select className="input select" value={app} onChange={(e) => setApp(e.target.value)}>
            <option value="tous">Toutes</option>
            {APPS.map((a) => <option key={a} value={a}>Nova {appName(a)}</option>)}
          </select>
        </label>
      </div>
      {shown.length === 0 ? <div className="empty">Rien avec ces filtres.</div> : (
        <>
          <ul className="timeline">{pg.rows.map((j, i) => (
            <li key={pg.page + "-" + i} className="clickable" onClick={() => onOpen(j.user_id)}>
              <span className={`bullet b-${bulletOf(j.type)}`} />
              <div style={{ minWidth: 0 }}>
                <b>{labelOf(j.type, j.app, j.detail)}</b>
                <span className="muted"> · {j.email}</span>{j.size != null && <span className="muted"> · {size(j.size)}</span>}
                {j.erreur && <div className="err-line">{j.erreur}</div>}
                <div className="sub">{when(j.at)} · {j.device ?? "PC inconnu"} · {j.pays ? <>{flag(j.pays)} {j.ville ? `${j.ville}, ` : ""}{country(j.pays)}</> : "lieu inconnu"}</div>
              </div>
            </li>
          ))}</ul>
          <Pager pg={pg} unit="événements" />
        </>
      )}
    </div>
  );
}

const regions = typeof Intl !== "undefined" && "DisplayNames" in Intl ? new Intl.DisplayNames(["fr"], { type: "region" }) : null;
function country(code: string | null) { if (!code) return ""; try { return regions?.of(code) ?? code; } catch { return code; } }
function flag(code: string) { return code.length === 2 ? String.fromCodePoint(...[...code.toUpperCase()].map((c) => 0x1f1a5 + c.charCodeAt(0))) : ""; }
function size(o: number | null) { if (o == null) return ""; return o < 1024 ? `${o} o` : o < 1048576 ? `${Math.round(o / 1024)} Ko` : `${(o / 1048576).toFixed(1)} Mo`; }

type Restore = { at: string; app: string; path: string | null; kind: string | null; copie_du: string | null; ok: boolean; erreur: string | null; source: string; device: string | null; pays: string | null; ville: string | null };
type DetailApp = { app: string; version: string | null; device: string | null; depuis: string; dernier: string; sauvegardes: number; derniere_sauvegarde: string | null; restaurations: number; reinitialise: string | null; reinit_mode: string | null };
type Detail = {
  id: string; email: string; created_at: string; last_seen: string | null; pays: string | null; ville: string | null;
  bloque: string | null; raison: string | null; apps: DetailApp[];
  recuperation: boolean; mot_de_passe_change: string | null; connexions: number; messages: number; messages_non_lus: number;
  sauvegardes: { path: string; app: string; kind: string; size: number; nb: number; device: string | null; updated_at: string; conseillee: boolean }[];
  restaurations: Restore[];
  journal: { at: string; type: string; app: string | null; kind: string | null; detail?: string | null; size: number | null; device: string | null; pays: string | null; ville: string | null }[];
};
const kinds: Record<string, string> = { jour: "Automatique", manuel: "Manuelle", ancienne: "Ancienne (reprise)" };

/**
 * One account: its four apps (used or not, version, last copy), then its copies (download, recommend), its restores,
 * its updates and its history. From here: block or unblock it, or write to the person.
 */
function UserPanel({ id, token, onClose, onChat, onChanged }: { id: string; token: string; onClose: () => void; onChat: (id: string) => void; onChanged: () => void }) {
  const [d, setD] = useState<Detail | null>(null);
  const [err, setErr] = useState("");
  const [tab, setTab] = useState<"copies" | "restaurations" | "maj" | "journal">("copies");
  const [appF, setAppF] = useState<string>("tous");
  const [busy, setBusy] = useState("");
  const [blocking, setBlocking] = useState(false);
  const [reason, setReason] = useState("");
  const [resetting, setResetting] = useState(false);
  const [rApp, setRApp] = useState<string>("toutes");
  const [rMode, setRMode] = useState<"zero" | "date">("zero");
  const [rWhen, setRWhen] = useState(() => { const d = new Date(); d.setHours(6, 0, 0, 0); if (d.getTime() > Date.now()) d.setDate(d.getDate() - 1); const p = (n: number) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T06:00`; });
  const [info, setInfo] = useState("");
  const reload = useCallback(() => { api<Detail>("GET", "/api/admin/utilisateur?id=" + id, undefined, token).then(setD).catch((e) => setErr((e as Error).message)); }, [id, token]);
  useEffect(reload, [reload]);
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); }; addEventListener("keydown", k); return () => removeEventListener("keydown", k); }, [onClose]);
  const where = (p: string | null, v: string | null) => p ? <>{flag(p)} {v ? `${v}, ` : ""}{country(p)}</> : <span className="muted">lieu inconnu</span>;
  const advise = async (path: string | null) => {
    setBusy(path ?? "-");
    try { await api("POST", "/api/admin/conseil", { user_id: id, path }, token); reload(); } catch (e) { setErr((e as Error).message); }
    setBusy("");
  };
  const download = async (path: string) => {
    setBusy("dl:" + path); setErr("");
    try {
      const r = await fetch("/api/admin/copie?user_id=" + id + "&path=" + encodeURIComponent(path), { headers: { Authorization: "Bearer " + token } });
      if (!r.ok) { const j = await r.json().catch(() => null); throw new Error(j?.message ?? `Le serveur a refusé (${r.status}).`); }
      const name = /filename="([^"]+)"/.exec(r.headers.get("content-disposition") ?? "")?.[1] ?? "copie.nova";
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement("a"); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch (e) { setErr((e as Error).message); }
    setBusy("");
  };
  const block = async (on: boolean) => {
    setBusy("block");
    try { await api("POST", "/api/admin/bloquer", { user_id: id, bloquer: on, raison: reason }, token); setBlocking(false); setReason(""); reload(); onChanged(); }
    catch (e) { setErr((e as Error).message); }
    setBusy("");
  };
  const reset = async () => {
    setBusy("reset"); setErr(""); setInfo("");
    try {
      const r = await api<{ supprimees: number }>("POST", "/api/admin/reinitialiser", { user_id: id, app: rApp, mode: rMode, depuis: rMode === "date" ? new Date(rWhen).toISOString() : undefined }, token);
      setResetting(false); reload(); onChanged();
      setInfo(`Fait : ${r.supprimees} sauvegarde(s) supprimée(s). Chaque PC suivra à sa prochaine synchronisation (il garde une copie locale de ce qu'il avait).`);
    } catch (e) { setErr((e as Error).message); }
    setBusy("");
  };
  const removeCopy = async (path: string, label: string) => {
    if (!confirm(`Supprimer la sauvegarde du ${label} ? Elle ne pourra plus être restaurée.`)) return;
    setBusy("rm:" + path); setErr("");
    try { await api("POST", "/api/admin/sauvegarde-supprimer", { user_id: id, path }, token); reload(); onChanged(); } catch (e) { setErr((e as Error).message); }
    setBusy("");
  };
  const resetCount = (() => {
    if (!d) return 0;
    const list = d.sauvegardes.filter((c) => rApp === "toutes" || c.app === rApp);
    return rMode === "zero" ? list.length : list.filter((c) => new Date(c.updated_at).getTime() > new Date(rWhen).getTime()).length;
  })();
  const failed = d ? d.restaurations.filter((r) => !r.ok).length : 0;
  const inApp = <T extends { app: string | null }>(l: T[]) => l.filter((x) => appF === "tous" || x.app === appF);
  const updates = d ? d.journal.filter((j) => j.type === "mise à jour" || j.type === "première utilisation") : [];
  return (
    <div className="overlay side" onClick={onClose}>
      <aside className="panel" onClick={(e) => e.stopPropagation()}>
        <div className="panel-head">
          <span className="avatar big">{d?.email[0]?.toUpperCase() ?? "…"}</span>
          <div style={{ minWidth: 0 }}>
            <h2 className="ellipsis">{d?.email ?? "Chargement…"} {d && (d.bloque ? <span className="status bad">Bloqué</span> : <span className="status ok">Actif</span>)}</h2>
            {d && <div className="sub">Inscrit le {when(d.created_at)} · {where(d.pays, d.ville)}</div>}
          </div>
          <div className="grow" />
          <button className="btn btn-ghost icon" onClick={onClose} aria-label="Fermer">✕</button>
        </div>
        {d && (
          <div className="actions">
            <button className="btn btn-nova" onClick={() => onChat(id)}><Icon name="chat" color="#fff" /> Écrire{d.messages_non_lus ? ` (${d.messages_non_lus})` : ""}</button>
            {d.bloque
              ? <button className="btn btn-ghost" disabled={busy === "block"} onClick={() => block(false)}>{busy === "block" ? "…" : "Débloquer le compte"}</button>
              : <button className="btn btn-danger" onClick={() => setBlocking(true)}>Bloquer le compte</button>}
            <button className="btn btn-ghost" onClick={() => { setResetting(!resetting); setBlocking(false); }}>Réinitialiser…</button>
          </div>
        )}
        {d?.bloque && <div className="note-bad">Bloqué le {when(d.bloque)}{d.raison ? ` · ${d.raison}` : ""}. Il ne peut plus se connecter, sauvegarder ni restaurer ; il peut encore écrire au support.</div>}
        {blocking && (
          <div className="confirm">
            <b>Bloquer {d?.email} ?</b>
            <div className="sub">Il sera déconnecté de tous ses PC et ne pourra plus se connecter, sauvegarder ni restaurer. Ses sauvegardes sont gardées. Tu pourras le débloquer à tout moment.</div>
            <input className="input" placeholder="Raison (vue par la personne) : facultatif" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} />
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 10 }}>
              <button className="btn btn-ghost" onClick={() => setBlocking(false)}>Annuler</button>
              <button className="btn btn-danger" disabled={busy === "block"} onClick={() => block(true)}>{busy === "block" ? "…" : "Bloquer"}</button>
            </div>
          </div>
        )}
        {resetting && d && (
          <div className="confirm">
            <b>Réinitialiser les données de {d.email}</b>
            <div className="sub">Les sauvegardes en ligne sont supprimées. À sa prochaine synchronisation, chaque PC suit : l&apos;application repart de zéro, ou revient à la dernière sauvegarde d&apos;avant la date choisie. Avant, le PC garde une copie locale de ce qu&apos;il avait.</div>
            <div className="reset-grid">
              <label>Application
                <select className="input" value={rApp} onChange={(e) => setRApp(e.target.value)}>
                  <option value="toutes">Toutes ses applications</option>
                  {APPS.map((a) => <option key={a} value={a}>Nova {appName(a)}{d.apps.some((x) => x.app === a) ? "" : " (non utilisée)"}</option>)}
                </select>
              </label>
              <div className="reset-modes">
                <button className={"mini" + (rMode === "zero" ? " on" : "")} onClick={() => setRMode("zero")}>Tout remettre à zéro</button>
                <button className={"mini" + (rMode === "date" ? " on" : "")} onClick={() => setRMode("date")}>Revenir à une date</button>
              </div>
              {rMode === "date" && (
                <label>Garder ce qui existait avant le
                  <input className="input" type="datetime-local" value={rWhen} max={new Date().toISOString().slice(0, 16)} onChange={(e) => setRWhen(e.target.value)} />
                  <span className="sub">Les sauvegardes faites après ce moment sont supprimées.</span>
                </label>
              )}
            </div>
            {d.apps.filter((a) => a.reinitialise && (rApp === "toutes" || a.app === rApp)).map((a) => (
              <div key={a.app} className="sub" style={{ marginTop: 6 }}>Nova {appName(a.app)} : déjà {a.reinit_mode === "date" ? "ramenée à une date" : "remise à zéro"} le {when(a.reinitialise)}.</div>
            ))}
            <div className="sub" style={{ marginTop: 8 }}>
              <b>{resetCount === 0 ? "Aucune sauvegarde à supprimer : rien à réinitialiser." : `${resetCount} sauvegarde(s) seront supprimées.`}</b>
            </div>
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 10 }}>
              <button className="btn btn-ghost" onClick={() => setResetting(false)}>Annuler</button>
              <button className="btn btn-danger" disabled={busy === "reset" || resetCount === 0} onClick={reset}>{busy === "reset" ? "…" : rMode === "zero" ? "Remettre à zéro" : "Revenir à cette date"}</button>
            </div>
          </div>
        )}
        {info && <div className="note-ok">{info}</div>}
        {err && <div className="error">{err}</div>}
        {d && (
          <>
            <div className="app-tiles">
              {APPS.map((a) => {
                const u = d.apps.find((x) => x.app === a);
                return (
                  <button key={a} className={"app-tile" + (u ? " on" : "") + (appF === a ? " sel" : "")} style={u ? { borderTopColor: APP_COLORS[a] } : undefined} onClick={() => setAppF(appF === a ? "tous" : a)} title="Filtrer les listes ci-dessous sur cette application">
                    <div className="at-top"><b>Nova {appName(a)}</b>{u ? <span className="status ok">Associée</span> : <span className="status off">Non utilisée</span>}</div>
                    {u ? (
                      <div className="at-body">
                        <span>Version <b>{u.version ?? "?"}</b></span>
                        <span>Depuis le {shortDay(u.depuis)} · utilisée le {shortDay(u.dernier)}</span>
                        <span>{u.sauvegardes} sauvegarde(s){u.derniere_sauvegarde ? ` · dernière le ${shortDay(u.derniere_sauvegarde)}` : ""}</span>
                        <span>{u.restaurations} restauration(s){u.device ? ` · ${u.device}` : ""}</span>
                      </div>
                    ) : <div className="at-body muted">Ce compte ne s&apos;est jamais connecté depuis cette application.</div>}
                  </button>
                );
              })}
            </div>
            <div className="facts">
              <div><span>Dernière activité</span><b>{when(d.last_seen) ?? "—"}</b></div>
              <div><span>PC connectés</span><b>{fr.format(d.connexions)}</b></div>
              <div><span>Restaurations</span><b className={failed ? "warn" : ""}>{fr.format(d.restaurations.length)}{failed ? ` · ${failed} échouée(s)` : ""}</b></div>
              <div><span>Récupération par code</span><b className={d.recuperation ? "ok" : "warn"}>{d.recuperation ? "Oui" : "Non"}</b></div>
            </div>
            {d.mot_de_passe_change && <div className="sub" style={{ marginTop: 10 }}>Mot de passe changé avec le code le {when(d.mot_de_passe_change)}.</div>}
            <div className="tabs">
              <button className={tab === "copies" ? "on" : ""} onClick={() => setTab("copies")}>Sauvegardes ({inApp(d.sauvegardes).length})</button>
              <button className={tab === "restaurations" ? "on" : ""} onClick={() => setTab("restaurations")}>Restaurations ({inApp(d.restaurations).length})</button>
              <button className={tab === "maj" ? "on" : ""} onClick={() => setTab("maj")}>Mises à jour ({inApp(updates).length})</button>
              <button className={tab === "journal" ? "on" : ""} onClick={() => setTab("journal")}>Historique ({inApp(d.journal).length})</button>
              <div className="grow" />
              {appF !== "tous" && <button className="mini on" onClick={() => setAppF("tous")}>Nova {appName(appF)} ✕</button>}
            </div>
            {tab === "copies" ? (
              inApp(d.sauvegardes).length === 0 ? <div className="empty">Aucune sauvegarde en ligne.</div> : (
                <>
                  <div className="sub" style={{ marginTop: 12 }}>« Conseiller » met la copie en tête de sa liste dans l&apos;application, marquée « Conseillée par le support » : il la restaure en un clic. « Télécharger » garde le fichier tel quel (chiffré : seul son mot de passe l&apos;ouvre).</div>
                  <table className="table compact">
                    <thead><tr><th>Date</th><th>App</th><th>Type</th><th>PC</th><th className="num">Éléments</th><th className="num">Taille</th><th /></tr></thead>
                    <tbody>{inApp(d.sauvegardes).map((c) => (
                      <tr key={c.path} className={c.conseillee ? "advised" : ""}>
                        <td className="nowrap">{shortWhen(c.updated_at)}</td><td><AppTag a={c.app} /></td><td>{kinds[c.kind] ?? c.kind}</td><td>{c.device ?? <span className="muted">—</span>}</td><td className="num">{fr.format(c.nb)}</td><td className="num">{size(c.size)}</td>
                        <td className="num nowrap">
                          <button className="mini" disabled={!!busy} onClick={() => download(c.path)}>{busy === "dl:" + c.path ? "…" : "Télécharger"}</button>{" "}
                          {c.conseillee
                            ? <button className="mini on" disabled={!!busy} onClick={() => advise(null)}>Conseillée ✓</button>
                            : <button className="mini" disabled={!!busy} onClick={() => advise(c.path)}>{busy === c.path ? "…" : "Conseiller"}</button>}{" "}
                          <button className="mini danger" disabled={!!busy} onClick={() => removeCopy(c.path, shortWhen(c.updated_at))}>{busy === "rm:" + c.path ? "…" : "Supprimer"}</button>
                        </td>
                      </tr>
                    ))}</tbody>
                  </table>
                </>
              )
            ) : tab === "restaurations" ? (
              inApp(d.restaurations).length === 0 ? <div className="empty">Aucune restauration pour l&apos;instant.</div> : (
                <ul className="timeline">{inApp(d.restaurations).map((r, i) => (
                  <li key={i}>
                    <span className={`bullet b-${r.ok ? "restore" : "bad"}`} />
                    <div style={{ minWidth: 0 }}>
                      <b>{r.ok ? "Restaurée" : "Échec"} · Nova {appName(r.app)}</b>
                      <span className="muted"> · {r.source === "synchro" ? "reprise d'un autre PC" : "choisie par la personne"}</span>
                      <div className="sub">Copie {r.kind ? (kinds[r.kind] ?? r.kind).toLowerCase() : ""}{r.copie_du ? ` du ${when(r.copie_du)}` : ""}</div>
                      {r.erreur && <div className="err-line">{r.erreur}</div>}
                      <div className="sub">{when(r.at)} · {r.device ?? "PC inconnu"} · {where(r.pays, r.ville)}</div>
                    </div>
                  </li>
                ))}</ul>
              )
            ) : (
              (tab === "maj" ? inApp(updates) : inApp(d.journal)).length === 0 ? <div className="empty">{tab === "maj" ? "Aucune mise à jour vue pour l'instant (les applications envoient leur version depuis la 3.16)." : "Rien pour l'instant."}</div> : (
                <ul className="timeline">{(tab === "maj" ? inApp(updates) : inApp(d.journal)).map((j, i) => (
                  <li key={i}>
                    <span className={`bullet b-${bulletOf(j.type)}`} />
                    <div>
                      <b>{labelOf(j.type, j.app, j.detail)}</b>
                      {j.size != null && <span className="muted"> · {size(j.size)}</span>}
                      <div className="sub">{when(j.at)} · {j.device ?? "PC inconnu"} · {where(j.pays, j.ville)}</div>
                    </div>
                  </li>
                ))}</ul>
              )
            )}
          </>
        )}
      </aside>
    </div>
  );
}

type Conv = { user_id: string; email: string; dernier: string; total: number; non_lus: number; apercu: string; de: string };
type Msg = { id: number; de: string; texte: string; app: string | null; device?: string | null; at: string; lu: boolean };
/** The support: the conversations on the left (waiting ones first), the chat on the right. Refreshed every 5 seconds. */
function Support({ token, tick, start, onOpen, onRead }: { token: string; tick: number; start: string | null; onOpen: (id: string) => void; onRead: () => void }) {
  const [convs, setConvs] = useState<Conv[] | null>(null);
  const [cur, setCur] = useState<string | null>(start);
  const [chat, setChat] = useState<{ email: string; messages: Msg[] } | null>(null);
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const [sending, setSending] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const loadConvs = useCallback(() => api<{ conversations: Conv[] }>("GET", "/api/admin/support", undefined, token).then((d) => setConvs(d.conversations)).catch((e) => setErr((e as Error).message)), [token]);
  const loadChat = useCallback((id: string) => api<{ email: string; messages: Msg[] }>("GET", "/api/admin/support?id=" + id, undefined, token).then((d) => { setChat((old) => (old && old.messages.length === d.messages.length && old.email === d.email ? old : d)); onRead(); }).catch((e) => setErr((e as Error).message)), [token, onRead]);
  useEffect(() => { loadConvs(); }, [loadConvs, tick]);
  useEffect(() => { if (start) setCur(start); }, [start]);
  useEffect(() => { setChat(null); if (cur) loadChat(cur); }, [cur, loadChat]);
  useEffect(() => { const i = setInterval(() => { loadConvs(); if (cur) loadChat(cur); }, 5000); return () => clearInterval(i); }, [cur, loadConvs, loadChat]);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [chat]);
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cur || !text.trim()) return;
    setSending(true);
    try { await api("POST", "/api/admin/support", { user_id: cur, texte: text }, token); setText(""); await loadChat(cur); loadConvs(); }
    catch (er) { setErr((er as Error).message); }
    setSending(false);
  };
  const list = convs ?? [];
  const curConv = list.find((c) => c.user_id === cur);
  return (
    <div className="support">
      <div className="card conv-list">
        <h2>Conversations</h2>
        {convs === null ? <div className="empty">Chargement…</div> : list.length === 0 && !cur ? <div className="empty">Aucun message pour l&apos;instant. Ils arrivent ici quand quelqu&apos;un clique sur « Aide » dans une application.</div> : (
          <div className="convs">{list.map((c) => (
            <button key={c.user_id} className={`conv ${c.user_id === cur ? "on" : ""}`} onClick={() => setCur(c.user_id)}>
              <span className="avatar">{c.email[0]?.toUpperCase()}</span>
              <span className="conv-body">
                <span className="conv-top"><b className="ellipsis">{c.email}</b><small>{shortWhen(c.dernier)}</small></span>
                <span className="conv-prev ellipsis">{c.de === "admin" ? "Toi : " : ""}{c.apercu}</span>
              </span>
              {c.non_lus > 0 && <em>{c.non_lus}</em>}
            </button>
          ))}</div>
        )}
      </div>
      <div className="card chat">
        {!cur ? <div className="empty">Choisis une conversation.</div> : (
          <>
            <div className="chat-head">
              <span className="avatar">{(chat?.email ?? curConv?.email ?? "?")[0]?.toUpperCase()}</span>
              <div style={{ minWidth: 0 }}><b className="ellipsis">{chat?.email ?? curConv?.email ?? "…"}</b><div className="sub">Les données de la personne restent chiffrées : demande-lui ce qu&apos;elle voit, jamais son mot de passe.</div></div>
              <div className="grow" />
              <button className="btn btn-ghost" onClick={() => onOpen(cur)}>Voir le compte</button>
            </div>
            <div className="msgs">
              {!chat ? <div className="empty">Chargement…</div> : chat.messages.length === 0 ? <div className="empty">Pas encore de message. Écris le premier : la personne le verra dans son application.</div> : chat.messages.map((m) => (
                <div key={m.id} className={`msg ${m.de === "admin" ? "me" : "them"}`}>
                  <div className="bubble">{m.texte}</div>
                  <div className="meta">{shortWhen(m.at)}{m.app ? ` · Nova ${appName(m.app)}` : ""}{m.de === "admin" ? (m.lu ? " · lu" : " · envoyé") : ""}</div>
                </div>
              ))}
              <div ref={end} />
            </div>
            <form className="composer" onSubmit={send}>
              <textarea className="input" rows={2} placeholder="Ta réponse…  (Entrée pour envoyer, Maj+Entrée pour aller à la ligne)" value={text} onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); (e.currentTarget.form as HTMLFormElement).requestSubmit(); } }} />
              <button className="btn btn-nova" disabled={sending || !text.trim()}>{sending ? "Envoi…" : "Envoyer"}</button>
            </form>
          </>
        )}
        {err && <div className="error">{err}</div>}
      </div>
    </div>
  );
}
const shortWhen = (s: string) => { const d = new Date(s); const today = new Date().toDateString() === d.toDateString(); return today ? d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) : d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" }) + " " + d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }); };

/** Thin bars with a rounded top, a light grid, and a tooltip on hover. */
function Bars({ data, color, unit }: { data: { label: string; v: number }[]; color: string; unit: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 520, H = 200, padL = 28, padB = 24, n = Math.max(1, data.length);
  const top = Math.max(4, Math.ceil(Math.max(1, ...data.map((d) => d.v)) / 4) * 4);
  const step = (W - padL) / n, bw = Math.max(4, Math.min(12, step - 5));
  const y = (v: number) => (H - padB) - (v / top) * (H - padB - 8);
  const day = (s: string, o: Intl.DateTimeFormatOptions) => new Date(s + "T12:00:00Z").toLocaleDateString("fr-FR", o);
  const h = hover != null ? data[hover] : null;
  return (
    <div className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" onMouseLeave={() => setHover(null)}>
        {[0, 1, 2, 3, 4].map((i) => {
          const v = (top * i) / 4, yy = y(v);
          return <g key={i}><line x1={padL} x2={W} y1={yy} y2={yy} stroke="#eef0f3" /><text x={padL - 8} y={yy + 4} fontSize="10.5" fill="#8d909a" textAnchor="end">{v}</text></g>;
        })}
        {data.map((d, i) => {
          const x = padL + i * step + (step - bw) / 2, yy = y(d.v), hh = (H - padB) - yy, r = Math.min(4, hh);
          return (
            <g key={d.label}>
              {d.v > 0 && <path d={`M${x},${H - padB} V${yy + r} q0,-${r} ${r},-${r} h${bw - 2 * r} q${r},0 ${r},${r} V${H - padB} Z`} fill={color} opacity={hover == null || hover === i ? 1 : 0.45} />}
              <rect x={padL + i * step} y={0} width={step} height={H - padB} fill="transparent" onMouseEnter={() => setHover(i)} />
              {(i % 7 === 2 || i === n - 1) && <text x={x + bw / 2} y={H - 6} fontSize="10.5" fill="#8d909a" textAnchor={i === n - 1 ? "end" : "middle"}>{day(d.label, { day: "numeric", month: "short" })}</text>}
            </g>
          );
        })}
      </svg>
      {h && hover != null && (
        <div className="tip" style={{ left: `${((padL + hover * step + step / 2) / W) * 100}%`, top: `${(y(h.v) / H) * 100}%` }}>
          <b>{fr.format(h.v)}</b> {unit}<br /><span style={{ opacity: 0.75 }}>{day(h.label, { weekday: "long", day: "numeric", month: "long" })}</span>
        </div>
      )}
    </div>
  );
}

function PasswordDialog({ email, token, onClose }: { email: string; token: string; onClose: () => void }) {
  const [a, setA] = useState(""), [b, setB] = useState("");
  const [msg, setMsg] = useState(""), [ok, setOk] = useState(false), [busy, setBusy] = useState(false);
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setOk(false);
    if (a.length < 10) return setMsg("10 caractères au moins.");
    if (a !== b) return setMsg("Les deux mots de passe sont différents.");
    setBusy(true);
    try { await api("POST", "/api/admin/mot-de-passe", { password: await authSecret(email, a) }, token); setOk(true); setMsg("Mot de passe changé."); setA(""); setB(""); }
    catch (err) { setMsg((err as Error).message); }
    setBusy(false);
  };
  return (
    <div className="overlay" onClick={onClose}>
      <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={save}>
        <h2 style={{ margin: 0, fontSize: 18 }}>Changer mon mot de passe</h2>
        <div className="sub" style={{ marginTop: 4 }}>Le nouveau mot de passe remplace celui de ADMIN_PASSWORD.</div>
        <label className="field"><span>Nouveau mot de passe</span><PasswordInput autoComplete="new-password" value={a} onChange={(e) => setA(e.target.value)} /></label>
        <label className="field"><span>Encore une fois</span><PasswordInput autoComplete="new-password" value={b} onChange={(e) => setB(e.target.value)} /></label>
        <div className={ok ? "success" : "error"}>{msg}</div>
        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 8 }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Fermer</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? "Enregistrement…" : "Enregistrer"}</button>
        </div>
      </form>
    </div>
  );
}
