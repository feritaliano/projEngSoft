#!/usr/bin/env bash
# Cria na VM o usuário do banco da API e do worker, sem superusuário (D72). Pode rodar de novo.
set -euo pipefail
cd "$(dirname "$0")/../.."
grep -q '^APP_DB_PASSWORD=' .env || echo "APP_DB_PASSWORD=$(openssl rand -hex 24)" >> .env
password=$(sed -n 's/^APP_DB_PASSWORD=//p' .env)

docker compose up -d --wait postgres
# Os padrões (DEFAULT PRIVILEGES) valem para o que as próximas migrations criarem.
docker compose exec -T postgres psql -q -v ON_ERROR_STOP=1 -U carteira -d carteira_dev <<SQL
SELECT 'CREATE ROLE carteira_app' WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'carteira_app') \gexec
ALTER ROLE carteira_app LOGIN PASSWORD '$password';
ALTER DEFAULT PRIVILEGES GRANT USAGE ON SCHEMAS TO carteira_app;
ALTER DEFAULT PRIVILEGES GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO carteira_app;
ALTER DEFAULT PRIVILEGES GRANT USAGE ON SEQUENCES TO carteira_app;
-- Na carga inicial as migrations ainda não rodaram.
CREATE SCHEMA IF NOT EXISTS ops;
GRANT USAGE ON SCHEMA public, ops TO carteira_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public, ops TO carteira_app;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public, ops TO carteira_app;
SQL
