# API NestJS — image de production, aussi utilisée par docker compose en local.
# Construire depuis la racine du dépôt : docker build -f apps/api/Dockerfile .
# Debian slim (glibc) plutôt qu'Alpine : bcrypt s'installe sans compilation, y compris sur Mac M1/M2.

# ---------- 1. Build
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --workspace apps/api --no-audit --no-fund
COPY apps/api apps/api
RUN npm run build --workspace apps/api

# ---------- 2. Dépendances de production uniquement
FROM node:22-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --workspace apps/api --omit=dev --no-audit --no-fund && mkdir -p apps/api/node_modules

# ---------- 3. Image finale
FROM node:22-bookworm-slim
ENV NODE_ENV=production
WORKDIR /app
COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY --from=deps --chown=node:node /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=build --chown=node:node /app/apps/api/dist ./apps/api/dist
COPY --chown=node:node apps/api/package.json ./apps/api/
COPY --chown=node:node apps/api/docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
WORKDIR /app/apps/api
# Photos en stockage local (développement, PHOTO_STORAGE=local) : dossier accessible à l'utilisateur node
RUN mkdir -p uploads && chown node:node uploads
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["node", "dist/main.js"]
