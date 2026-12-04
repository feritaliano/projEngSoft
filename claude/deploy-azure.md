# Deploy na Azure: desenho

**Situação:** aprovado pelo usuário em 04/12/2026 (D70). Plano de implementação em `claude/deploy-azure-plano.md`.

**Publicado em 04/12/2026:** https://carteira-b3-2026.chilecentral.cloudapp.azure.com (VM B2ats v2, região Chile Central).

## Objetivo
Ter o sistema num endereço público com HTTPS, sem custo, para apresentar em 09/12 e continuar usando depois.

**Fica de fora:** domínio próprio, deploy automático pelo CI e qualquer função nova.

**Não pode acontecer:** o deploy atrasar ou quebrar a apresentação. A demonstração local continua pronta como plano B.

## Opções consideradas
| Opção | Por que sim ou não |
|---|---|
| **VM na Azure for Students (escolhida pelo usuário em 04/12)** | Roda o Docker Compose atual inteiro, com o worker sempre ligado, sem cartão |
| Render + Neon | A API dorme após 15 min, e o worker teria de ir para outro serviço |
| Túnel da Cloudflare | Só funciona com o PC ligado, e o endereço muda a cada início |

## Como fica
```
navegador ── HTTPS ──> Caddy ──┬── /api/* ──> api ──┐
                               └── resto: site      ├──> postgres
                                           worker ──┘
```
Tudo roda numa VM Linux. Da internet só se chega ao Caddy e ao SSH, que aceita apenas chave. O endereço é o gratuito da Azure (`<nome>.<região>.cloudapp.azure.com`), e o Caddy emite o certificado HTTPS.

## O que muda no repositório
| Arquivo | Mudança |
|---|---|
| `docker-compose.deploy.yml` (novo) | Acrescenta o Caddy e fecha as portas do banco e da API; o `docker-compose.yml` não muda |
| `docker/caddy/Caddyfile`, `frontend/Dockerfile` e `frontend/Dockerfile.dockerignore` (novos) | Compilam o site e o servem com o Caddy |
| `frontend/angular.json` e `environment.deploy.ts` | Configuração `deploy`, em que o site chama a API no mesmo endereço; desenvolvimento e CI não mudam |
| Adapter HTTP da API | Lê o IP do visitante informado pelo Caddy; sem isso, todos dividem um único limite de login |
| `docker/deploy/` (novo) | Scripts que criam e preparam a VM, publicam versões, fazem a carga inicial, o backup e o usuário do banco da API (D72) |

Não há mudança no schema nem nas regras de negócio.

## Configuração e dados do servidor
- **`.env` próprio**, criado na VM e fora do Git: senhas e segredo novos, `NODE_ENV=production` e `AUTH_RATE_LIMIT_MAX=20`, o máximo aceito em produção. Quem está no mesmo Wi-Fi costuma sair com o mesmo IP e divide esses 20 logins ou cadastros por minuto.
- **Banco novo:** migrations, seed, catálogo completo da B3 e cotações de 2025 e 2026, nessa ordem. Depois o worker sobe e busca os pregões que faltam.
- **Contas do seed:** a senha da conta de demonstração é trocada no servidor, e as outras 9 contas fictícias ficam sem acesso. Isso é feito antes de o site subir.
- **Swagger:** desligado em produção. Para mostrá-lo na apresentação, usar o ambiente local.

## Servidor e custo
VM **B2ats v2** (2 vCPU, 1 GB de RAM), por escolha do usuário em 04/12: começar direto na VM grátis, para não depender de trocar de VM depois. Se ela não estiver disponível na conta, usar a B1s, também de 1 GB.

| Item | Custo |
|---|---|
| VM | Grátis: 750 h por mês durante 12 meses |
| Disco de 32 GB e IP fixo | Cerca de US$ 6 por mês no leste dos EUA e US$ 8 no Brasil, pagos pelo crédito de US$ 100 |

O crédito cobre os 12 meses. Se a assinatura for esquecida, a Azure a desativa; só há cobrança se alguém migrar para o plano pago.

**Teste de memória (04/12, Docker local, seed e catálogo completo da B3):**

| Serviço | Parado | Pico |
|---|---|---|
| API | 72 MB | 276 MB (20 logins juntos, depois 30 acessos simultâneos por 40 s) |
| Worker | 120 MB | 169 MB (buscando os pregões atrasados) |
| PostgreSQL | 50 MB | 140 MB (cargas anuais de cotações) |
| Carga inicial (catálogo e cotações) | — | 245 MB, com a API ainda parada |

Com o site no ar, os picos somam menos de 600 MB, sem contar o Caddy e o Linux. Cabe em 1 GB, com pouca folga. Com a API limitada a 180 MB, os 20 logins simultâneos a derrubaram. Por isso:
- a VM tem 2 GB de swap, e a API não tem limite próprio de memória;
- as imagens são compiladas no PC e enviadas prontas, porque compilar na VM gastaria memória demais;
- o zswap comprime a memória antes de mandá-la ao disco.

**Na VM (04/12):** 20 logins juntos e 30 acessos simultâneos por 40 s, logo depois de reiniciar a API. Sem o zswap, 7 a 24 respostas deram erro 500, com a VM parada esperando o disco; com ele, nenhuma em 1.405.

## Riscos
| Risco | O que fazer |
|---|---|
| A conta de estudante só libera algumas regiões, que variam por conta | Conferir a lista antes de criar a VM; qualquer região liberada com a B2ats v2 ou a B1s serve |
| A B3 recusar downloads vindos do servidor | Testar no primeiro dia; se recusar, baixar no PC e carregar com `ingest:quotes --file` |
| O Let's Encrypt recusar a renovação do certificado (emitido em 04/12): o limite semanal do domínio da Azure é dividido com outros clientes | O Caddy tenta renovar semanas antes de vencer; se não conseguir, usar um endereço grátis do DuckDNS, que tem limite próprio |
| A memória não bastar na VM | Passar para a B2s (4 GB) só até a apresentação, com o crédito |
| Alguma etapa não funcionar a tempo | Decidir na noite de 07/12: sem o roteiro completo passando no endereço público, apresentar no ambiente local |

## Etapas
1. **04/12, usuário:** criar a conta Azure for Students com o e-mail da UNIFESP e conferir as regiões liberadas.
2. **04 e 05/12, Claude:** arquivos do deploy na branch `feat/deploy-azure`, testados no Docker local.
3. **05 e 06/12, juntos:** criar a VM, instalar e carregar os dados.
4. **07/12:** passar o roteiro de demonstração no endereço público, no computador e no celular, e decidir.
5. **04/12, usuário:** merge na `main` (PR #87), antes do previsto (era depois de 09/12). A VM roda o mesmo código.

## Pronto quando
- O endereço público abre com HTTPS, e o login continua válido depois de recarregar a página.
- O roteiro de demonstração passa inteiro, menos o Swagger.
- A tela mostra o fechamento do último pregão, carregado pelo worker do servidor.
- O banco e a API não respondem pela internet, a não ser pelo Caddy.
- A senha de demonstração que está no repositório não entra no site público.

## Instalação
Rodar no PC, na raiz do repositório, com o Docker ligado (no Windows, no Git Bash).

1. **Chave SSH:** `ssh-keygen -t ed25519 -f ~/.ssh/carteira-b3`. Para o `ssh` usá-la sozinho, aponte-a em `~/.ssh/config`:
   ```
   Host *.cloudapp.azure.com
     User azureuser
     IdentityFile ~/.ssh/carteira-b3
   ```
2. **VM:** em [portal.azure.com](https://portal.azure.com), abra o Cloud Shell (ícone `>_`, opção Bash), rode `SSH_KEY='<conteúdo de ~/.ssh/carteira-b3.pub>'` e cole o `docker/deploy/create-vm.sh`. No fim ele mostra o endereço, chamado abaixo de `<endereço>`.
3. **Preparar a VM:** `ssh <endereço> 'bash -s' -- <endereço> < docker/deploy/setup-vm.sh`
4. **Enviar o sistema:** `docker/deploy/release.sh <endereço>`
5. **Enviar os arquivos da B3** para `~/carteira/data/raw/` com `scp`: `InstrumentsConsolidatedFile_AAAAMMDD.csv` e `COTAHIST_DDDMMAAAA.TXT` do mesmo pregão, `COTAHIST_A2025.ZIP` e `COTAHIST_A2026.ZIP` (endereços em `database/docs/fontes-poc.md`).
6. **Carga inicial, uma vez só:** `ssh <endereço> carteira/docker/deploy/first-load.sh`. No fim, o site está no ar.

## Histórico de cotações (D71)
Leva as cotações de 2025 para trás, até 2016, cada ativo a partir do seu último desdobramento. Rodar no PC, depois da carga inicial, com os `COTAHIST_A2016.ZIP` a `COTAHIST_A2026.ZIP` numa pasta:

1. **Catálogo do site:** `ssh <endereço> "docker exec carteira-b3-db psql -U carteira -d carteira_dev -AtF, -c 'SELECT ticker, isin FROM assets WHERE ticker IS NOT NULL AND isin IS NOT NULL'" > catalogo.csv`
2. **Filtro:** `for f in COTAHIST_A*.ZIP; do unzip -p $f; done | node <repositório>/docker/deploy/split-free-history.mjs catalogo.csv > COTAHIST_HISTORICO.TXT`
3. **Enviar e carregar:** `scp COTAHIST_HISTORICO.TXT <endereço>:carteira/data/raw/`. Depois, na VM, em `~/carteira`:
   ```
   docker compose run --rm -T --no-deps worker node dist/main.ingest-quotes.js --file /app/data/raw/COTAHIST_HISTORICO.TXT
   docker compose run --rm -T --no-deps worker node dist/main.ingest-indexes.js --from 2016-01-01 --to 2024-12-31
   ```

**Feito em 04/12/2026:** 879.630 cotações novas (1,46 milhão no total, de 1.978 ativos) e os três índices desde 04/01/2016. Com 20 logins juntos e 30 acessos simultâneos por 40 s, nenhum erro em 3.470 respostas; cada tela abre em até 0,3 s para quem está sozinho. O banco de antes da carga está em `~/backup-antes-historico.dump`, na VM.

Para desfazer: `DELETE FROM quotes WHERE quote_date < '2025-01-01'` e o mesmo em `index_values` (`reference_date`). Antes de carregar os índices de novo, apague também o registro da carga do CDI, senão ela é pulada: `DELETE FROM ops.ingestion_runs WHERE source = 'BCB_SGS_CDI' AND reference_date = '2024-12-31'`.

## Uso
- **Senha da conta de demonstração:** `ssh <endereço> cat carteira/demo-password.txt`
- **Publicar uma versão nova:** `docker/deploy/release.sh <endereço>`. Não publique durante a apresentação: uma aba já aberta só volta a navegar depois de recarregada.
- **Ver se está tudo de pé:** `ssh <endereço> 'cd carteira && docker compose ps'`
- **Backup (D72):** a VM guarda em `~/carteira/backups/` uma cópia do banco por dia da semana, as últimas 7. Elas somem junto com a VM: traga uma para o PC de vez em quando com `scp '<endereço>:carteira/backups/*.dump' .`. Para conferir: `ssh <endereço> 'ls -l carteira/backups; journalctl -t carteira-backup'` (o log só tem linhas quando algo falha).
- **Restaurar um backup,** na VM, em `~/carteira`. O banco atual não é apagado, só muda de nome:
  ```
  docker compose stop api worker
  docker compose exec -T postgres psql -U carteira -d postgres -c 'ALTER DATABASE carteira_dev RENAME TO carteira_antes'
  docker compose exec -T postgres createdb -U carteira carteira_dev
  docker compose exec -T postgres pg_restore -U carteira -d carteira_dev --exit-on-error < backups/<arquivo>.dump
  docker/deploy/app-role.sh && docker compose up -d --no-build
  ```
  Numa VM nova, faça antes a instalação inteira, até o `first-load.sh`; a senha de demonstração volta a ser a do backup.
- **Apagar tudo na Azure:** no Cloud Shell, `az group delete -n carteira-b3`. Apaga também o banco do site.
