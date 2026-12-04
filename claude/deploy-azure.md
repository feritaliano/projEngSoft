# Deploy na Azure: desenho

**Situação:** aprovado pelo usuário em 04/12/2026 (D70). Plano de implementação em `claude/deploy-azure-plano.md`.

## Objetivo
Ter o sistema num endereço público com HTTPS, sem custo, para apresentar em 09/12 e continuar usando depois.

**Fica de fora:** domínio próprio, deploy automático pelo CI, backup automático e qualquer função nova.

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
| Este documento | Ganha o passo a passo da instalação e da atualização |

Não há mudança no schema nem nas regras de negócio.

## Configuração e dados do servidor
- **`.env` próprio**, criado na VM e fora do Git: senhas e segredo novos, `NODE_ENV=production` e `AUTH_RATE_LIMIT_MAX=20`, o máximo aceito em produção. Quem está no mesmo Wi-Fi costuma sair com o mesmo IP e divide esses 20 logins ou cadastros por minuto.
- **Banco novo:** migrations, seed e catálogo completo da B3, nessa ordem. Depois, reiniciar o worker para ele buscar os pregões desde 12/11.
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
| PostgreSQL | 50 MB | 67 MB |

Os picos somam cerca de 510 MB, sem contar o Caddy e o Linux. Cabe em 1 GB, com pouca folga. Com a API limitada a 180 MB, os 20 logins simultâneos a derrubaram. Por isso:
- a VM tem 2 GB de swap, e a API não tem limite próprio de memória;
- as imagens são compiladas no PC e enviadas prontas, porque compilar na VM gastaria memória demais;
- o teste de 07/12 repete os 20 logins na VM, que tem CPU mais fraca que a do PC.

## Riscos
| Risco | O que fazer |
|---|---|
| A conta de estudante só libera algumas regiões, que variam por conta | Conferir a lista antes de criar a VM; qualquer região liberada com a B2ats v2 ou a B1s serve |
| A B3 recusar downloads vindos do servidor | Testar no primeiro dia; se recusar, baixar no PC e carregar com `ingest:quotes --file` |
| A memória não bastar na VM | Passar para a B2s (4 GB) só até a apresentação, com o crédito |
| Alguma etapa não funcionar a tempo | Decidir na noite de 07/12: sem o roteiro completo passando no endereço público, apresentar no ambiente local |

## Etapas
1. **04/12, usuário:** criar a conta Azure for Students com o e-mail da UNIFESP e conferir as regiões liberadas.
2. **04 e 05/12, Claude:** arquivos do deploy na branch `feat/deploy-azure`, testados no Docker local.
3. **05 e 06/12, juntos:** criar a VM, instalar e carregar os dados.
4. **07/12:** passar o roteiro de demonstração no endereço público, no computador e no celular, e decidir.
5. **Depois de 09/12:** merge na `main`. Até lá, a VM roda as imagens da branch, e a `main` fica como a versão do S1.

## Pronto quando
- O endereço público abre com HTTPS, e o login continua válido depois de recarregar a página.
- O roteiro de demonstração passa inteiro, menos o Swagger.
- A tela mostra o fechamento do último pregão, carregado pelo worker do servidor.
- O banco e a API não respondem pela internet, a não ser pelo Caddy.
- A senha de demonstração que está no repositório não entra no site público.
