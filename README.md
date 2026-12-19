# Nova — serveur et administration

Le serveur du **compte Nova**, utilisé par les applications Windows **Nova Argent** et **Nova Tâches**, et le **tableau de bord d'administration**.

Un seul projet **Next.js** :

- **l'API** : les applications y créent un compte, envoient leurs sauvegardes chiffrées, les récupèrent et se synchronisent ;
- **l'administration**, à l'adresse principale du site : connexion admin, puis le nombre d'utilisateurs, leurs sauvegardes, leurs pays et leur historique.

Une seule page publique : **[/telecharger](https://nova-all-backend.vercel.app/telecharger)**, avec un bouton de téléchargement par application (Nova Argent, Nova Tâches, Nova Notes, Nova Authentificateur, NovaDock). Les fichiers sont dans `public/telecharger/` ; pour une nouvelle version, lancer `publier.ps1` dans nova-all-in-one puis faire commit et push ici.

| | |
|---|---|
| Framework | Next.js 16 (App Router), React 19, TypeScript |
| Base de données | PostgreSQL, avec Drizzle ORM (migrations appliquées toutes seules) |
| Hébergement prévu | Vercel |
| Applications | [nova-all-in-one](https://github.com/bbasabana/nova-all-in-one) (Windows, C# / WPF) |

---

## Sommaire

1. [Mettre en ligne sur Vercel](#1-mettre-en-ligne-sur-vercel)
2. [Variables d'environnement](#2-variables-denvironnement)
3. [La base de données](#3-la-base-de-données)
4. [Le tableau de bord](#4-le-tableau-de-bord)
5. [Brancher les applications](#5-brancher-les-applications)
6. [Sécurité : ce que le serveur voit](#6-sécurité--ce-que-le-serveur-voit)
7. [Mot de passe oublié, code oublié](#7-mot-de-passe-oublié-code-oublié)
8. [L'API](#8-lapi)
9. [Travailler sur le projet](#9-travailler-sur-le-projet)
10. [Organisation des fichiers](#10-organisation-des-fichiers)
11. [En cas de problème](#11-en-cas-de-problème)

---

## 1. Mettre en ligne sur Vercel

1. Sur [vercel.com](https://vercel.com), choisir **Add New → Project**, puis importer le dépôt `bbasabana/nova-all-backend`.
2. Vercel reconnaît Next.js tout seul. Ne rien changer à « Build Command », « Output Directory » ni « Install Command ».
3. Ouvrir **Environment Variables** et ajouter les variables de la [section 2](#2-variables-denvironnement). Au minimum : `DATABASE_URL`, `JWT_SECRET`, `ADMIN_PASSWORD`.
4. Cliquer sur **Deploy**.
5. Vérifier que tout marche : ouvrir `https://<votre-projet>.vercel.app/api/sante`. La réponse doit être `{"ok":true,"service":"nova",…}`.
   - Si la réponse est `503` avec « n'arrive pas à joindre sa base de données », voir la [section 11](#11-en-cas-de-problème).
6. Ouvrir `https://<votre-projet>.vercel.app/` et se connecter avec `ADMIN_EMAIL` et `ADMIN_PASSWORD`.

Au premier appel, le serveur crée lui-même les tables et l'administrateur par défaut. Il n'y a aucune commande à lancer.

> **Modifier une variable** : après avoir changé une variable dans Vercel, il faut **redéployer** (Deployments → ⋯ → Redeploy) pour qu'elle soit prise en compte.


### Ou chez Miabi (ou tout hébergeur Docker), à côté de la base

Si la base n'a qu'une adresse interne (par exemple `mb-db-xxxx:5432` chez Miabi), le serveur doit tourner **chez le même hébergeur** : Vercel ne peut pas la joindre.

1. Miabi → **Applications → New application** → **Git repository**.
2. Repository URL : `https://github.com/bbasabana/nova-all-backend` · Branch : `main` · Build method : **Dockerfile** (le dépôt en contient un).
3. Container port : **3000** (http) · Network : **default** (le même que la base).
4. Variables d'environnement : les mêmes qu'à la [section 2](#2-variables-denvironnement), avec l'adresse interne de la base telle quelle dans `DATABASE_URL`.
5. Ajouter un domaine (route HTTPS) à l'application, puis vérifier `https://<domaine>/api/sante`.

### Vercel en relais vers Miabi

Quand le serveur tourne chez Miabi (base interne), le projet Vercel peut rester : il sert alors de **relais**.
Dans Vercel, une seule variable suffit, puis **Redeploy** :

| Variable | Valeur |
|---|---|
| `NOVA_BACKEND_URL` | l'adresse publique du serveur Miabi, par exemple `https://nova-backend.<domaine>` |

Supprimer alors `DATABASE_URL`, `JWT_SECRET`, `ADMIN_*` de Vercel : ils ne servent plus là-bas (ils sont chez Miabi).
Toutes les requêtes (admin et API) passent à Miabi ; les applications peuvent garder `https://nova-all-backend.vercel.app`.

---

## 2. Variables d'environnement

| Variable | Obligatoire | Exemple | Rôle |
|---|---|---|---|
| `DATABASE_URL` | **oui** | `postgres://user:motdepasse@hote.exemple.com:5432/postgres` | L'adresse de la base PostgreSQL. Elle doit être **joignable depuis Internet**. |
| `JWT_SECRET` | **oui** | 48 caractères au hasard | Signe les connexions. Si elle change, tout le monde est déconnecté, mais les données ne sont pas touchées. |
| `ADMIN_PASSWORD` | **oui** | un mot de passe solide | Mot de passe de l'administrateur par défaut, utilisé seulement à sa création. Ensuite, on le change avec le bouton **Mot de passe** du tableau de bord. |
| `ADMIN_EMAIL` | non | `admin@nova.local` | E-mail de l'administrateur par défaut. Par défaut : `admin@nova.local`. |
| `DATABASE_SSL` | non | `true` | À mettre si la base exige une connexion chiffrée et que l'adresse ne contient pas déjà `sslmode=require`. |
| `DATABASE_PREPARE` | non | `false` | À mettre si l'adresse passe par un *pooler* (PgBouncer, adresse « pooled » de Neon ou Supabase). |
| `DATABASE_POOL` | non | `3` | Connexions ouvertes par instance. Par défaut : 3 sur Vercel, 10 ailleurs. |
| `SIGNUPS_OPEN` | non | `false` | Ferme la création de nouveaux comptes. Les comptes existants continuent de marcher. |
| `MAX_FICHIER_MO` | non | `4` | Taille maximale d'une sauvegarde, en Mo. Par défaut : 4 sur Vercel (la limite de Vercel est 4,5 Mo), 25 ailleurs. |

Pour fabriquer un `JWT_SECRET`, dans PowerShell :

```powershell
[Convert]::ToBase64String((1..36 | ForEach-Object { Get-Random -Maximum 256 }) -as [byte[]])
```

> Ne mettez **jamais** ces valeurs dans le dépôt. Le fichier `.env` est ignoré par Git. Seul `.env.example`, qui ne contient aucun secret, est publié.

---

## 3. La base de données

### Où l'héberger

N'importe quel PostgreSQL 14 ou plus récent, **accessible depuis Internet** :

- **Neon**, le plus simple avec Vercel : dans le projet Vercel, ouvrir **Storage → Create Database → Neon**. Vercel remplit `DATABASE_URL` tout seul.
- **Supabase, Railway, Render, une machine à vous** : copier l'adresse **publique** de la base.

⚠️ Une adresse interne à un hébergeur, sans nom de domaine (par exemple `postgres://…@mb-db-xxxx:5432/…`), n'est joignable que depuis son propre réseau. **Vercel ne pourra pas l'atteindre.**

### Les tables

Elles sont définies dans `lib/schema.ts` :

| Table | Contenu |
|---|---|
| `users` | Les comptes Nova : e-mail, empreinte du mot de passe, clés scellées pour la récupération, dernier pays connu. |
| `sessions` | Une ligne par PC connecté, avec le jeton de renouvellement (haché). |
| `sauvegardes` | Les copies **chiffrées** des données (`bytea`), avec leur date, leur taille, leur nombre d'éléments et leur PC. |
| `synchros` | Chaque envoi d'une sauvegarde : date, application, PC, pays, ville. |
| `evenements` | Ce qui arrive à un compte : inscription, connexion, code faux, nouveau mot de passe, code de récupération. |
| `admins` | Les personnes qui peuvent ouvrir le tableau de bord. Ce ne sont pas des comptes Nova. |

### Les migrations

- Elles sont rangées dans `drizzle/` et appliquées **toutes seules au démarrage** du serveur.
- Après une modification de `lib/schema.ts` :
  1. lancer `npm run db:generate` ;
  2. faire un commit et un push : Vercel redéploie, et la migration s'applique au premier appel.
- Pour les appliquer à la main : `npm run db:migrate`. Il lit `DATABASE_URL` dans `.env` et crée aussi l'admin.
- Pour regarder la base : `npm run db:studio`.

---

## 4. Le tableau de bord

Adresse : `https://<votre-projet>.vercel.app/`. L'ancienne adresse `/admin` y renvoie.

- **Connexion** : avec `ADMIN_EMAIL` et `ADMIN_PASSWORD`. Le mot de passe ne quitte pas le navigateur : seule une empreinte PBKDF2 est envoyée.
- **Vue d'ensemble** :
  - utilisateurs (nouveaux sur 7 et 30 jours) ;
  - actifs (aujourd'hui et sur 7 jours) ;
  - synchronisations ;
  - nombre et poids des sauvegardes en ligne.
- **Graphiques** : synchronisations et nouveaux comptes par jour, sur 30 jours.
- **Utilisateurs** : la liste, avec une recherche par e-mail ou par pays. Pour chacun : pays, date d'inscription, applications utilisées, dernière sauvegarde, nombre de sauvegardes. La mention « sans code » signale un compte qui n'a pas encore de code de récupération.
- **Pays** : d'où viennent les utilisateurs.
- **Fiche d'un utilisateur**, en cliquant sur une ligne : un panneau sur le côté, avec deux onglets.
  - **Sauvegardes** : date, application, type (automatique, manuelle, ancienne reprise), PC, nombre d'éléments, taille.
  - **Historique** : chaque sauvegarde, connexion, code faux et changement de mot de passe, avec l'heure, le PC, le pays et la ville.
- **Mot de passe** : changer le mot de passe de l'administrateur.

Le pays et la ville viennent des en-têtes ajoutés par Vercel (`x-vercel-ip-country`, `x-vercel-ip-city`). Hors de Vercel, ils restent vides.

Le tableau de bord ne montre **jamais** le contenu des données (montants, comptes, tâches) : il est chiffré et le serveur ne peut pas le lire.

---

## 5. Brancher les applications

Une fois le site en ligne, les applications Windows ont besoin de son adresse. Deux façons :

- **Pour tous les PC** : la mettre dans `NovaCloud.DefaultUrl` (`src/NovaCloud.cs` du dépôt [nova-all-in-one](https://github.com/bbasabana/nova-all-in-one)), puis recompiler et redistribuer l'installateur.
- **Pour un seul PC** : créer le fichier `%APPDATA%\NovaDock\nova-cloud.json` avec le contenu `{ "url": "https://<votre-projet>.vercel.app" }`.

Ce que fait ensuite Nova Argent :

- à la première ouverture, il propose de créer un compte, de se connecter ou de continuer hors ligne ;
- tant qu'il n'y a pas de compte, il le rappelle à chaque ouverture ;
- avec un compte, il sauvegarde tout seul après chaque changement, garde une copie par jour et retrouve les données sur un autre PC.

---

## 6. Sécurité : ce que le serveur voit

- Les données sont **chiffrées sur le PC** avant l'envoi : AES-256 et HMAC-SHA256, avec une clé de données tirée au hasard sur le PC. Le serveur garde des fichiers qu'il **ne peut pas lire**.
- Le mot de passe **ne quitte jamais** le PC ni le navigateur. Seule une empreinte PBKDF2-SHA256 (100 000 tours) est envoyée, et le serveur la hache encore avec scrypt.
- Le serveur connaît seulement :
  - l'e-mail ;
  - la date, la taille et le nombre d'éléments de chaque sauvegarde ;
  - le nom du PC ;
  - le pays et la ville de connexion.
- Les connexions utilisent :
  - un jeton d'accès d'une heure ;
  - un jeton de renouvellement à usage unique, valable 90 jours, stocké haché.
- Chaque utilisateur ne voit que ses propres sauvegardes : le chemin est vérifié à chaque appel.
- Les connexions et les récupérations sont limitées en nombre d'essais par minute.

---

## 7. Mot de passe oublié, code oublié

Il n'y a pas de mail. C'est **le code de Nova Argent**, celui qu'on tape pour ouvrir l'application, qui sert de récupération.

- **À la création du compte**, le PC tire une clé de données au hasard et l'envoie **scellée deux fois** :
  - avec le mot de passe (`wrap_pw`) ;
  - avec le code (`wrap_pin`), accompagné d'une empreinte du code pour pouvoir le vérifier.

  Si le code change plus tard, le PC envoie tout seul la nouvelle version.
- **Mot de passe oublié**, dans Nova Argent : « Mot de passe oublié ? ».
  1. L'utilisateur donne son e-mail, son code et un nouveau mot de passe.
  2. Le serveur vérifie le code et renvoie la clé scellée par le code, avec un jeton valable 10 minutes.
  3. Le PC ouvre la clé et la scelle avec le nouveau mot de passe.
  4. Les autres PC sont déconnectés.

  Les sauvegardes en ligne **restent lisibles**. Après **5 codes faux**, la récupération est bloquée 30 minutes.
- **Code oublié**, sur l'écran verrouillé d'un PC connecté au compte : le mot de passe du compte, vérifié sur le PC même sans internet, permet de choisir un nouveau code.
- **Les deux oubliés** : il faut une sauvegarde fichier (clé USB, dossier) et son mot de passe.

> **Limite à connaître** : un code de 4 à 8 chiffres est court. Quelqu'un qui volerait **toute la base** pourrait essayer tous les codes hors ligne. Chaque essai coûte 300 000 tours PBKDF2, ce qui ralentit mais n'empêche pas. Le blocage après 5 essais ne protège que contre les essais faits en ligne. La base doit donc rester protégée : mot de passe fort, pas d'accès public à la console.

---

## 8. L'API

Toutes les réponses sont en JSON et les messages d'erreur sont en français, avec la forme `{ "error": "code", "message": "…" }`.

### Comptes

| Méthode | Chemin | Corps | Réponse |
|---|---|---|---|
| POST | `/api/auth/inscription` | `{ email, password, device?, wrap_pw?, wrap_pin?, pin_secret? }` | `201` + session, `wrap_pw`, `recuperation` |
| POST | `/api/auth/connexion` | `{ email, password, device? }` | session + `wrap_pw`, `recuperation`, `mot_de_passe_change` |
| POST | `/api/auth/renouveler` | `{ refresh_token }` | nouvelle session (l'ancien jeton ne marche plus) |
| POST | `/api/auth/deconnexion` | `{ refresh_token }` | oublie ce PC |
| POST | `/api/auth/recuperer` | `{ email, pin_secret }` | `{ wrap_pin, reset_token }` (10 min) |
| POST | `/api/auth/nouveau-mot-de-passe` | `{ reset_token, password, wrap_pw }` | nouvelle session ; les autres PC sont déconnectés |
| POST | `/api/compte/recuperation` 🔒 | `{ pin_secret, wrap_pin }` | enregistre le code de récupération |
| POST | `/api/compte/supprimer` 🔒 | — | efface le compte et toutes ses sauvegardes |

Dans ces appels, `password` et `pin_secret` sont des **empreintes PBKDF2 calculées sur le PC**, jamais le mot de passe ou le code eux-mêmes. Une session a la forme `{ access_token, refresh_token, expires_in, token_type, user: { id, email } }`.

### Sauvegardes

🔒 = en-tête `Authorization: Bearer <access_token>` obligatoire.

| Méthode | Chemin | Rôle |
|---|---|---|
| GET | `/api/sauvegardes?app=argent` 🔒 | Mes sauvegardes, sans leur contenu. `app` vaut `argent` ou `taches`. |
| PUT | `/api/sauvegardes?path=…&app=…&kind=…&nb=…&device=…` 🔒 | Envoie une sauvegarde chiffrée (corps binaire). Une sauvegarde au même `path` est remplacée. `kind` vaut `jour`, `manuel` ou `ancienne`. |
| GET | `/api/sauvegardes/fichier?path=…` 🔒 | Récupère une sauvegarde (binaire). |
| POST | `/api/sauvegardes/restauration` 🔒 | `{ app, path, kind, copy_at, ok, error, source, device }` : l'application dit quelle copie elle a restaurée (ou pas). |
| GET | `/api/support?depuis=…` 🔒 | Ma conversation avec le support (les nouveaux messages seulement avec `depuis`). |
| POST | `/api/support` 🔒 | `{ texte, app, device }` écrire au support. |
| POST | `/api/sauvegardes/supprimer` 🔒 | `{ paths: [...] }` |

### Administration

Ces appels exigent un jeton administrateur.

| Méthode | Chemin | Rôle |
|---|---|---|
| POST | `/api/admin/connexion` | `{ email, password }` donne un jeton admin |
| GET | `/api/admin/stats` | Chiffres, graphiques sur 30 jours, utilisateurs, pays |
| GET | `/api/admin/utilisateur?id=…` | Fiche d'un compte : sauvegardes et historique |
| GET | `/api/admin/sauvegardes` | Toutes les sauvegardes de tous les comptes (date, compte, application, PC, taille ; jamais le contenu) |
| GET | `/api/admin/activite` | Les 300 derniers événements de tous les comptes, avec lieu et PC |
| GET | `/api/admin/support` | Les conversations du support (non lues d'abord) ; `?id=` une conversation |
| POST | `/api/admin/support` | `{ user_id, texte }` répondre à quelqu'un |
| POST | `/api/admin/conseil` | `{ user_id, path }` conseiller une copie à restaurer (`path: null` pour l'enlever) |
| POST | `/api/admin/mot-de-passe` | Change le mot de passe de l'administrateur |

### Divers

| Méthode | Chemin | Rôle |
|---|---|---|
| GET | `/api/sante` | Le serveur et la base répondent |

---

## 9. Travailler sur le projet

Il faut Node.js 20 ou plus récent.

```powershell
npm install
Copy-Item .env.example .env   # puis remplir les valeurs
npm run dev                   # http://localhost:3000
```

Pour travailler **sans base PostgreSQL**, mettre `DATABASE_URL=pglite:./test-data` dans `.env` : une base PostgreSQL embarquée (PGlite) est alors créée dans ce dossier. Si `ADMIN_PASSWORD` est vide en local, un mot de passe admin est généré et écrit dans `.admin-mot-de-passe.txt`. Ce fichier est ignoré par Git.

### Tests

Ce sont 41 vérifications sur le serveur qui tourne. Elles couvrent :

- les comptes et les sauvegardes ;
- l'isolement entre comptes ;
- le renouvellement des connexions ;
- la récupération par le code et le blocage ;
- le tableau de bord, la fiche d'un compte et les pays ;
- la suppression d'un compte.

```powershell
# terminal 1 : le serveur, sur une base de test
$env:DATABASE_URL = "pglite:./test-data"; $env:JWT_SECRET = "un-secret-de-test-assez-long-1234567890"; $env:ADMIN_PASSWORD = "admin-test-123"
npm run build; npm start
```

```powershell
# terminal 2
npm test
```

Effacez le dossier `test-data` avant de relancer les tests. Ils supposent une base vide.

### Scripts

| Commande | Rôle |
|---|---|
| `npm run dev` | Serveur de développement |
| `npm run build` / `npm start` | Version de production |
| `npm test` | Tests de bout en bout (serveur lancé) |
| `npm run db:generate` | Nouvelle migration après un changement de `lib/schema.ts` |
| `npm run db:migrate` | Applique les migrations et crée l'admin à la main |
| `npm run db:studio` | Explorer la base |

---

## 10. Organisation des fichiers

```
app/
  page.tsx                  Tableau de bord admin (connexion, chiffres, graphiques, utilisateurs, fiche)
  admin/page.tsx            Ancienne adresse : renvoie à l'accueil
  layout.tsx, globals.css   Mise en page et styles (thème blanc)
  logo.tsx                  Logo Nova et icônes
  api/
    auth/…                  inscription, connexion, renouveler, deconnexion, recuperer, nouveau-mot-de-passe
    compte/…                recuperation, supprimer
    sauvegardes/…           liste et envoi, fichier, supprimer
    admin/…                 connexion, stats, utilisateur, mot-de-passe
    sante/                  état du serveur
lib/
  schema.ts                 Tables (Drizzle)
  db.ts                     Connexion PostgreSQL (ou PGlite en local)
  init.ts                   Démarrage : migrations et admin par défaut
  http.ts                   Contrôle des connexions, pays et ville, erreurs en français
  security.ts               Mots de passe (scrypt), jetons (JWT), limites d'essais
  accounts.ts               Sessions et historique des comptes
  copies.ts                 Format des sauvegardes
  stats.ts                  Chiffres du tableau de bord
drizzle/                    Migrations SQL
instrumentation.ts          Prépare la base au démarrage du serveur
scripts/migrate.mts         Migrations à la main
test/e2e.mts                Tests
```

---

## 11. En cas de problème

| Symptôme | Cause probable | Solution |
|---|---|---|
| `/api/sante` répond **503** « n'arrive pas à joindre sa base de données » | `DATABASE_URL` absente, adresse interne, mauvais mot de passe ou SSL exigé | Vérifier l'adresse (elle doit être publique), ajouter `DATABASE_SSL=true`, puis redéployer. Le détail s'affiche dans Vercel → Logs. |
| Erreurs « prepared statement » | La base passe par un *pooler* | Ajouter `DATABASE_PREPARE=false`. |
| Impossible de se connecter au tableau de bord | `ADMIN_PASSWORD` absente lors du premier démarrage | L'ajouter, puis redéployer. Le message « ADMIN_PASSWORD manque » apparaît dans les logs. |
| Tout le monde est déconnecté | `JWT_SECRET` a changé | C'est normal : chacun se reconnecte, et aucune donnée n'est perdue. |
| « Fichier trop gros » | Sauvegarde de plus de 4 Mo (limite de Vercel) | Rare : les données sont compressées avant l'envoi. |
| Pas de pays dans le tableau de bord | Le site ne tourne pas sur Vercel, ou il n'y a pas encore de connexion | Les pays apparaissent avec les premières connexions sur Vercel. |
