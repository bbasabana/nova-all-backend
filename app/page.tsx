"use client";

import { useCallback, useEffect, useState } from "react";
import { NovaLogo, Icon } from "./logo";

type Day = { jour: string; synchros: number; inscrits: number };
type UserRow = { id: string; email: string; created_at: string; derniere: string | null; synchros: number; apps: string | null; pays: string | null; ville: string | null; recuperation: boolean };
type Stats = {
  utilisateurs: number; nouveaux_7j: number; nouveaux_30j: number; actifs_7j: number; actifs_jour: number;
  synchros_jour: number; synchros_7j: number; synchros_total: number; sauvegardes: number; anciennes: number; octets: number;
  par_app: Record<string, number>; par_jour: Day[]; derniers: UserRow[]; pays: { pays: string | null; n: number }[];
};

const fr = new Intl.NumberFormat("fr-FR");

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

const when = (s: string | null) => s ? new Date(s).toLocaleString("fr-FR", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : null;

type Section = "apercu" | "utilisateurs" | "sauvegardes" | "activite";
const MENU: { id: Section; label: string; icon: "home" | "users" | "cloud" | "pulse" }[] = [
  { id: "apercu", label: "Vue d'ensemble", icon: "home" },
  { id: "utilisateurs", label: "Utilisateurs", icon: "users" },
  { id: "sauvegardes", label: "Sauvegardes", icon: "cloud" },
  { id: "activite", label: "Activité", icon: "pulse" },
];
const INTRO: Record<Section, string> = {
  apercu: "Comptes Nova Argent et Nova Tâches, sauvegardes et synchronisations. Les données de chacun sont chiffrées : on ne voit ni montants ni tâches.",
  utilisateurs: "Tous les comptes : d'où ils se connectent, leurs applications et leurs sauvegardes. Clique sur un compte pour tout voir.",
  sauvegardes: "Toutes les sauvegardes en ligne, de tous les comptes. Le contenu reste chiffré : seuls la date, le PC et la taille sont visibles.",
  activite: "Ce qui s'est passé dernièrement : inscriptions, connexions, sauvegardes, récupérations, avec le lieu et le PC.",
};

export default function Admin() {
  const [token, setToken] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [section, setSection] = useState<Section>("apercu");
  const [open, setOpen] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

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

  const counts: Partial<Record<Section, number>> = stats ? { utilisateurs: stats.utilisateurs, sauvegardes: stats.sauvegardes } : {};
  const title = MENU.find((m) => m.id === section)!.label;
  return (
    <div className="shell">
      <aside className="nav">
        <div className="brand"><NovaLogo size={30} /> Nova <small>Admin</small></div>
        <nav>
          {MENU.map((m) => (
            <button key={m.id} className={section === m.id ? "on" : ""} onClick={() => go(m.id)}>
              <Icon name={m.icon} color={section === m.id ? "#5b4cf0" : "#5d606b"} /> <span>{m.label}</span>
              {counts[m.id] != null && <em>{fr.format(counts[m.id]!)}</em>}
            </button>
          ))}
        </nav>
        <div className="grow" />
        <div className="nav-foot">
          <div className="me"><span className="avatar">{email[0]?.toUpperCase() ?? "A"}</span><span className="ellipsis">{email}</span></div>
          <button onClick={() => setShowPw(true)}><Icon name="key" color="#5d606b" /> <span>Mot de passe</span></button>
          <button onClick={signOut}><Icon name="logout" color="#5d606b" /> <span>Se déconnecter</span></button>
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
          : section === "utilisateurs" ? <Users s={stats} onOpen={setOpen} />
          : section === "sauvegardes" ? <Backups token={token} tick={tick} onOpen={setOpen} />
          : <Activity token={token} tick={tick} onOpen={setOpen} />}
      </main>
      {open && <UserPanel id={open} token={token} onClose={() => setOpen(null)} />}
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
        <label className="field"><span>Mot de passe</span><input className="input" type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} required /></label>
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
            <div><h2>Derniers inscrits</h2><div className="sub">Nova Argent : {s.par_app.argent ?? 0} comptes · Nova Tâches : {s.par_app.taches ?? 0} comptes</div></div>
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

function Users({ s, onOpen }: { s: Stats; onOpen: (id: string) => void }) {
  const [q, setQ] = useState("");
  const [f, setF] = useState<"tous" | "argent" | "taches" | "jamais" | "sans">("tous");
  const [sort, setSort] = useState<"inscrit" | "activite" | "sauvegardes">("inscrit");
  const needle = q.trim().toLowerCase();
  const list = s.derniers
    .filter((u) => !needle || u.email.includes(needle) || country(u.pays).toLowerCase().includes(needle) || (u.ville ?? "").toLowerCase().includes(needle))
    .filter((u) => f === "tous" || (f === "jamais" ? !u.derniere : f === "sans" ? !u.recuperation : (u.apps ?? "").includes(f)))
    .sort((a, b) => sort === "sauvegardes" ? b.synchros - a.synchros : sort === "activite" ? (b.derniere ?? "").localeCompare(a.derniere ?? "") : b.created_at.localeCompare(a.created_at));
  return (
    <div className="card">
      <div className="card-head">
        <Chips value={f} onChange={setF} options={[["tous", `Tous (${s.derniers.length})`], ["argent", "Nova Argent"], ["taches", "Nova Tâches"], ["jamais", "Jamais sauvegardé"], ["sans", "Sans code"]]} />
        <div className="grow" />
        <select className="input select" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
          <option value="inscrit">Plus récents</option><option value="activite">Dernière sauvegarde</option><option value="sauvegardes">Plus de sauvegardes</option>
        </select>
        <input className="input search" placeholder="Chercher un e-mail, un pays, une ville" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <UserTable list={list} onOpen={onOpen} empty={s.derniers.length === 0 ? "Aucun utilisateur pour l'instant." : "Aucun compte ne correspond."} />
    </div>
  );
}

function UserTable({ list, onOpen, empty }: { list: UserRow[]; onOpen: (id: string) => void; empty: string }) {
  if (list.length === 0) return <div className="empty">{empty}</div>;
  return (
    <div style={{ overflowX: "auto" }}>
      <table className="table">
        <thead><tr><th>Compte</th><th>Lieu</th><th>Inscrit le</th><th>Applications</th><th>Dernière sauvegarde</th><th className="num">Sauvegardes</th></tr></thead>
        <tbody>
          {list.map((u) => (
            <tr key={u.id} className="clickable" onClick={() => onOpen(u.id)}>
              <td><span className="avatar">{u.email[0]?.toUpperCase()}</span>{u.email}{!u.recuperation && <span className="tag tag-warn" title="Pas de code de récupération">sans code</span>}</td>
              <td>{u.pays ? <>{flag(u.pays)} {u.ville ? `${u.ville}, ` : ""}{country(u.pays)}</> : <span className="muted">—</span>}</td>
              <td>{when(u.created_at)}</td>
              <td>{(u.apps ?? "").split(", ").filter(Boolean).map((a) => <span key={a} className={`tag tag-${a}`}>{a === "argent" ? "Argent" : "Tâches"}</span>)}{!u.apps && <span className="muted">—</span>}</td>
              <td>{when(u.derniere) ?? <span className="muted">jamais</span>}</td>
              <td className="num">{fr.format(u.synchros)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

type Copy = { path: string; app: string; kind: string; size: number; nb: number; device: string | null; updated_at: string; user_id: string; email: string };
function Backups({ token, tick, onOpen }: { token: string; tick: number; onOpen: (id: string) => void }) {
  const [list, setList] = useState<Copy[] | null>(null);
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  const [f, setF] = useState<"tous" | "argent" | "taches" | "jour" | "manuel" | "ancienne">("tous");
  useEffect(() => { api<{ sauvegardes: Copy[] }>("GET", "/api/admin/sauvegardes", undefined, token).then((d) => setList(d.sauvegardes)).catch((e) => setErr((e as Error).message)); }, [token, tick]);
  if (err) return <div className="card error">{err}</div>;
  if (!list) return <div className="card empty">Chargement…</div>;
  const needle = q.trim().toLowerCase();
  const shown = list.filter((c) => (f === "tous" || c.app === f || c.kind === f) && (!needle || c.email.includes(needle) || (c.device ?? "").toLowerCase().includes(needle)));
  const total = shown.reduce((n, c) => n + c.size, 0);
  return (
    <div className="card">
      <div className="card-head">
        <Chips value={f} onChange={setF} options={[["tous", `Toutes (${list.length})`], ["argent", "Nova Argent"], ["taches", "Nova Tâches"], ["jour", "Automatiques"], ["manuel", "Manuelles"], ["ancienne", "Anciennes"]]} />
        <div className="grow" />
        <input className="input search" placeholder="Chercher un e-mail ou un PC" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="sub" style={{ marginTop: 10 }}>{fr.format(shown.length)} sauvegardes · {size(total)}</div>
      {shown.length === 0 ? <div className="empty">{list.length === 0 ? "Aucune sauvegarde en ligne pour l'instant." : "Aucune sauvegarde ne correspond."}</div> : (
        <div style={{ overflowX: "auto" }}>
          <table className="table">
            <thead><tr><th>Date</th><th>Compte</th><th>Application</th><th>Type</th><th>PC</th><th className="num">Éléments</th><th className="num">Taille</th></tr></thead>
            <tbody>{shown.map((c) => (
              <tr key={c.path} className="clickable" onClick={() => onOpen(c.user_id)}>
                <td>{when(c.updated_at)}</td>
                <td><span className="avatar">{c.email[0]?.toUpperCase()}</span>{c.email}</td>
                <td><span className={`tag tag-${c.app}`}>{c.app === "argent" ? "Argent" : "Tâches"}</span></td>
                <td>{kinds[c.kind] ?? c.kind}</td>
                <td>{c.device ?? <span className="muted">—</span>}</td>
                <td className="num">{fr.format(c.nb)}</td>
                <td className="num">{size(c.size)}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}

type Act = { at: string; type: string; app: string | null; size: number | null; device: string | null; pays: string | null; ville: string | null; user_id: string; email: string };
function Activity({ token, tick, onOpen }: { token: string; tick: number; onOpen: (id: string) => void }) {
  const [list, setList] = useState<Act[] | null>(null);
  const [err, setErr] = useState("");
  const [f, setF] = useState<"tout" | "inscription" | "connexion" | "sauvegarde" | "securite">("tout");
  useEffect(() => { api<{ activite: Act[] }>("GET", "/api/admin/activite", undefined, token).then((d) => setList(d.activite)).catch((e) => setErr((e as Error).message)); }, [token, tick]);
  if (err) return <div className="card error">{err}</div>;
  if (!list) return <div className="card empty">Chargement…</div>;
  const security = ["code faux", "code de récupération", "nouveau mot de passe"];
  const shown = list.filter((a) => f === "tout" || (f === "securite" ? security.includes(a.type) : a.type === f));
  return (
    <div className="card">
      <Chips value={f} onChange={setF} options={[["tout", "Tout"], ["inscription", "Inscriptions"], ["connexion", "Connexions"], ["sauvegarde", "Sauvegardes"], ["securite", "Sécurité"]]} />
      {shown.length === 0 ? <div className="empty">Rien pour l&apos;instant.</div> : (
        <ul className="timeline">{shown.map((j, i) => (
          <li key={i} className="clickable" onClick={() => onOpen(j.user_id)}>
            <span className={`bullet b-${j.type === "sauvegarde" ? "sync" : j.type === "code faux" ? "bad" : "event"}`} />
            <div style={{ minWidth: 0 }}>
              <b>{j.type === "sauvegarde" ? `Sauvegarde ${j.app === "argent" ? "Nova Argent" : "Nova Tâches"}` : j.type[0].toUpperCase() + j.type.slice(1)}</b>
              <span className="muted"> · {j.email}</span>{j.size != null && <span className="muted"> · {size(j.size)}</span>}
              <div className="sub">{when(j.at)} · {j.device ?? "PC inconnu"} · {j.pays ? <>{flag(j.pays)} {j.ville ? `${j.ville}, ` : ""}{country(j.pays)}</> : "lieu inconnu"}</div>
            </div>
          </li>
        ))}</ul>
      )}
    </div>
  );
}

const regions = typeof Intl !== "undefined" && "DisplayNames" in Intl ? new Intl.DisplayNames(["fr"], { type: "region" }) : null;
function country(code: string | null) { if (!code) return ""; try { return regions?.of(code) ?? code; } catch { return code; } }
function flag(code: string) { return code.length === 2 ? String.fromCodePoint(...[...code.toUpperCase()].map((c) => 0x1f1a5 + c.charCodeAt(0))) : ""; }
function size(o: number | null) { if (o == null) return ""; return o < 1024 ? `${o} o` : o < 1048576 ? `${Math.round(o / 1024)} Ko` : `${(o / 1048576).toFixed(1)} Mo`; }

type Detail = {
  id: string; email: string; created_at: string; last_seen: string | null; pays: string | null; ville: string | null;
  recuperation: boolean; mot_de_passe_change: string | null; connexions: number;
  sauvegardes: { path: string; app: string; kind: string; size: number; nb: number; device: string | null; updated_at: string }[];
  journal: { at: string; type: string; app: string | null; kind: string | null; size: number | null; device: string | null; pays: string | null; ville: string | null }[];
};
const kinds: Record<string, string> = { jour: "Automatique", manuel: "Manuelle", ancienne: "Ancienne (reprise)" };

/** A side panel: one account, its copies and its history (when, where, which PC). */
function UserPanel({ id, token, onClose }: { id: string; token: string; onClose: () => void }) {
  const [d, setD] = useState<Detail | null>(null);
  const [err, setErr] = useState("");
  const [tab, setTab] = useState<"copies" | "journal">("copies");
  useEffect(() => { api<Detail>("GET", "/api/admin/utilisateur?id=" + id, undefined, token).then(setD).catch((e) => setErr((e as Error).message)); }, [id, token]);
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); }; addEventListener("keydown", k); return () => removeEventListener("keydown", k); }, [onClose]);
  const where = (p: string | null, v: string | null) => p ? <>{flag(p)} {v ? `${v}, ` : ""}{country(p)}</> : <span className="muted">lieu inconnu</span>;
  return (
    <div className="overlay side" onClick={onClose}>
      <aside className="panel" onClick={(e) => e.stopPropagation()}>
        <div className="panel-head">
          <span className="avatar big">{d?.email[0]?.toUpperCase() ?? "…"}</span>
          <div style={{ minWidth: 0 }}>
            <h2 className="ellipsis">{d?.email ?? "Chargement…"}</h2>
            {d && <div className="sub">Inscrit le {when(d.created_at)} · {where(d.pays, d.ville)}</div>}
          </div>
          <div className="grow" />
          <button className="btn btn-ghost icon" onClick={onClose} aria-label="Fermer">✕</button>
        </div>
        {err && <div className="error">{err}</div>}
        {d && (
          <>
            <div className="facts">
              <div><span>Dernière activité</span><b>{when(d.last_seen) ?? "—"}</b></div>
              <div><span>Sauvegardes en ligne</span><b>{fr.format(d.sauvegardes.length)}</b></div>
              <div><span>PC connectés</span><b>{fr.format(d.connexions)}</b></div>
              <div><span>Récupération par code</span><b className={d.recuperation ? "ok" : "warn"}>{d.recuperation ? "Oui" : "Non"}</b></div>
            </div>
            {d.mot_de_passe_change && <div className="sub" style={{ marginTop: 10 }}>Mot de passe changé avec le code le {when(d.mot_de_passe_change)}.</div>}
            <div className="tabs">
              <button className={tab === "copies" ? "on" : ""} onClick={() => setTab("copies")}>Sauvegardes ({d.sauvegardes.length})</button>
              <button className={tab === "journal" ? "on" : ""} onClick={() => setTab("journal")}>Historique ({d.journal.length})</button>
            </div>
            {tab === "copies" ? (
              d.sauvegardes.length === 0 ? <div className="empty">Aucune sauvegarde en ligne.</div> : (
                <table className="table compact">
                  <thead><tr><th>Date</th><th>Application</th><th>Type</th><th>PC</th><th className="num">Éléments</th><th className="num">Taille</th></tr></thead>
                  <tbody>{d.sauvegardes.map((c) => (
                    <tr key={c.path}><td>{when(c.updated_at)}</td><td><span className={`tag tag-${c.app}`}>{c.app === "argent" ? "Argent" : "Tâches"}</span></td><td>{kinds[c.kind] ?? c.kind}</td><td>{c.device ?? <span className="muted">—</span>}</td><td className="num">{fr.format(c.nb)}</td><td className="num">{size(c.size)}</td></tr>
                  ))}</tbody>
                </table>
              )
            ) : (
              d.journal.length === 0 ? <div className="empty">Rien pour l&apos;instant.</div> : (
                <ul className="timeline">{d.journal.map((j, i) => (
                  <li key={i}>
                    <span className={`bullet b-${j.type === "sauvegarde" ? "sync" : j.type === "code faux" ? "bad" : "event"}`} />
                    <div>
                      <b>{j.type === "sauvegarde" ? `Sauvegarde ${j.app === "argent" ? "Nova Argent" : "Nova Tâches"}` : j.type[0].toUpperCase() + j.type.slice(1)}</b>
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
        <label className="field"><span>Nouveau mot de passe</span><input className="input" type="password" autoComplete="new-password" value={a} onChange={(e) => setA(e.target.value)} /></label>
        <label className="field"><span>Encore une fois</span><input className="input" type="password" autoComplete="new-password" value={b} onChange={(e) => setB(e.target.value)} /></label>
        <div className={ok ? "success" : "error"}>{msg}</div>
        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 8 }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Fermer</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? "Enregistrement…" : "Enregistrer"}</button>
        </div>
      </form>
    </div>
  );
}
