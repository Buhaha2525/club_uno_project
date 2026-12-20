#!/bin/sh
# Démarrage du conteneur API :
#   RUN_MIGRATIONS=true → applique les migrations en attente avant de démarrer
#   RUN_SEED=true       → crée / met à jour les catégories et l'admin initial (idempotent)
set -e
if [ "$RUN_MIGRATIONS" = "true" ]; then
  node dist/database/migrate.js
fi
if [ "$RUN_SEED" = "true" ]; then
  node dist/database/seeds/run-seed.js
fi
exec "$@"
