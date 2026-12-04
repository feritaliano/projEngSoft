#!/usr/bin/env bash
# Backup do banco do site, na VM (cron diário, instalado pelo release.sh): um arquivo por dia da semana, os últimos 7 (D72).
set -euo pipefail
cd "$(dirname "$0")/../.."
umask 077
mkdir -p backups
file=backups/carteira-$(date +%u).dump
# Só troca o arquivo antigo se o novo terminou.
docker compose exec -T postgres pg_dump -U carteira -Fc carteira_dev > "$file.partial"
mv "$file.partial" "$file"
