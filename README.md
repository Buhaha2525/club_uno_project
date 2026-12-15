# SecondTech Sn (club_uno_project)

Application qui met en relation acheteurs et vendeurs de matériel informatique et électronique neuf ou d'occasion au Sénégal.

| Partie | Techno                                          | Dossier    |
| ------ | ----------------------------------------------- | ---------- |
| API    | NestJS 11 + TypeORM + PostgreSQL 16             | `apps/api` |
| Site   | React 19 + Vite + React Router (mobile d'abord) | `apps/web` |

## Démarrer en local

Prérequis : Node.js 22.12+ (voir `.nvmrc`) et Docker.

```bash
cp .env.example .env
docker compose up -d db          # PostgreSQL (bases secondtech + secondtech_test)
npm install
export $(grep -v '^#' .env | xargs)   # charge les variables (ou utilisez direnv)
npm run db:migrate               # crée les tables
npm run db:seed                  # 9 catégories + compte admin (ADMIN_PHONE / ADMIN_PASSWORD)
npm run dev:api                  # http://localhost:3000
npm run dev:web                  # http://localhost:5173  → /inscription
```

En développement, `SMS_PROVIDER=console` : le SMS et son code s'affichent dans le terminal de l'API.

`npm run db:seed` peut être relancé sans risque : les catégories sont mises à jour (jamais dupliquées) et le compte admin n'est créé que s'il n'existe pas.
En production (sans ts-node) : `npm run seed:prod -w apps/api` après `npm run build`.

Promouvoir un compte existant administrateur, ou réinitialiser le mot de passe de l'admin :

```bash
ADMIN_PHONE="77 000 00 00" ADMIN_PASSWORD="un-mot-de-passe-long" ADMIN_PRENOM="Awa" npm run seed:admin -w apps/api
```

## Tests et qualité

```bash
npm run lint            # Prettier + ESLint (0 avertissement) + TypeScript
npm test                # tests unitaires API (Jest) + site (Vitest)
npm run test:coverage   # idem avec seuils de couverture (échec si en dessous)
npm run test:e2e        # tests de bout en bout de l'API sur PostgreSQL (base secondtech_test)
npm run format          # corrige le formatage
```

## Intégration continue

`.github/workflows/ci.yml` s'exécute à chaque Pull Request et à chaque push sur `main` / `develop` :

| Job                 | Contrôles                                                                                                       |
| ------------------- | --------------------------------------------------------------------------------------------------------------- |
| Lint, format, types | Prettier, ESLint sans avertissement, TypeScript API + site                                                      |
| Tests unitaires     | Jest et Vitest sur Node 22 **et** 24, seuils de couverture, rapports téléchargeables                            |
| Bout en bout        | PostgreSQL 16 réel, migrations up → down → up, tests e2e de l'API                                               |
| Build               | build de production + vérification que l'API refuse de démarrer avec une configuration de production incomplète |
| Sécurité            | `npm audit` des dépendances de production, recherche de secrets (gitleaks)                                      |
| **CI OK**           | réussit seulement si tous les jobs ont réussi                                                                   |

**À faire une fois sur GitHub** (Settings → Branches → Add rule pour `main`) : cocher « Require a pull request before merging » et « Require status checks to pass », puis sélectionner le contrôle **CI OK**.

Dependabot (`.github/dependabot.yml`) propose chaque lundi les mises à jour de dépendances, regroupées par famille.

## Fonctionnalités livrées

### US-01 — Création de compte vendeur

- `POST /auth/register` : prénom, nom, téléphone, email (facultatif), mot de passe, ville.
- Numéros sénégalais acceptés : 70, 75, 76, 77, 78 et 33, avec ou sans +221 / 00221 ; stockés sur 9 chiffres (`771234567`).
- Un numéro = un compte : 409 si le numéro est déjà vérifié ; un compte jamais vérifié est mis à jour.
- Mot de passe haché avec bcrypt (12 tours), 8 caractères minimum, jamais renvoyé.
- Compte créé au statut `EN_ATTENTE_OTP` ; l'envoi du code passe par `OtpSender` (implémentation réelle : US-02).
- Erreurs renvoyées champ par champ, en français : `{ "message": "...", "errors": { "telephone": "..." } }`.
- Page `/inscription` mobile avec validation immédiate sous chaque champ.

### US-02 — Vérification du numéro par SMS

- Code à 6 chiffres (`crypto.randomInt`), stocké haché (bcrypt), valable 5 minutes, à usage unique.
- `POST /auth/verify-otp` : 5 essais maximum (« Code incorrect — 4 essais restants »…), puis compte `ACTIF` + JWT 24 h.
- `POST /auth/resend-otp` : nouveau code, l'ancien est invalidé ; 45 s minimum entre deux renvois.
- 5 codes maximum par numéro et par heure (429) ; limites par adresse IP sur `/auth/*`.
- Fournisseurs SMS : `console` (dev), `twilio`, `infobip`, `orange` via `SMS_PROVIDER`. Si l'envoi échoue : 503 et code invalidé.
- La réponse de renvoi est identique que le numéro soit inscrit ou non (pas de fuite d'information).
- En production, l'API refuse de démarrer sans `JWT_SECRET` solide ni vrai fournisseur SMS.
- Page `/verification` : 6 cases, passage automatique, collage et remplissage automatique Android, validation automatique, compte à rebours de 45 s.

### US-03 — Connexion vendeur / administrateur

- `POST /auth/login` : numéro + mot de passe → JWT 24 h (`JWT_EXPIRES_IN`) + prénom et rôle.
  - Erreur unique « Numéro ou mot de passe incorrect » (401), que le numéro existe ou non (même durée de réponse).
  - Compte suspendu : 403 « Compte suspendu. Contactez le support. ».
  - Numéro jamais vérifié : un code est renvoyé automatiquement, 403 `OTP_REQUIRED` → le front ouvre `/verification`.
  - 10 tentatives par minute et par IP (`LOGIN_RATE_LIMIT_PER_MINUTE`).
- `GET /auth/me` : profil de l'utilisateur connecté.
- Guards NestJS : `@Auth()` (JWT obligatoire, compte relu en base à chaque requête : suspension et changement de rôle immédiats) et `@Auth(Role.ADMIN)` (`JwtAuthGuard` + `RolesGuard`). Codes d'erreur : `AUTH_REQUIRED`, `SESSION_EXPIRED` (401), `ACCOUNT_SUSPENDED`, `FORBIDDEN` (403).
- `GET /admin/stats` (admin uniquement) : comptes vendeurs par statut.
- Front : page `/connexion`, session dans `localStorage`, `AuthProvider` + `RequireAuth` sur `/vendeur` et `/admin`, déconnexion automatique à l'expiration du jeton ou sur un 401 de l'API, retour à la page demandée après reconnexion.
- Tester l'expiration : lancer l'API avec `JWT_EXPIRES_IN=1m`, se connecter, attendre 1 minute → retour sur `/connexion` avec « Votre session a expiré. Reconnectez-vous. ».

### US-04 — Catégories V1

- Table `categories` (`nom`, `slug` unique, `icone` Lucide, `ordre`, `actif`) ; les 9 catégories du CDC sont définies dans `modules/categories/categories.data.ts`.
- `npm run db:seed` : crée ou remet à jour les catégories par `slug` (nom, icône, ordre), sans jamais réactiver une catégorie désactivée par un admin, puis crée l'admin initial.
- `GET /categories` (public) : catégories actives triées par ordre — `[{ id, nom, slug, icone, ordre }]`, mis en cache 5 min (`Cache-Control`).
- `npm run migration:check` annule désormais toutes les migrations (pas un nombre fixe) ; la CI vérifie aussi que le seed lancé deux fois laisse 9 catégories et 1 admin.

### US-05 — Dépôt d'annonce sans compte (formulaire en 3 étapes)

- Page `/deposer` : barre de progression **1. Produit · 2. Photos · 3. Prix & contact**, boutons « Retour » (rien n'est perdu) et « Continuer » (validation de l'étape, erreur sous le champ, focus sur le premier champ fautif).
- Règles dans `apps/web/src/lib/annonce.ts` : titre 5–80, catégorie (`GET /categories`), état en « chips », description **80 caractères minimum** (500 conseillés — arbitrage n° 1 de la carte « Points à arbitrer », constante `DESCRIPTION_MIN`), prix ≥ 100 FCFA affiché « 185 000 », ville + quartier, téléphone (+221) et WhatsApp facultatif, 1 à 6 photos.
- Photos (`components/PhotoManager.tsx`) : JPEG/PNG/WEBP, 5 Mo max, 6 max, grille 3 colonnes, photo principale. La compression et l'envoi Cloudinary viennent avec US-07.
- Brouillon sauvegardé automatiquement dans IndexedDB (`lib/draft.ts`, photos comprises) : onglet fermé ou page rechargée → « Brouillon retrouvé ✓ ».
- « Publier mon annonce » sans compte → `/inscription` avec le bandeau « Votre annonce … est enregistrée ✓ » ; le brouillon est marqué `aPublier` pour US-06.

## Conventions

Voir [CONTRIBUTING.md](CONTRIBUTING.md).
