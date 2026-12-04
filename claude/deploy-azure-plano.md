# Deploy na Azure: plano de implementação

> **Para agentes:** execução nativa com `superpowers:executing-plans`, tarefa por tarefa. Os passos usam caixas (`- [ ]`).

**Objetivo:** pôr o sistema num endereço público com HTTPS, numa VM grátis da Azure.

**Arquitetura:** o Docker Compose atual mais um arquivo de deploy, que acrescenta o Caddy (site, HTTPS e proxy da API). As imagens são compiladas no PC e enviadas por SSH.

**Ferramentas:** Docker Compose 2.24.4 ou mais novo, Caddy 2, Ubuntu 24.04, Azure CLI no Cloud Shell.

**Desenho:** `claude/deploy-azure.md` (D70).

## Restrições globais
- Nada muda no desenvolvimento local, no CI, no schema nem nas regras de negócio.
- Segredos e a senha de demonstração do site só existem na VM; nunca no Git nem no chat.
- Só as portas 22 (só com chave), 80 e 443 ficam abertas na VM.
- As imagens do site usam a tag `:site`, para não trocar as imagens do ambiente local.
- A branch `feat/deploy-azure` foi para a `main` em 04/12 (PR #87); o previsto era depois de 09/12.

## Atenção na revisão
1. Visitante que envia um `X-Forwarded-For` falso: não pode escapar do limite de login (tarefa 1).
2. Recarregar uma página interna, como `/carteiras`: abre o site, não um 404 (tarefa 2).
3. Reabrir o site depois de uma atualização: não pode usar o `index.html` antigo (tarefa 2).
4. Rodar a carga inicial duas vezes: não pode trocar a senha de usuários reais (tarefa 3).
5. VM reiniciada pela Azure: tudo volta sozinho (tarefa 5).

## Tarefa 1: IP real do visitante na API
**Arquivos:** `backend/src/shared/presentation/api-fastify-adapter.ts` e o `.spec.ts` dele.
- [ ] Testes: com conexão de `172.18.0.5` e `X-Forwarded-For: 203.0.113.7`, `request.ip` é `203.0.113.7`; com conexão de `198.51.100.9` e o mesmo cabeçalho, é `198.51.100.9`.
- [ ] Ver o primeiro teste falhar: `npx jest api-fastify-adapter` em `backend/`.
- [ ] Passar `trustProxy: 'uniquelocal'` ao `FastifyAdapter`; ver os testes passarem; commit.

## Tarefa 2: site e proxy
**Arquivos:** `frontend/src/environments/environment.deploy.ts` (`apiRootUrl: ''`), `frontend/angular.json` (configuração `deploy`, só com `fileReplacements`), `frontend/Dockerfile`, `frontend/Dockerfile.dockerignore`, `docker/caddy/Caddyfile`, `docker-compose.deploy.yml`.

**Entrega:** serviço `web` (imagem `carteira-b3-web:site`), que lê `SITE_ADDRESS`; `postgres` e `api` sem portas publicadas.
- [ ] Criar os arquivos e compilar as três imagens `:site`.
- [ ] Subir uma cópia isolada e conferir: `/` e `/carteiras` respondem o site com `Cache-Control: no-cache`; `/api/v1/health` responde 200; o JavaScript não contém `localhost:3000`; login pelo Caddy e `POST /auth/refresh` com o cookie respondem 200; portas 5432 e 3000 fechadas; commit.

## Tarefa 3: scripts do servidor
**Arquivos em `docker/deploy/`:**
- `create-vm.sh`: roda no Cloud Shell. Lê as regiões liberadas, cria a VM (B2ats v2, senão B1s) e mostra o endereço.
- `setup-vm.sh`: instala o Docker, cria 2 GB de swap, limita os logs e gera o `.env` com segredos aleatórios.
- `release.sh <host>`: compila no PC, envia imagens e arquivos e, se o banco já foi carregado, atualiza os serviços.
- `first-load.sh`: migrations, seed, troca das senhas do seed, catálogo e subida. Só altera os 10 usuários do seed e se recusa a rodar de novo.
- [ ] Testar `first-load.sh` na cópia isolada: a senha do repositório dá 401, a nova dá 200 e a segunda execução não muda nada.
- [ ] Conferir os parâmetros do `create-vm.sh` contra a imagem oficial da Azure CLI; commit.

## Tarefa 4: registro e revisão
**Arquivos:** `claude/contexto-projeto.md` (D70 e histórico), `claude/estrutura-repositorio.md`, `claude/deploy-azure.md` (passo a passo).
- [ ] Registrar, revisar com `code-simplifier` e `/review-pr`, corrigir o que aparecer; commit.

## Tarefa 5: publicação (com o usuário)
- [ ] O usuário cola o `create-vm.sh` no Cloud Shell e envia o endereço.
- [ ] Rodar `setup-vm.sh`, `release.sh` e `first-load.sh`.
- [ ] Conferir a lista "Pronto quando" do desenho, os 20 logins simultâneos e um reinício da VM.
