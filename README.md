# Carteira B3

Plataforma gratuita e sem fins lucrativos de análise e gestão de investimentos da B3 para pessoa física: consulta de dados de ações, FIIs, ETFs e BDRs a partir de fontes primárias (B3, CVM, Banco Central), rankings e valuation, e gestão da carteira (operações, posição, preço médio, proventos e IR), com a explicação de cada número.

Projeto acadêmico (UNIFESP/ICT) que atende as disciplinas de Engenharia de Software e Banco de Dados. ODS 10 (meta 10.2) e ODS 4 (meta 4.4).

## Documentação
- Contexto e decisões: `claude/contexto-projeto.md`
- Arquitetura: `claude/arquitetura.md`
- Modelo ER e mapeamento: `database/docs/`
- Plano de ação: `claude/plano-de-acao.md`
- Estrutura do repositório: `claude/estrutura-repositorio.md`

## Como rodar

### 1. Pré-requisitos
- Docker Desktop (ou Docker Engine com o plugin Compose).
- Node 24 ou mais recente.
- Portas livres: 5432 (PostgreSQL), 3000 (API) e 4200 (frontend).

### 2. Configuração
Na raiz do repositório:

```bash
cp .env.example .env    # troque "troque-esta-senha" pela mesma senha em todas as linhas em que aparece
npm install             # Prisma e scripts do banco
```

Para rodar na máquina, os outros valores do `.env.example` já servem.

### 3. Banco, migrations e API
```bash
docker compose --profile app up -d --build
docker compose --profile app ps -a    # migrate "Exited (0)", api "healthy", worker "Up", postgres "healthy"
```

Esse comando sobe o PostgreSQL 16 com os bancos `carteira_dev` e `carteira_test`, aplica as migrations (serviço `migrate`) e sobe a API e o worker. Teste a API em `http://localhost:3000/api/v1/health`.

- **API fora do Docker** (modo watch): rode `docker compose up -d` (só o PostgreSQL) e `npm run db:migrate`. Os demais passos estão em `backend/README.md`.
- **Depois de atualizar o código** (`git pull`): rode o mesmo `docker compose --profile app up -d --build`. Sem o `--build`, a API e o worker continuam na imagem antiga.
- **No Linux:** o worker grava os arquivos baixados em `data/raw` como o usuário de uid 1000. Se o seu uid (`id -u`) for outro, libere a escrita antes de subir: `chmod -R a+rwX data/raw`.
- **Para parar:** `docker compose --profile app down`. Os dados ficam no volume. Para apagar os dados, use `docker compose down -v`.

### 4. Dados de exemplo (seed)
```bash
npm run db:seed
```

O seed carrega o catálogo de referência do S1 (setores, emissores, corretoras e 72 ativos reais das 6 classes) e usuários fictícios com carteiras e operações, além do histórico de mercado de 02/01/2025 a 12/11/2026 (cotações diárias do COTAHIST dos ativos da B3 das carteiras e da VIVT3; CDI, IPCA e Ibovespa). Pode rodar mais de uma vez sem duplicar nada. Ele roda o `psql` de dentro do contêiner `carteira-b3-db`, por isso o PostgreSQL do passo 3 precisa estar de pé.

**Traga as cotações até o último pregão** (precisa de internet). O histórico do seed termina em 12/11/2026, e o worker subiu antes dele, com o banco vazio. Reinicie o worker depois do seed, e ele carrega em segundos os pregões que faltam:

```bash
docker compose restart worker
```

A data aparece na tela ao lado de "Patrimônio somado" (ex.: "fechamento de 03/12/2026 · B3"). Se for carregar o catálogo completo, abaixo, faça isso antes de reiniciar o worker: um pregão já carregado não é lido de novo, e os ativos novos ficariam sem cotação nele.

**Catálogo completo da B3 (opcional, K5).** Os 72 ativos do seed bastam para usar o sistema. Para buscar e lançar as ações, units, FIIs, ETFs e BDRs da B3 (FII sem negócio no dia do COTAHIST fica fora), carregue o Cadastro de Instrumentos e o COTAHIST do mesmo pregão, antes ou depois do seed (os dois rodam em qualquer ordem sem duplicar):
1. Baixe os dois arquivos para `data/raw/` (fora do Git) pelos endereços de `database/docs/fontes-poc.md`: `InstrumentsConsolidatedFile_AAAAMMDD.csv` em `data/raw/b3-instrumentos/` e o `COTAHIST_DDDMMAAAA.TXT` (de dentro do ZIP) do mesmo dia em `data/raw/b3-cotahist/`. Extraia o `.TXT` direto nessa pasta: o "Extrair tudo" do Windows cria uma subpasta com o nome do ZIP, e o caminho do comando do passo 2 deixa de apontar para o arquivo. Use um dia anterior a hoje: a carga só aceita o cadastro com "Status do Arquivo: Final".
2. Na raiz do repositório, com o PostgreSQL de pé (a carga usa o `DATABASE_URL` do `.env`):

   ```bash
   npm run db:generate      # Prisma Client do backend
   npm --prefix backend ci
   npm --prefix backend run ingest:catalog -- --file data/raw/b3-instrumentos/InstrumentsConsolidatedFile_AAAAMMDD.csv --cotahist data/raw/b3-cotahist/COTAHIST_DDDMMAAAA.TXT
   ```

   Troque as datas pelas dos arquivos baixados. Rodar de novo com os mesmos arquivos não muda nada. Detalhes e regras da carga em `backend/README.md`, seção "Catálogo completo da B3".

**Cotações e índices (K6).** O worker do passo 3 atualiza sozinho, de segunda a sexta às 21:30 (horário de São Paulo; variável `INGESTION_DAILY_TIME`), as cotações do último pregão (COTAHIST da B3), o Ibovespa, o CDI e o IPCA. Se o arquivo do dia ainda não saiu, tenta de novo a cada 30 minutos até a meia-noite; num feriado, as tentativas terminam sem arquivo (NO_FILE) e nada muda. Se a máquina ficou desligada, ele recupera sozinho os pregões perdidos ao subir. Para carregar o histórico, ou se o worker não estiver de pé, rode na raiz, com o PostgreSQL de pé e o seed carregado. O COTAHIST anual vem de `https://bvmf.bmfbovespa.com.br/InstDados/SerHist/COTAHIST_A<ano>.ZIP`: grave o ZIP em `data/raw/b3-cotahist/` sem descompactar.

```bash
npm run db:generate      # Prisma Client do backend (uma vez)
npm --prefix backend ci  # dependências do backend (uma vez)
npm --prefix backend run ingest:quotes -- --file data/raw/b3-cotahist/COTAHIST_A2026.ZIP    # ano inteiro (arquivo anual baixado da B3)
npm --prefix backend run ingest:quotes -- --from 2026-11-13 --to 2026-11-27                # baixa e carrega os arquivos diários do período
npm --prefix backend run ingest:indexes -- --from 2026-01-01 --to 2026-11-27               # CDI, IPCA e Ibovespa do período
```

Os arquivos baixados ficam em `data/raw/` (fora do Git). Rodar de novo não muda nada. O `--from`/`--to` pula os dias já carregados; para dar cotação a ativos que o catálogo trouxe depois, use o `--file`. Detalhes em `backend/README.md`, seção "Cotações e índices".

### 5. Frontend
```bash
cd frontend
npm ci
npm start               # http://localhost:4200
```

O frontend chama a API em `http://localhost:3000`. Detalhes em `frontend/README.md`.

### 6. Entrar
O seed cria um usuário de demonstração:
- **e-mail:** `demo@carteirab3.dev`
- **senha:** `demo-carteira-2026`

É uma senha só para desenvolvimento, a mesma do comentário em `database/sql/inserts.sql`.

**Pela tela:** abra `http://localhost:4200`, entre com o e-mail e a senha acima e você chega a "Suas carteiras". Para criar outro usuário, clique em "Criar conta": a conta nova já entra logada. A API aceita 5 cadastros ou logins por minuto por IP (`AUTH_RATE_LIMIT_MAX`); a partir daí a tela mostra "Muitas tentativas seguidas." e é preciso aguardar 1 minuto; a sessão fica só na memória da aba e volta sozinha ao recarregar a página, pelo cookie de refresh.

**Criar uma carteira pela tela:** em "Suas carteiras", clique em "Nova carteira", digite o nome (ex.: "Minha carteira") e clique em "Criar carteira"; ela aparece no fim da lista com "Sem operações ainda". O usuário de demonstração já tem 3 carteiras ("Longo prazo", "Dividendos" e "Testes FII"); uma conta nova começa vazia e cria a primeira carteira no próprio aviso "Você ainda não tem carteiras". Para excluir, use a lixeira do cartão e digite o nome da carteira para confirmar: as operações dela são apagadas junto.

**Ver uma carteira pela tela:** clique em "Longo prazo". A guia **Resumo** mostra valor investido R$ 16.151,27, lucro realizado + R$ 693,87 e 6 ativos em carteira, com o patrimônio, o lucro total e a rentabilidade pelo último fechamento da B3 (a data está abaixo do nome da carteira). Abaixo vêm os gráficos de patrimônio e de rentabilidade (contra CDI, Ibovespa e IPCA), a alocação por classe ou por setor e as posições agrupadas por classe; renda fixa e cripto entram pelo custo, "sem cotação". Clique em "Posições encerradas" para ver a WEGE3, vendida por completo. A guia **Histórico** lista as 11 operações, da mais recente para a mais antiga, com filtros por ativo, corretora e tipo de ativo (ex.: "FIIs" deixa as 2 operações de MXRF11). "Testes FII" mostra os estados de carteira sem operações.

**Consultar o catálogo pela tela:** clique em "Ativos" no topo e busque por código ou pelo nome da empresa, sem diferenciar maiúsculas nem acentos (ex.: "telefonica" encontra VIVT3, da Telefônica; "tesouro" encontra os títulos do Tesouro). O "+" no fim da linha (no celular, o botão "Lançar operação" do cartão) abre o formulário com o ativo preenchido; com mais de uma carteira, a tela pergunta em qual lançar.

**Ver um ativo pela tela:** clique no código do ativo, no catálogo ou numa posição (ex.: PETR4). A página mostra o último fechamento, a variação do dia, o gráfico de cotações por período e a rentabilidade comparada com Ibovespa, CDI e IPCA. Renda fixa e cripto não têm página.

**Lançar uma compra pela tela:** crie uma carteira (acima), abra-a e clique em "Lançar operação". Deixe "Compra", digite "PETR4" no campo Ativo e escolha a sugestão, escolha a corretora "XP Investimentos", mantenha a data de hoje e preencha quantidade `100`, preço `30,00` e custos `5,00`. O "Resumo da operação" (ao lado; no celular, acima do botão) mostra o que o servidor calculou antes de salvar (total com custos R$ 3.005,00; posição de PETR4 0 → 100); cada ⓘ abre o "como foi calculado". Clique em "Lançar compra" e depois em "Ver carteira": a guia Resumo mostra a PETR4 com 100 ações e preço médio R$ 30,05. Se o fechamento do dia ainda não foi carregado, os gráficos aparecem a partir do próximo.

**Vender, editar e excluir pela tela:** de volta a "Lançar operação" na mesma carteira, "Venda" de 50 PETR4 a `40,00` com custos `5,00` mostra o lucro realizado estimado de + R$ 492,50 antes de salvar. Na "Longo prazo", vender 150 PETR4 mostra que a venda é maior que a posição (100) e o botão fica desabilitado: nada é salvo. Na guia Histórico, o lápis de cada linha edita a operação e a lixeira a exclui depois de confirmar; editar a compra de MXRF11 de 08/01/2026 para 40 cotas mostra o aviso e desabilita "Salvar alteração", e excluí-la é recusado, porque a venda de 22/05/2026 ficaria maior que a posição.

**Pela API:** o Swagger UI fica em `http://localhost:3000/api/docs`. Para chamar uma rota protegida, abra `POST /api/v1/auth/login`, clique em "Try it out", envie `{ "email": "demo@carteirab3.dev", "password": "demo-carteira-2026" }` (resposta 200), copie o `accessToken`, clique em "Authorize" e cole o token.

### 7. Testes
| Pacote | Onde | Comandos |
|---|---|---|
| Banco | `database/tests/` | `npm run db:test` na raiz, com o PostgreSQL de pé (contra o `carteira_dev`; não deixa dados) |
| Backend | `backend/src/**/*.spec.ts` (unitários), `backend/test/` (integração e E2E) | `backend/README.md` |
| Frontend | `frontend/src/**/*.spec.ts` (specs, sem banco), `frontend/e2e/` (E2E, só contra o `carteira_test`, D40) | `frontend/README.md`, seção "E2E na máquina" |

## Stack
PostgreSQL 16 + Prisma · NestJS (TypeScript) · Angular + Tailwind CSS · testes em `.spec.ts`.
