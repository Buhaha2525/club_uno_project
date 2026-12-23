# SecondTech Sn (club_uno_project)

Application qui met en relation acheteurs et vendeurs de matériel informatique et électronique neuf ou d'occasion au Sénégal.

| Partie | Techno                                          | Dossier    |
| ------ | ----------------------------------------------- | ---------- |
| API    | NestJS 11 + TypeORM + PostgreSQL 16             | `apps/api` |
| Site   | React 19 + Vite + React Router (mobile d'abord) | `apps/web` |

## Démarrer en local

Prérequis : [Docker Desktop](https://www.docker.com/products/docker-desktop/) (Windows / Mac) ou Docker Engine (Linux), et Node.js 22.12+ (voir `.nvmrc`) pour le mode développement.

### Option A — tout-en-un avec Docker (le plus simple)

```bash
cp .env.example .env
docker compose up --build        # base + API + site ; Ctrl+C pour arrêter
```

| Adresse                          | Contenu                                    |
| -------------------------------- | ------------------------------------------ |
| http://localhost:5173            | Site (catalogue, `/deposer`, `/connexion`) |
| http://localhost:3000/docs       | Documentation Swagger de l'API             |
| http://localhost:3000/categories | Les 9 catégories                           |
| http://localhost:3000/health     | État de l'API et de la base                |

Au démarrage, le conteneur de l'API applique les migrations puis le seed (9 catégories + admin `770000000` / `admin-local-secondtech`, modifiables dans `.env`). Les codes SMS s'affichent dans les journaux : `docker compose logs -f api`.
Ce mode sert à **essayer** la plateforme : après une modification du code, relancer `docker compose up --build`.

### Option B — développement (rechargement automatique)

```bash
cp .env.example .env
docker compose up -d db          # PostgreSQL 16 seul (bases secondtech + secondtech_test)
npm install
set -a; source .env; set +a      # charge les variables dans le terminal (ou utilisez direnv)
npm run db:migrate               # crée les tables
npm run db:seed                  # 9 catégories + compte admin (ADMIN_PHONE / ADMIN_PASSWORD)
npm run dev:api                  # http://localhost:3000 (Swagger : /docs)
npm run dev:web                  # http://localhost:5173
```

En développement, `SMS_PROVIDER=console` : le SMS et son code s'affichent dans le terminal de l'API.
Chaque variable est expliquée dans `.env.example`.

`npm run db:seed` peut être relancé sans risque : les catégories sont mises à jour (jamais dupliquées) et le compte admin n'est créé que s'il n'existe pas.
En production (sans ts-node), après `npm run build` : `npm run migration:prod -w apps/api` puis `npm run seed:prod -w apps/api`.

### Problèmes fréquents

| Symptôme                                                            | Solution                                                                                                                                                                                                                       |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `Cannot connect to the Docker daemon` / `docker: command not found` | Docker Desktop n'est pas lancé : l'ouvrir et attendre « Engine running ». Sous Linux : `sudo systemctl start docker`.                                                                                                          |
| `port is already allocated` / `address already in use` sur 5432     | Un PostgreSQL tourne déjà sur le PC. L'arrêter (Mac : `brew services stop postgresql`, Windows : service « postgresql » dans services.msc) ou changer de port : `DB_PORT=5433` dans `.env` **et** `:5433` dans `DATABASE_URL`. |
| Même erreur sur 3000 ou 5173                                        | `npm run dev:api` / `dev:web` tourne déjà, ou un autre projet. Arrêter l'autre programme ou changer `API_PORT` / `WEB_PORT` dans `.env`.                                                                                       |
| `ECONNREFUSED 127.0.0.1:5432` au lancement de l'API ou des tests    | La base n'est pas démarrée : `docker compose up -d db`, puis vérifier `docker compose ps` (état `healthy`).                                                                                                                    |
| `password authentication failed for user "secondtech"`              | Le volume a été créé avec d'autres identifiants. Repartir de zéro : `docker compose down -v` (**efface les données locales**) puis `docker compose up -d db`.                                                                  |
| `database "secondtech_test" does not exist` (tests e2e)             | Le volume date d'avant le script d'initialisation : `docker compose exec db createdb -U secondtech secondtech_test`.                                                                                                           |
| Le site affiche « Connexion impossible »                            | L'API n'est pas lancée, ou `VITE_API_URL` ne pointe pas vers elle. Après modification de `VITE_API_URL`, relancer `npm run dev:web` (ou `docker compose up --build`).                                                          |
| Erreur CORS dans la console du navigateur                           | Ajouter l'adresse du site à `CORS_ORIGIN` (séparées par des virgules) puis relancer l'API.                                                                                                                                     |
| `relation "categories" does not exist`                              | Les migrations n'ont pas été appliquées : `npm run db:migrate`.                                                                                                                                                                |
| `Configuration invalide` au démarrage de l'API                      | Le message liste les variables manquantes (ex. `JWT_SECRET` en production, identifiants SMS) : compléter `.env`.                                                                                                               |
| Build Docker très lent ou « no space left on device »               | Libérer de la place : `docker system prune` (supprime les images et conteneurs inutilisés).                                                                                                                                    |
| Mac M1/M2 : avertissement `platform (linux/amd64) does not match`   | Sans conséquence : les images utilisées existent en arm64. Sinon, mettre à jour Docker Desktop.                                                                                                                                |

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

### T-02 — Docker Compose local

- `docker-compose.yml` : `db` (PostgreSQL 16), `api` (image `apps/api/Dockerfile`, migrations + seed au démarrage via `RUN_MIGRATIONS` / `RUN_SEED`), `web` (build Vite servi par Nginx, `apps/web/nginx.conf`). Ports modifiables : `DB_PORT`, `API_PORT`, `WEB_PORT`.
- Swagger sur `/docs` (activé hors production, `SWAGGER_ENABLED` pour forcer) ; `GET /health` vérifie l'API et la base (healthcheck Docker).
- La CI construit les images, lance `docker compose up --build` et vérifie `/health`, `/docs`, les 9 catégories et le site.

### T-04 — Fournisseurs externes

- Comparatif SMS / photos / emails, coûts estimés et choix recommandé : [`docs/fournisseurs-externes.md`](docs/fournisseurs-externes.md).
- Tester un vrai SMS avec le fournisseur configuré : `npm run sms:test -w apps/api -- 77 123 45 67` (affiche le temps de réponse et l'opérateur ; noter l'heure de réception).
- Variables `ORANGE_*`, `INFOBIP_*`, `TWILIO_*`, `CLOUDINARY_*`, `MAIL_*`, `BREVO_API_KEY` documentées dans `.env.example` ; les valeurs réelles vivent dans le gestionnaire de mots de passe de l'équipe.

### T-05 — Schéma de la base (entités TypeORM + migrations)

- 6 tables : `users`, `otp_codes`, `categories`, `annonces`, `photos`, `admin_logs` — schéma : [`docs/schema-base.svg`](docs/schema-base.svg).
- Champs ajoutés au CDC §9.2 : quartier, marque, année d'achat, couleur, référence, WhatsApp, motif de rejet, compteur de vues, dates de publication / de vente.
- Règles portées par PostgreSQL : prix entier > 0 ; 1 à 6 photos (positions 0–5) et une seule principale (index unique partiel) ; motif obligatoire si l'annonce est rejetée ; supprimer un vendeur supprime ses annonces et leurs photos ; une catégorie utilisée ne peut pas être supprimée ; le journal admin survit à la suppression d'un admin.
- Index : statut + date de publication, catégorie, prix, ville, vendeur, date de création, recherche plein texte `pg_trgm` + `unaccent` (expression `immutable_unaccent(lower(titre || ' ' || description))`, à reprendre telle quelle dans US-12).
- Extensions : `pgcrypto`, `pg_trgm`, `unaccent`.
- Nouvelle migration après un changement d'entité : `npm run migration:generate -w apps/api --name=AjoutXxx` (jamais modifier une migration déjà fusionnée).
- `npm run schema:check -w apps/api` échoue si une entité a changé sans migration ; la CI le lance à chaque PR.

### US-06 — Publication après inscription (aucune ressaisie)

- « Publier » sans session : le brouillon complet (champs + photos en Blob) reste dans IndexedDB, puis `/inscription` affiche « Votre annonce « … » est enregistrée ✓ » avec téléphone et ville déjà remplis.
- Après le code SMS (`/verification`) ou via « Déjà un compte ? Se connecter », la page `/publication` envoie les photos une par une (« Envoi des photos 2/4… »), crée l'annonce (`POST /annonces`, statut **En attente**), vide le brouillon et ouvre `/vendeur` : « Annonce envoyée ✓ Elle sera visible après validation. »
- Coupure réseau : le brouillon reste, message clair + bouton « Réessayer ». Les photos déjà reçues ne sont pas renvoyées et la référence d'envoi (`clientRef`) empêche toute annonce en double.
- API : `POST /uploads/photos` (JPEG/PNG/WEBP vérifiés par leur contenu, 5 Mo, 30 envois/min), `POST /annonces`, `GET /vendeur/annonces`.
- Stockage des photos : voir US-07.

### US-07 — Photos : compression dans le navigateur et Cloudinary

- 1 à 6 photos, JPEG/PNG/WEBP. Refus avec un message par fichier : format (« "photo.heic" : format non accepté… »), poids, 7e photo, image illisible. « Continuer » est bloqué sans photo et pendant la préparation.
- Chaque photo est compressée dès qu'on la choisit : 1600 px maximum, WEBP qualité 0,8 (JPEG si le navigateur ne sait pas produire de WEBP). Si le résultat dépasse 600 Ko, la qualité descend à 0,7 puis 0,6. Orientation de l'appareil photo respectée.
- Limite de 5 Mo : elle s'applique à la photo envoyée, après compression. Un original jusqu'à 20 Mo (photo de téléphone) est donc accepté puis allégé ; exemple mesuré : 8,3 Mo → 464 Ko.
- `POST /uploads/signature` (vendeur connecté) indique comment envoyer :
  - `cloudinary` : envoi **direct** du navigateur vers Cloudinary, avec des champs signés par l'API (dossier `secondtech/annonces/<vendeur>`, formats jpg/png/webp, redimensionnement 1600 px). Le secret ne quitte jamais l'API.
  - `local` : envoi vers `POST /uploads/photos` (développement).
- À la création de l'annonce, l'API revérifie la réponse signée de Cloudinary (`public_id` + `version`), sans appel réseau : impossible d'utiliser une photo qui n'est pas passée par notre compte ou qui appartient à un autre vendeur.
- Activer Cloudinary : `PHOTO_STORAGE=cloudinary` + `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` dans `.env` (aucun « upload preset » à créer).

### US-08 — Photo principale, suppression et ordre des photos

- « × » supprime une photo en un geste. « ☆ » choisit la photo principale (bandeau orange « ★ Principale »), une seule à la fois, sans changer l'ordre.
- Par défaut, la première photo ajoutée est la principale. Si on supprime la principale, la première photo restante le devient.
- « ⠿ » réordonne les photos par glisser-déposer, au doigt ou à la souris (événements « pointer »), ou au clavier avec les flèches.
- API : ordre (`position`) et photo principale enregistrés à la création ; plus d'une principale → 400. L'index unique partiel `uq_photos_principale` reste la garantie en base.
- Vignette 4:3 : `annonce.mapper.ts` → `thumb()` ajoute `c_fill,g_auto,ar_4:3,w_480` aux URL Cloudinary (recadrage sur le sujet, une photo en portrait devient une vignette 4:3). En stockage local, le site recadre en CSS (`aspect-ratio: 4/3`).

### US-09 — API des annonces : création, détail, modification

- `POST /annonces` (vendeur connecté) : validation `CreateAnnonceDto` (titre 5–80, catégorie active, état, prix ≥ 100 FCFA, description, ville, quartier, téléphone sénégalais, 1 à 6 photos), slug lisible tiré du titre (`hp-elitebook-840-g6-3f9a2c`), statut initial **En attente**.
- `GET /vendeur/annonces/:id` : détail complet pour le formulaire de modification (téléphone, catégorie, photos dans l'ordre avec vignettes). 403 si l'annonce est à un autre vendeur, 404 si elle n'existe pas.
- `PATCH /annonces/:id` (propriétaire uniquement) :
  - seuls les champs envoyés changent ; les champs facultatifs s'effacent avec `""` ou `null` ;
  - les photos envoyées remplacent les anciennes, dans une transaction (les photos déjà sur l'annonce sont gardées sans nouvel envoi) ;
  - l'annonce repasse **En attente** et le motif de rejet est effacé ; un nouveau titre donne un nouveau slug, avec le même suffixe ;
  - erreurs : 403 autre vendeur, 404 inconnue, 409 annonce vendue, 400 corps vide ou champ invalide. `statut` ne fait pas partie des champs modifiables.
- Documentation Swagger (`/docs`) : schémas des requêtes et réponses, et codes d'erreur de chaque route.

### US-10 — Catalogue public sans compte

- `GET /annonces` (public) : seules les annonces **actives** d'un vendeur **actif** (un compte suspendu masque ses annonces), plus récentes d'abord, 20 par page (48 maximum). Réponse légère pour la grille : id, slug, titre, prix, état, ville, vignette 4:3, date. Jamais le téléphone. Mise en cache 1 min (`Cache-Control`).
- Paramètres `categorie` (slug) et `q` (mot-clé, sans majuscules ni accents) : base pour les filtres (US-11) et la recherche tolérante aux fautes (US-12).
- Accueil `/` : barre verte avec « Déposer une annonce » toujours visible, recherche, catégories défilantes, grille (2 colonnes sur mobile, jusqu'à 5 sur ordinateur), « Charger plus d'annonces ». Les filtres sont dans l'adresse (`/?categorie=…&q=…`).
- Vitesse : les autres écrans se chargent à la demande, polices non bloquantes, première page d'annonces préchargée pendant le chargement du JavaScript (`index.html`), images `loading="lazy"` sauf les 4 premières. Mesuré en « Slow 4G » (profil Chrome) : annonces affichées en 1,7 s, plus grande image en 2,6 s.
- En développement, pour voir des annonces sans attendre la modération (US-20) : `UPDATE annonces SET statut = 'ACTIVE', publiee_le = now() WHERE id = '…';`

### US-11 — Filtres combinables

- `GET /annonces` accepte `categorie` (slug), `etat` (`neuf`, ou `occasion` = tous les états sauf Neuf), `prixMin` et `prixMax` (FCFA, bornes incluses), `ville` (liste des villes du Sénégal). Tous les filtres se combinent en ET, avec le mot-clé `q` ; `total` donne le nombre de résultats. Un prix maximum inférieur au minimum, un état ou une ville inconnus → 400 en français.
- Accueil : bouton « Filtres » (avec le nombre de filtres actifs) qui ouvre un panneau montant du bas de l'écran : catégorie, état Tous / Neuf / Occasion, prix min / max (clavier numérique), ville. Le bouton « Voir les 4 résultats » compte les annonces pendant qu'on choisit ; « Réinitialiser » vide le panneau. Le panneau se ferme avec Échap, la croix ou un appui à côté, et garde le focus clavier.
- Filtres actifs en chips au-dessus de la grille (« × » pour en retirer un) + « Tout effacer ». Ils sont dans l'adresse (`/?categorie=…&etat=occasion&prixMin=…&prixMax=…&ville=Dakar`) : un lien partagé par WhatsApp redonne les mêmes résultats ; une valeur inconnue dans un lien est ignorée.

### US-12 — Recherche par mot-clé tolérante aux fautes

- `GET /annonces?q=…` : chaque mot est cherché dans le titre et la description, sans majuscules ni accents ; pour les mots de 4 lettres et plus, une petite faute est tolérée dans le titre (`strict_word_similarity ≥ 0,40`, pg_trgm). Les annonces où les mots sont trouvés tels quels passent en premier. Se combine avec les filtres (US-11).
- Nouvel index `idx_annonces_trgm` (migration `AddAnnoncesTitreTrgm`) ; avec `idx_annonces_recherche`, PostgreSQL les combine (`BitmapOr`).
- Seuil réglé sur un jeu d'essai de 40 titres et 60 recherches, plus `EXPLAIN ANALYZE` sur 50 000 annonces : voir [`docs/recherche-seuil.md`](docs/recherche-seuil.md).
- Accueil : recherche lancée par « Entrée / Rechercher » du clavier mobile, mot-clé en chip « « iphone » × », écran « Aucune annonce ne correspond à votre recherche » + conseil + « Réinitialiser les filtres ».

### US-13 — Tri du catalogue

- `GET /annonces?sort=` : `recent` (par défaut, date de publication décroissante ; avec un mot-clé, les annonces où les mots sont trouvés tels quels d'abord), `prix_asc`, `prix_desc`. À prix égal, la plus récente d'abord, puis l'identifiant : l'ordre est complet, la pagination ne saute ni ne répète aucune annonce. Tri inconnu → 400.
- Accueil : liste « Trier : Plus récent / Prix croissant / Prix décroissant » à côté du bouton Filtres (barre sous les catégories). Le tri est dans l'adresse (`&sort=prix_asc`, absent pour « Plus récent »), se combine avec filtres et recherche, et reste en place après « Tout effacer ».

### US-14 — Fiche produit publique

- `GET /annonces/:id` (sans compte) : annonce **en ligne ou vendue** d'un vendeur actif. Sinon 404 (« Annonce introuvable »), sauf pour son vendeur ou un admin connectés, qui la voient en aperçu (`apercu: true`, jamais mise en cache). Vendeur limité : prénom, ville, date d'inscription, nombre d'annonces en ligne. **Ni nom de famille, ni téléphone, ni WhatsApp** (le contact passera par US-15). Photos en 1080 px (Cloudinary), principale d'abord.
- Garde `OptionalAuthGuard` / `@OptionalAuth()` : route publique qui reconnaît l'utilisateur s'il est connecté ; un jeton invalide n'empêche pas de voir une annonce publique.
- Adresse de la fiche : `/annonce/<slug>-<id>` (ex. `/annonce/hp-elitebook-840-g6-3f9a2c-3f9a2c10-…`). Après un changement de titre, l'ancienne adresse redirige vers la nouvelle.
- Page : galerie qui défile au doigt (scroll-snap) avec compteur « 1/4 », flèches sur ordinateur, plein écran, boutons retour et partager. Puis prix en grand + « Négociable », état, catégorie, ville · quartier, date ; description ; caractéristiques renseignées ; vendeur (initiale, prénom, ville, ancienneté) ; barre de contact fixe (boutons branchés par US-15).
- Annonce vendue : bandeau « VENDU » sur la photo, prix barré, contact remplacé par « Ce produit n'est plus disponible » ; même adresse.
- Titre de l'onglet : « titre – prix | SecondTech Sn ».

### US-15 — Contact du vendeur (WhatsApp ou appel)

- `POST /annonces/:id/contact` `{ "canal": "whatsapp" | "appel" }`, sans compte : renvoie seulement le lien à ouvrir. WhatsApp : `https://wa.me/221…?text=…` vers le numéro WhatsApp du vendeur (sinon son téléphone), message « Bonjour, je suis intéressé(e) par votre annonce « … » vue sur SecondTech Sn : <lien> » ; appel : `tel:+221…`. Annonce vendue → 409, non publiée → 404.
- **20 demandes par minute et par IP** (`CONTACT_RATE_LIMIT_PER_MINUTE`), au-delà 429 « Trop de demandes. Réessayez dans une minute. » (garde `LimiteGuard`). Lien de l'annonce construit avec `WEB_PUBLIC_URL`.
- Fiche : « Contacter sur WhatsApp » (vert) + « Appeler », visibles sans connexion ; le numéro n'est jamais dans la page avant le clic.
- Corrigé : la limite des envois de photos (`@Throttle` de `POST /uploads/*`, US-06/US-07) n'était appliquée par aucun garde ; `LimiteGuard` l'active désormais.

### US-16 — Partage de la fiche (lien copié, aperçu WhatsApp)

- Bouton partager de la fiche : feuille de partage du téléphone (`navigator.share`) ; sinon le lien est copié et « Lien copié » s'affiche.
- Lien partagé : `API_PUBLIC_URL/partage/annonce/:id`. Cette page HTML, servie par l'API, porte les balises Open Graph lues par WhatsApp, Facebook, X… (titre « titre – prix », état · ville · négociable + début de description, image) puis renvoie aussitôt la personne vers la fiche (`/annonce/<slug>-<id>`). Annonce vendue : titre préfixé « VENDU – ». Introuvable : page 404 `noindex` qui renvoie vers l'accueil. Cache 5 min.
- Image de l'aperçu : photo principale recadrée en **1200×630 JPEG** par Cloudinary (`c_fill,g_auto,w_1200,h_630/f_jpg,q_auto`). En stockage local (développement), la photo est donnée telle quelle, sans dimensions annoncées.
- Page d'accueil : balises OG du site + image `apps/web/public/og-secondtech.jpg` (1200×630), adresse via `VITE_SITE_URL`.
- Vérifier un vrai aperçu : l'API doit être en ligne en https, puis coller le lien dans https://developers.facebook.com/tools/debug/ (même robot que WhatsApp) ou l'envoyer dans une discussion WhatsApp. Ni l'un ni l'autre ne peut lire `localhost`.
- Limites : le lien partagé est sur le domaine de l'API (un joli domaine demandera une réécriture côté hébergement, S5) ; sans rendu serveur, les moteurs de recherche ne voient de la fiche que ce lien de partage (SEO complet = SSR, plus tard).

### US-17 — Espace vendeur : mes annonces et leurs statuts

- `GET /vendeur/annonces` (connecté) : toutes les annonces du vendeur, les plus récentes d'abord, avec statut, nombre de vues, motif de rejet, vignette. Jamais celles d'un autre vendeur.
- Page `/vendeur` : « Bonjour <prénom> », « + Nouvelle annonce », « Déconnexion » ; bandeau « Toute modification d'une annonce la renvoie en modération » ; onglets avec compteurs Toutes · En attente · Actives · Vendues · Archivées · Rejetées (onglet dans l'adresse : `?onglet=rejetees`).
- Une ligne par annonce : vignette, titre, prix, vues, badge (en attente orange, active vert, vendue gris, archivée contour, rejetée rouge) et motif en rouge pour une annonce rejetée.
- « Voir la fiche » : fiche publique ; non publiée, le vendeur la voit en aperçu avec le bandeau « Aperçu — statut : … ».
- « Modifier » (`/modifier/:id`, sauf annonce vendue) : le formulaire de dépôt pré-rempli, sans brouillon local ; seules les nouvelles photos sont envoyées ; `PATCH /annonces/:id` renvoie l'annonce en attente et efface le motif.
- Marquer vendu, archiver, réactiver, supprimer : US-18.

### US-18 — Marquer vendu, archiver, réactiver, supprimer

- `POST /annonces/:id/statut` `{ "action": "vendue" | "archiver" | "reactiver" }`, propriétaire uniquement. Diagramme d'états dans `annonces/annonce-status.ts` (testé pour chaque statut × action) :
  - vendue : Active → Vendue (date de vente notée) ; retirée du catalogue, la fiche garde son adresse avec « VENDU » ;
  - archiver : Active ou Vendue → Archivée ; visible seulement par le vendeur ;
  - réactiver : Archivée → En attente (repasse en modération, motif effacé) ;
  - toute autre transition → 400 `ANNONCE_TRANSITION_INVALIDE` avec un message clair (ex. « Seule une annonce en ligne peut être marquée comme vendue. »).
- `DELETE /annonces/:id` → 204 : suppression définitive par son vendeur ou un admin (journalisée `ANNONCE_SUPPRIMEE` dans `admin_logs`). Les photos partent avec l'annonce ; les fichiers sont ensuite effacés du stockage (local : disque ; Cloudinary : API d'administration, `invalidate=true`). Un échec du stockage n'annule pas la suppression : il est journalisé.
- Espace vendeur : boutons selon le statut (Active → Marquer vendu, Archiver ; Vendue → Archiver ; Archivée → Réactiver), « Supprimer » avec confirmation (« Confirmer la suppression » / « Annuler »), message après chaque action.

### US-19 — Compteur de vues par annonce

- `POST /annonces/:id/vue` `{ "visiteur": "<uuid>" }`, envoyé par la fiche une fois affichée (le `GET` de la fiche est mis en cache 60 s : il ne peut pas compter). Répond toujours 204.
- Comptée seulement pour une annonce **en ligne** d'un vendeur actif ; **jamais** pour son vendeur ni pour un admin ; **une fois par visiteur et par annonce sur 24 h**.
- Visiteur = identifiant anonyme tiré au hasard et gardé dans le navigateur (`localStorage` `secondtech.visiteur`, sans lien avec un compte) ; à défaut, IP + navigateur. L'API n'en garde qu'une empreinte HMAC-SHA256 (table `annonce_vues`, purgée au-delà de 24 h), jamais l'identifiant ni l'IP en clair. Deux téléphones sur le même Wi-Fi comptent chacun.
- Comptage et anti-doublon en une seule requête SQL (deux ouvertures simultanées ne comptent qu'une fois). Limite : 60 envois par minute et par IP (`VUE_RATE_LIMIT_PER_MINUTE`).
- Affichage : « 128 vues » avec une icône œil dans l'espace vendeur (US-17) ; `GET /admin/stats` → `annonces.vuesTotal` (le reste des statistiques : US-24).
- Limite connue : vider les données du navigateur ou changer de navigateur compte une nouvelle vue ; c'est un indicateur d'intérêt, pas une mesure d'audience exacte.

### US-20 — Modération des annonces (back-office)

- `GET /admin/annonces?statut=EN_ATTENTE` (défaut) : file de modération, **les plus anciennes d'abord** (« en attente depuis » = création, ou dernière modification / réactivation), avec photos (vignette + grande taille), description, catégorie et vendeur (sans son numéro). Autres statuts consultables (récentes d'abord). Pagination `page`, `limit` (≤ 100).
- `POST /admin/annonces/:id/valider` → `ACTIVE`, publiée maintenant. `POST /admin/annonces/:id/rejeter` `{ "motif": "…" }` → `REJETEE` ; motif obligatoire (3 à 500 caractères), visible par le vendeur.
- Chaque décision est écrite dans `admin_logs` **dans la même transaction** (US-23), puis transmise à `ModerationNotifier` (point d'entrée des notifications au vendeur : pour l'instant tracé dans les logs, l'envoi SMS est US-21 ; un échec n'annule jamais la décision).
- Deux admins sur la même annonce : verrou sur la ligne ; le second reçoit 409 `ANNONCE_DEJA_MODEREE` avec le statut actuel.
- Routes réservées au rôle ADMIN (403 pour un vendeur, 401 sans compte). `GET /admin/stats` : vendeurs + annonces par statut + vues totales.
- Page `/admin` : menu Modération (compteur) · Annonces · Vendeurs · Catégories · Journal ; 4 compteurs (en attente, actives, vendeurs inscrits, vues totales) ; tableau de la file (cartes sur mobile) avec **Valider en 1 clic** et Rejeter ; clic sur une ligne → aperçu complet (toutes les photos, description, vendeur) ; Rejeter → fenêtre avec les motifs (Photos floues ou absentes, Prix incohérent, Produit interdit ou contrefait, Description insuffisante, Doublon, Autre) + précision libre (obligatoire pour « Autre »). Après une décision, l'aperçu passe à l'annonce suivante.
- « Annonces » : consultation par statut. « Vendeurs », « Catégories » : US-22 ; « Journal » : US-23.
- Un vendeur qui ouvre `/admin` est renvoyé vers `/vendeur` avec un message.

### US-21 — Notification du vendeur après validation / rejet

- La modération émet l'événement `annonce.moderee` **après** l'enregistrement de la décision (bus `DomainEvents`, `common/events/domain-events.ts`) ; `NotificationsListener` l'écoute et envoie, sans bloquer la réponse à l'admin :
  - **SMS** au numéro du compte (vérifié par code) : « SecondTech Sn : votre annonce "HP EliteBook 840 G6 - i5, 16 Go, SSD 512" est en ligne. https://secondtech.sn/annonce/<id> » ou « … a été refusée. Motif : Photos floues ou absentes. Modifiez-la depuis votre espace vendeur. » ;
  - **email** (Brevo) si le vendeur en a donné un : même contenu avec « Bonjour Moussa, », titre et motif complets, bouton vers la fiche ou l'espace vendeur.
- **1 SMS facturé** : 160 caractères dans l'alphabet GSM. Les « », ’, …, ê, ç… feraient passer le SMS en Unicode (70 caractères, 3 SMS) : titres et motifs sont convertis (`messages.ts`), le titre est limité à 40 caractères puis raccourci, le motif en dernier. Lien court `/annonce/<id>` : le site retrouve l'adresse complète.
- Envoi en échec (fournisseur coupé, mauvaise clé) : la modération réussit quand même ; l'erreur est journalisée (numéro masqué) et l'envoi réessayé après 30 s, 2 min et 10 min. Ces nouveaux essais vivent en mémoire : un redémarrage de l'API pendant ce délai les abandonne.
- Emails : `MAIL_PROVIDER=console` (dev) ou `brevo` + `BREVO_API_KEY` (obligatoire en production), `MAIL_FROM`.
- Captures des 2 SMS avec un vrai numéro (fournisseur T-04 configuré) : `npm run sms:test -w apps/api -- --moderation 77 123 45 67`.

### US-22 — Gestion des catégories et des comptes vendeurs (admin)

- Catégories : `GET /admin/categories` (toutes, masquées comprises, avec le nombre d'annonces), `POST /admin/categories` `{ nom }` (slug généré, placée en dernier, visible ; doublon à la casse et aux accents près → 409), `PATCH /admin/categories/:id` `{ nom?, ordre?, actif? }`. Pas de suppression : une catégorie masquée disparaît du catalogue et du formulaire de dépôt, ses annonces restent en ligne. Renommer ne change pas le slug (liens déjà partagés). `GET /categories` est mis en cache 1 min (au lieu de 5).
- Vendeurs : `GET /admin/users?q=&statut=` (vendeurs seulement, numéro masqué +221 77 ••• •• 67, nombre d'annonces ; recherche par nom, ville ou numéro complet), `PATCH /admin/users/:id/statut` `{ statut: SUSPENDU | ACTIF }`, `DELETE /admin/users/:id` (compte, annonces, photos en base et dans le stockage, codes SMS).
- Suspendu : connexion refusée (403 « Compte suspendu »), session déjà ouverte refusée dès la requête suivante, annonces absentes du catalogue, de la fiche, du contact et du partage (les annonces ne sont pas modifiées : la réactivation les remet en ligne telles quelles). Un compte non vérifié ne se suspend pas (409) ; un compte administrateur ne se suspend ni ne se supprime (403).
- Toutes ces actions sont journalisées dans `admin_logs` (identité du vendeur gardée avec le numéro masqué, même après suppression).
- Écrans `/admin/categories` (ordre ↑↓, renommer, visible / masquée, « Nouvelle catégorie » + « Ajouter ») et `/admin/vendeurs` (recherche, filtre par statut, Suspendre / Réactiver, Supprimer avec confirmation).

## Conventions

Voir [CONTRIBUTING.md](CONTRIBUTING.md).
