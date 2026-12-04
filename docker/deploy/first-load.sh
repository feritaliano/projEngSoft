#!/usr/bin/env bash
# Carga inicial, na VM e uma vez só: migrations, seed, senhas do seed, catálogo e cotações da B3; depois sobe o site.
# Espera em ~/carteira/data/raw: InstrumentsConsolidatedFile_*.csv e COTAHIST_D*.TXT do mesmo pregão, e COTAHIST_A*.ZIP.
set -euo pipefail
cd "$(dirname "$0")/../.."
if [ -f demo-password.txt ]; then
  echo "A carga inicial já foi feita. Para subir o site: docker compose up -d" >&2
  exit 1
fi

psql() { docker compose exec -T postgres psql -q -v ON_ERROR_STOP=1 -U carteira -d carteira_dev "$@"; }
# Os mesmos parâmetros do argon2-password-hasher.ts.
hash() {
  docker compose run --rm -T --no-deps api node -e \
    "require('argon2').hash(process.argv[1], { memoryCost: 19456, timeCost: 2, parallelism: 1 }).then((h) => process.stdout.write(h))" "$1" </dev/null
}
ingest() { docker compose run --rm -T --no-deps worker node "dist/main.ingest-$1.js" "${@:2}" </dev/null; }

docker compose up -d --wait postgres
docker compose run --rm -T migrate </dev/null

# As senhas do seed estão no repositório público: a conta de demonstração ganha outra e as demais ficam sem acesso,
# na mesma transação do seed. A última linha falha, e desfaz tudo, se sobrar conta com a senha do seed.
demo_password="carteira-$(openssl rand -hex 5)"
demo_hash=$(hash "$demo_password")
locked_hash=$(hash "$(openssl rand -hex 32)")
# O COMMIT do inserts.sql sai, para a transação dele só terminar depois da troca.
sed '/^COMMIT;$/d' database/sql/inserts.sql - <<'SQL' | psql -v demo="$demo_hash" -v locked="$locked_hash"
UPDATE users
SET password_hash = CASE WHEN email = 'demo@carteirab3.dev' THEN :'demo' ELSE :'locked' END
WHERE id::text LIKE '00000000-0000-0000-0000-0000000010__';
SELECT 1 / (count(*) = 0)::int AS seed_passwords_replaced FROM users WHERE password_hash NOT IN (:'demo', :'locked');
END;
SQL

# O catálogo vem antes das cotações: um pregão já carregado não é lido de novo para os ativos novos.
ingest catalog --file "/app/$(ls data/raw/InstrumentsConsolidatedFile_*.csv)" --cotahist "/app/$(ls data/raw/COTAHIST_D*.TXT)"
for file in data/raw/COTAHIST_A*.ZIP; do
  ingest quotes --file "/app/$file"
done

(umask 077 && echo "$demo_password" > demo-password.txt)
docker compose up -d --no-build
echo "Site no ar. Senha da conta de demonstração: ~/carteira/demo-password.txt"
