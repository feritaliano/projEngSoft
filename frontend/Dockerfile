# Carteira B3 — site (Angular) servido pelo Caddy, que também emite o HTTPS e encaminha /api (D70).
# Contexto de build: a raiz do repositório (o cliente da API é gerado de backend/openapi/openapi.json).
#   docker build -f frontend/Dockerfile -t carteira-b3-web:site .
FROM node:24-slim AS build
WORKDIR /repo/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY backend/openapi/openapi.json /repo/backend/openapi/openapi.json
COPY frontend ./
RUN npm run build -- --configuration production,deploy

FROM caddy:2-alpine
COPY docker/caddy/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /repo/frontend/dist/frontend/browser /srv
