# Contribuer

- **Une carte Trello = une branche = une Pull Request.** Mettre le lien de la carte dans la PR.
- Branches : `feature/US-02-otp-sms`, `fix/inscription-email`…
- Commits (Conventional Commits) : `feat(auth): …`, `fix(web): …`, `test(api): …`, `docs: …`
- Pas de push direct sur `main` : PR relue par une personne + CI verte.
- Une migration déjà fusionnée ne se modifie jamais : on en crée une nouvelle.
- Avant de pousser : `npm run lint && npm test && npm run test:e2e`.
- Textes visibles par l'utilisateur : en français.
