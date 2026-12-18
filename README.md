# nova-all-backend

Le serveur du **compte Nova** : il garde les comptes de Nova Argent et Nova Tâches, leurs sauvegardes chiffrées, les synchronisations, et sert le **tableau de bord** des administrateurs.

**Node.js · Hono · Drizzle ORM · PostgreSQL** — déployable sur **Vercel**, Docker ou n'importe quel serveur Node.

> Les applications Windows sont dans le dépôt [nova-all-in-one](https://github.com/bbasabana/nova-all-in-one).

---

## Ce que le serveur voit (et ne voit pas)

- Les données sont **chiffrées sur le PC** avant l'envoi (AES-256 + HMAC), avec une clé tirée du mot de passe. Le serveur garde des fichiers qu'il **ne peut pas lire**.
- Le mot de passe ne quitte jamais le PC : l'app envoie une empreinte PBKDF2-SHA256, que le serveur hache encore (scrypt).
- Le serveur connaît seulement : l'e-mail, la date de chaque copie, sa taille, son nombre de mouvements, l'application.

## Déployer sur Vercel

1. **New Project** → importer ce dépôt. Framework : *Other*. Rien à changer dans les commandes.
2. **Settings → Environment Variables** : ajouter les variables ci-dessous (Production, Preview).
3. **Deploy**. Au premier appel, le serveur crée les tables (migrations Drizzle) et l'admin par défaut.
4. Vérifier : `https://<ton-projet>.vercel.app/api/sante` doit répondre `{"ok":true,…}`.
5. Le tableau de bord : `https://<ton-projet>.vercel.app/` (ou `/admin`).

⚠️ La base doit être **joignable depuis Internet** : une adresse interne à un hébergeur (sans point, ex. `mb-db-xxxx`) ne marche pas depuis Vercel. Prends l'adresse publique de la base chez ton fournisseur (ou une base Neon / Vercel Postgres).

### Variables d'environnement

| Variable | Obligatoire | Rôle |
|---|---|---|
| `DATABASE_URL` | oui | `postgres://utilisateur:motdepasse@hote-public:5432/postgres` |
| `JWT_SECRET` | oui | Longue valeur aléatoire (32 caractères au moins), secrète. La changer déconnecte tout le monde. |
| `ADMIN_EMAIL` | non | E-mail de l'admin par défaut (`admin@nova.local`) |
| `ADMIN_PASSWORD` | **oui sur Vercel** | Mot de passe de l'admin par défaut (utilisé seulement à sa création) |
| `DATABASE_SSL` | non | `true` si la base exige SSL (souvent le cas en ligne) |
| `DATABASE_PREPARE` | non | `false` si la base passe par un *pooler* (PgBouncer, Neon pooled, Supabase pooler) |
| `DATABASE_POOL` | non | Connexions par instance (3 sur Vercel, 10 ailleurs) |
| `SIGNUPS_OPEN` | non | `false` pour fermer la création de comptes |
| `MAX_FICHIER_MO` | non | Taille max d'une copie (4 Mo sur Vercel, 25 ailleurs) |

## Lancer ailleurs

```
cp .env.example .env      # puis remplir
npm install
npm start                 # port 3000
```

Docker : `docker build -t nova-serveur .` puis `docker run -p 3000:3000 --env-file .env nova-serveur`.

Sans `ADMIN_PASSWORD` (hors Vercel), un mot de passe est créé et écrit dans `.admin-mot-de-passe.txt` (jamais dans les journaux). Le changer ensuite avec le bouton **Mot de passe** du tableau de bord, puis effacer ce fichier.

## Brancher les applications

Mettre l'adresse du serveur dans `NovaCloud.DefaultUrl` (`src/NovaCloud.cs` du dépôt nova-all-in-one), puis recompiler. Ou, sur un seul PC : `%APPDATA%\NovaDock\nova-cloud.json` → `{ "url": "https://<ton-projet>.vercel.app" }`.

## L'API

| Méthode | Chemin | Rôle |
|---|---|---|
| POST | `/api/auth/inscription` | Créer un compte `{ email, password }` (password = empreinte) |
| POST | `/api/auth/connexion` | Se connecter |
| POST | `/api/auth/renouveler` | `{ refresh_token }` → nouvelle connexion (jeton à usage unique) |
| POST | `/api/auth/deconnexion` | Oublier ce PC |
| GET | `/api/sauvegardes?app=argent` | Mes copies (sans leur contenu) |
| PUT | `/api/sauvegardes?path=…&app=…&kind=…&nb=…&device=…` | Envoyer une copie chiffrée (corps binaire) |
| GET | `/api/sauvegardes/fichier?path=…` | Récupérer une copie |
| POST | `/api/sauvegardes/supprimer` | `{ paths: [...] }` |
| POST | `/api/compte/supprimer` | Effacer le compte et toutes ses copies |
| POST | `/api/admin/connexion` | Connexion au tableau de bord |
| GET | `/api/admin/stats` | Utilisateurs, actifs, synchronisations, séries sur 30 jours |
| POST | `/api/admin/mot-de-passe` | Changer le mot de passe de l'admin |
| GET | `/api/sante` | Le serveur et la base répondent |

Connexion : en-tête `Authorization: Bearer <access_token>` (valable 1 h, renouvelé par les apps).

## La base (Drizzle)

- Le schéma : `src/schema.ts` — tables `users`, `sessions`, `sauvegardes` (copies en `bytea`), `synchros`, `admins`.
- Les migrations : `drizzle/`, appliquées toutes seules au démarrage.
- Après un changement du schéma : `npm run db:generate`, puis déployer.
- `npm run db:migrate` : appliquer les migrations et créer l'admin à la main.
- `npm run db:studio` : explorer la base.

## Tester

```
npm test
```

26 vérifications sur une base PostgreSQL de test en mémoire (PGlite) : comptes, copies, isolement entre comptes, renouvellement, tableau de bord, suppression du compte.

## Organisation

```
api/index.ts        Point d'entrée Vercel (toutes les requêtes)
src/app.ts          Les routes (Hono)
src/schema.ts       Les tables (Drizzle)
src/db.ts           Connexion PostgreSQL (ou PGlite pour les tests)
src/init.ts         Démarrage : migrations + admin par défaut
src/admin.ts        Admin par défaut
src/security.ts     Mots de passe, jetons, limites d'essais
src/server.ts       Serveur classique (Docker, VPS)
public/             Le tableau de bord
drizzle/            Les migrations
test/e2e.ts         Les tests
```
