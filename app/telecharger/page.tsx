import type { Metadata } from "next";
import { readFileSync } from "node:fs";
import { join } from "node:path";

export const metadata: Metadata = {
  title: "Télécharger Nova",
  description: "Nova Argent, Nova Tâches, Nova Notes, Nova Authentificateur et NovaDock pour Windows 10 et 11.",
  robots: { index: true },
};

type Info = { version: string; date: string; files: { file: string; icon: string; size: number }[] };

const APPS: Record<string, { name: string; text: string; color: string }> = {
  "Nova-Argent.exe": { name: "Nova Argent", text: "Tes comptes, banque, mobile money, dépenses, dettes, budgets et un coach qui te prévient.", color: "#1f9d55" },
  "Nova-Taches.exe": { name: "Nova Tâches", text: "Tes projets et tes tâches, avec rappels et vue claire de la journée.", color: "#3b6fe0" },
  "Nova-Notes.exe": { name: "Nova Notes", text: "Notes, accès, mots de passe, codes 2FA et dates de fin d'hébergement ou d'abonnement.", color: "#7a4fe0" },
  "Nova-Authentificateur.exe": { name: "Nova Authentificateur", text: "Tes codes à 2 étapes sur le PC : scan avec la caméra, import de Google Authenticator.", color: "#2a7de1" },
  "NovaDock.exe": { name: "NovaDock", text: "Le menu en bas de l'écran qui réunit toutes les applications Nova. Démarre avec Windows.", color: "#1f1e1b" },
};

function info(): Info {
  return JSON.parse(readFileSync(join(process.cwd(), "public", "telecharger", "version.json"), "utf8").replace(/^\uFEFF/, ""));
}

const mo = (n: number) => (n / 1048576).toFixed(1).replace(".", ",") + " Mo";

export default function Telecharger() {
  const v = info();
  const version = v.version.replace(/(\.0)+$/, "");
  return (
    <main className="dl">
      <header className="dl-head">
        <h1>Télécharger Nova</h1>
        <p>Des applications simples pour Windows 10 et 11. Tes données restent sur ton PC, chiffrées, et se sauvegardent sur ton compte Nova si tu le veux.</p>
        <span className="dl-ver">Version {version} · {new Date(v.date).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })}</span>
      </header>

      <section className="dl-grid">
        {v.files.map((f) => {
          const a = APPS[f.file];
          if (!a) return null;
          return (
            <a key={f.file} className="dl-card" href={`/telecharger/${f.file}`} download>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/telecharger/${f.icon}`} alt="" width={64} height={64} />
              <div className="dl-body">
                <h2>{a.name}</h2>
                <p>{a.text}</p>
              </div>
              <span className="dl-btn" style={{ background: a.color }}>
                Télécharger <small>{mo(f.size)}</small>
              </span>
            </a>
          );
        })}
      </section>

      <section className="dl-help">
        <h3>Comment installer</h3>
        <ol>
          <li>Télécharge l&apos;application que tu veux et ouvre le fichier.</li>
          <li>L&apos;installation te propose aussi les autres applications Nova : coche celles que tu veux, ou installe-les plus tard depuis les réglages.</li>
          <li>Si Windows affiche « Windows a protégé votre ordinateur », clique sur <b>Informations complémentaires</b> puis <b>Exécuter quand même</b>.</li>
          <li>Crée ton compte Nova dans l&apos;application pour sauvegarder et retrouver tes données sur un autre PC.</li>
        </ol>
      </section>
    </main>
  );
}
