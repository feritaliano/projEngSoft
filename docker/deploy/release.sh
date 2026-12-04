#!/usr/bin/env bash
# Publica a versão desta pasta: compila as imagens no PC, envia para a VM e atualiza os serviços.
# Uso: docker/deploy/release.sh <endereço>
set -euo pipefail
host=${1:?informe o endereço da VM}
cd "$(dirname "$0")/../.."

docker build -f backend/Dockerfile --target migrate -t carteira-b3-migrate:site .
docker build -f backend/Dockerfile --target runtime -t carteira-b3-backend:site .
docker build -f frontend/Dockerfile -t carteira-b3-web:site .

tar cz docker-compose.yml docker-compose.deploy.yml docker/postgres docker/deploy/first-load.sh database/sql/inserts.sql |
  ssh "$host" 'tar xz -C ~/carteira'
docker save carteira-b3-migrate:site carteira-b3-backend:site carteira-b3-web:site | gzip | ssh "$host" 'docker load'

# Antes da carga inicial (first-load.sh) o site não sobe: as senhas do seed são públicas.
ssh "$host" 'cd ~/carteira && if [ -f demo-password.txt ]; then docker compose up -d --no-build && docker image prune -f; else echo "Imagens enviadas. O site só sobe depois do first-load.sh."; fi'
