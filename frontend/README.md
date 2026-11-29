# Frontend — Carteira B3

Angular 22 + Tailwind CSS 4 (D58). Comandos dentro de `frontend/`, com Node 24:

| Comando | O que faz |
|---|---|
| `npm ci` | Instala as dependências |
| `npm run api:generate` | Gera o cliente da API em `src/app/api/` a partir de `../backend/openapi/openapi.json` (fora do Git; roda sozinho antes de `start`, `build` e `test`) |
| `npm start` | Sobe em `http://localhost:4200`, chamando a API em `http://localhost:3000` (`src/environments/environment.ts`; o `CORS_ORIGIN` do `.env` da raiz deve ser `http://localhost:4200`) |
| `npm test` | Specs com Vitest (sem banco nem API: o HTTP é simulado com `HttpTestingController`) |
| `npm run test:cov` | Specs com cobertura (mínimo de 80% de linhas e de ramos) |
| `npm run lint` | angular-eslint, a checagem de tokens (nenhum valor arbitrário do Tailwind) e a sonda da regra de dinheiro (`scripts/check-money-lint.mjs`: cada forma proibida de conta sobre dinheiro tem de dar erro, e nenhum comentário pode desligar a regra em `src/app`, exceto em `*.chart.ts`) |
| `npm run build` | Build de produção em `dist/` |
| `npm run e2e` | E2E com `@playwright/test` (`e2e/`), menos o do limite de login, contra a API ligada ao banco `carteira_test` (nunca o `carteira_dev`, D40); na primeira vez, `npx playwright install chromium`. Passo a passo em "E2E na máquina" |
| `npm run e2e:rate-limit` | Só o E2E do aviso do 429 (`e2e/rate-limit.spec.ts`), com a API em `carteira_test` no limite padrão (`AUTH_RATE_LIMIT_MAX=5`) |

Tokens do design system: `src/styles.css` (`@theme`), espelho de `claude/design-tokens.md` e das variáveis do Figma.

## E2E na máquina

O E2E grava usuários, carteiras e operações. Na máquina ele roda só contra o banco `carteira_test` (`DATABASE_URL_TEST` do `.env`), nunca contra o `carteira_dev` (D40). A `api` do Docker (passo 3 do README da raiz) lê o `DATABASE_URL` do `.env`, que aponta para o `carteira_dev`; por isso a API do E2E sobe fora do Docker. Comandos em Git Bash, a partir da raiz do repositório, com o `.env` criado e `npm ci` feito na raiz, em `backend/` e em `frontend/`:

1. Com o PostgreSQL do compose de pé (`docker compose up -d`), migrations e seed no `carteira_test`:
   ```bash
   TEST_DB=$(grep '^DATABASE_URL_TEST=' .env | cut -d= -f2-)
   DATABASE_URL=$TEST_DB npm run db:migrate
   DATABASE_URL=$TEST_DB npm run db:seed
   npm run db:generate   # Prisma Client do backend
   ```
2. Pare a `api` do compose, que ocupa a porta 3000 (`docker compose stop api`), e suba a API fora do Docker apontando para o `carteira_test`, com o limite de login alto, porque cada teste faz login (refresh rotativo, D39). Num terminal à parte:
   ```bash
   cd backend
   DATABASE_URL=$(grep '^DATABASE_URL_TEST=' ../.env | cut -d= -f2-) AUTH_RATE_LIMIT_MAX=10000 npm run start:dev
   ```
   As variáveis da linha de comando valem mais que as do `.env`.
3. Em `frontend/`: `npm run e2e`. O Playwright sobe o frontend (`npm start`) se ele não estiver no ar.
4. Para o aviso do 429: pare a API (Ctrl+C), suba de novo com `AUTH_RATE_LIMIT_MAX=5` no lugar de `10000` e rode `npm run e2e:rate-limit` em `frontend/`.
5. Ao terminar, pare a API e volte com a do compose: `docker compose --profile app up -d api`.
