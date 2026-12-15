# SecondTech Sn (club_uno_project)

Application qui met en relation acheteurs et vendeurs de matériel informatique et électronique neuf ou d'occasion au Sénégal.

| Partie | Techno | Dossier |
|---|---|---|
| API | NestJS 11 + TypeORM + PostgreSQL 16 | `apps/api` |
| Site | React 19 + Vite + React Router (mobile d'abord) | `apps/web` |

## Démarrer en local

Prérequis : Node.js 20+ et Docker.

```bash
cp .env.example .env
docker compose up -d db          # PostgreSQL (bases secondtech + secondtech_test)
npm install
export $(grep -v '^#' .env | xargs)   # charge les variables (ou utilisez direnv)
npm run db:migrate               # crée les tables
npm run dev:api                  # http://localhost:3000
npm run dev:web                  # http://localhost:5173  → /inscription
```

## Tests

```bash
npm test            # tests unitaires API (Jest) + site (Vitest)
npm run test:e2e    # tests de bout en bout de l'API sur la base secondtech_test
npm run lint        # vérification TypeScript
```

La CI GitHub Actions (`.github/workflows/ci.yml`) lance tout cela à chaque Pull Request.

## Fonctionnalités livrées

### US-01 — Création de compte vendeur
- `POST /auth/register` : prénom, nom, téléphone, email (facultatif), mot de passe, ville.
- Numéros sénégalais acceptés : 70, 75, 76, 77, 78 et 33, avec ou sans +221 / 00221 ; stockés sur 9 chiffres (`771234567`).
- Un numéro = un compte : 409 si le numéro est déjà vérifié ; un compte jamais vérifié est mis à jour.
- Mot de passe haché avec bcrypt (12 tours), 8 caractères minimum, jamais renvoyé.
- Compte créé au statut `EN_ATTENTE_OTP` ; l'envoi du code passe par `OtpSender` (implémentation réelle : US-02).
- Erreurs renvoyées champ par champ, en français : `{ "message": "...", "errors": { "telephone": "..." } }`.
- Page `/inscription` mobile avec validation immédiate sous chaque champ.

## Conventions

Voir [CONTRIBUTING.md](CONTRIBUTING.md).
