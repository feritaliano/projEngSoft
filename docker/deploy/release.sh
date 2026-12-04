#!/usr/bin/env bash
# Publica a versão desta pasta: compila as imagens no PC, envia para a VM e atualiza os serviços.
# Uso: docker/deploy/release.sh <endereço>
set -euo pipefail
host=${1:?informe o endereço da VM}
cd "$(dirname "$0")/../.."

docker build -f backend/Dockerfile --target migrate -t carteira-b3-migrate:site .
docker build -f backend/Dockerfile --target runtime -t carteira-b3-backend:site .
docker build -f frontend/Dockerfile -t carteira-b3-web:site .

tar cz docker-compose.yml docker-compose.deploy.yml docker/postgres docker/deploy/{first-load,app-role,backup}.sh database/sql/inserts.sql |
  ssh "$host" 'tar xz -C ~/carteira'
docker save carteira-b3-migrate:site carteira-b3-backend:site carteira-b3-web:site | gzip | ssh "$host" 'docker load'

# Backup todo dia às 6h de Brasília (a VM usa UTC); o resultado vai para o log do sistema.
ssh "$host" 'echo "0 9 * * * $USER $HOME/carteira/docker/deploy/backup.sh 2>&1 | logger -t carteira-backup" | sudo tee /etc/cron.d/carteira-backup >/dev/null'

# Migrations antes de trocar os serviços: se uma falhar, a versão antiga continua no ar.
# Antes da carga inicial (first-load.sh) o site não sobe: as senhas do seed são públicas.
ssh "$host" 'cd ~/carteira && if [ -f demo-password.txt ]; then docker/deploy/app-role.sh && docker compose run --rm -T migrate </dev/null && docker compose up -d --no-build && docker image prune -f; else echo "Imagens enviadas. O site só sobe depois do first-load.sh."; fi'
