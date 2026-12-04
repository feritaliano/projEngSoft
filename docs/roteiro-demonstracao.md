# Roteiro de demonstração do S1 com o S1+ — apresentação de 09/12/2026

Tempo total: **9 min 30 s**, com 30 s de folga para os 10 min. Na apresentação tudo roda na máquina, sem internet: banco, API e frontend locais. Na véspera é preciso internet, para baixar as cotações.

## Antes da apresentação

**Na véspera, 08/12** (cerca de 20 min), seguindo o "Como rodar" do `README.md`:
1. Banco do zero, para a carteira de demonstração estar igual ao seed (apaga os dados locais, inclusive o que foi lançado no dia a dia e no ensaio):
   ```bash
   docker compose --profile app down -v
   docker compose --profile app up -d --build
   npm run db:seed
   ```
2. Catálogo completo (K5), com os arquivos de 30/10/2026 que já estão em `data/raw/`. O COTAHIST está só no ZIP: antes, extraia o `COTAHIST_D30102026.TXT` de `data/raw/b3-cotahist/COTAHIST_D30102026.ZIP` direto em `data/raw/b3-cotahist/` (o "Extrair tudo" do Windows cria uma subpasta; o caminho tem de ser `data/raw/b3-cotahist/COTAHIST_D30102026.TXT`).
   ```bash
   npm run db:generate
   npm --prefix backend ci
   npm --prefix backend run ingest:catalog -- --file data/raw/b3-instrumentos/InstrumentsConsolidatedFile_20261030.csv --cotahist data/raw/b3-cotahist/COTAHIST_D30102026.TXT
   ```
3. Cotações e índices, de 13/11 (o seed vai até 12/11) até a véspera. **Sempre depois do passo 2**: um pregão já carregado não é lido de novo, e a MGLU3 da parte 7 ficaria sem cotação.
   ```bash
   npm --prefix backend run ingest:quotes -- --from 2026-11-13 --to 2026-12-08
   npm --prefix backend run ingest:indexes -- --from 2026-11-13 --to 2026-12-08
   ```
   Feriado fica NO_FILE (20/11), e o IPCA também, porque sai uma vez por mês: os dois são normais. O arquivo de 08/12 só sai entre 20:25 e 21:18; antes disso, 08/12 também fica NO_FILE, e o worker o carrega sozinho às 21:30 (deixe a máquina e o Docker ligados).
4. Entre no sistema e confira a data ao lado de "Patrimônio somado": depois das 21:30 tem de ser **"fechamento de 08/12/2026 · B3"**.
5. Ensaio completo com cronômetro, gravando a tela (OBS ou Win + Alt + R). A gravação é o plano B. A parte 8 apaga a carteira "Apresentação" e a compra de MGLU3; se o ensaio parar antes dela, exclua a carteira pela lixeira do cartão.

**30 min antes:**
- `docker compose --profile app ps -a`: migrate "Exited (0)", api "healthy", worker "Up", postgres "healthy".
- `http://localhost:3000/api/v1/health` responde 200.
- `cd frontend && npm start`, e abra `http://localhost:4200`.
- Navegador em janela anônima (sem extensões), largura ≥ 1024 px (layout desktop), zoom 125% para o projetor, tema claro.
- Deixe abertas duas abas extras: o GitHub Actions do último merge na `main` (jobs verdes) e o vídeo do ensaio.
- **Data do último fechamento:** entre uma vez, confira "fechamento de 08/12/2026 · B3" ao lado de "Patrimônio somado" e saia. Se a data for anterior, rode `docker compose restart worker` (precisa de internet), espere 15 s e recarregue a página.
- Depois dessa conferência, não fique trocando de usuário: a API aceita 5 logins por minuto por IP.

**Dados usados** (seed, `database/sql/inserts.sql`):
- Usuário de demonstração: `demo@carteirab3.dev`, senha `demo-carteira-2026`.
- "Longo prazo": 11 operações, valor investido R$ 16.151,27, lucro realizado + R$ 693,87, 6 ativos abertos, WEGE3 encerrada (+ R$ 412,80).
- "Testes FII": carteira sem operações.
- Patrimônio, lucro total, rentabilidade e alocação mudam a cada pregão: fale dos valores que aparecem.

## Roteiro

### 1. Abertura e entrada (0:00–0:50)
- **Falar:** o problema (a pessoa física investe sem entender preço médio, lucro e rentabilidade; as plataformas pagas não mostram a conta), ODS 10.2 e 4.4, e o que o sistema não faz: **não recomenda ativos**. Os números calculados mostram "como foi calculado".
- **Clicar:** em `http://localhost:4200/entrar`, digite o e-mail e a senha de demonstração e clique em **Entrar**. Você chega a "Suas carteiras", com 3 cartões.
- **Mostrar:** o **Patrimônio somado** com a data do fechamento e a fonte (B3). **Falar:** o worker baixa as cotações da B3 sozinho, todo dia útil às 21:30.

### 2. Carteira com valor de mercado (0:50–2:50)
- **Clicar:** **Nova carteira**, digite `Apresentação` e clique em **Criar carteira**. Ela aparece no fim da lista com "Sem operações ainda" (vai receber a compra da parte 7).
- **Clicar:** no cartão **Longo prazo**.
- **Mostrar:** patrimônio total sobre o valor investido (**R$ 16.151,27**), lucro total com as duas parcelas (a variação e o lucro realizado, **+ R$ 693,87**) e a rentabilidade.
- **Clicar:** no ⓘ ao lado do valor, no bloco **Patrimônio**. O painel soma o valor de mercado de cada posição. Feche com **Esc** (o foco volta ao ⓘ).
- **Mostrar:** os gráficos de patrimônio contra valor aplicado e de rentabilidade contra CDI, Ibovespa e IPCA. **Falar:** a rentabilidade (TWR) desconta aportes e retiradas, por isso pode ser comparada com os índices.
- **Clicar:** **Por setor**, na Alocação. Renda fixa e cripto entram pelo custo, "sem cotação".
- **Clicar:** **Posições encerradas**, no fim da página: a **WEGE3**, vendida por completo, com **+ R$ 412,80**. **Falar:** esse lucro continua no total da carteira.

**Se perguntarem por que a rentabilidade é maior que o ganho sobre o custo:** as operações da carteira são fictícias, e algumas compras têm preço abaixo do fechamento real do dia (BOVA11 a R$ 118,30, com fechamento de R$ 168,47). Essa diferença conta como ganho no dia da compra.

### 3. Página do ativo (2:50–3:40)
- **Clicar:** em **PETR4**, na tabela "Posições por classe".
- **Mostrar:** último fechamento com data e fonte, variação do dia e o gráfico de cotações. Clique em **6M**.
- **Mostrar:** a rentabilidade em 12 meses ao lado de Ibovespa, CDI e IPCA, e a tabela por período. **Falar:** o "—" quer dizer que o sistema não tem dado para aquela janela inteira; ele não inventa número.
- **Clicar:** no **Voltar** do navegador.

### 4. Histórico e filtros (3:40–4:15)
- **Clicar:** na guia **Histórico**. São 11 operações, da mais recente para a mais antiga.
- **Clicar:** no filtro **FIIs**, que mostra "2 de 11 operações" (MXRF11). Volte a **Todos** e, na **Corretora**, escolha "Rico": "2 de 11 operações" (ITSA4 e BOVA11). Clique em **Limpar filtros**.
- **Falar:** o filtro é feito no backend e vale para todas as páginas, de 50 em 50.

### 5. Prévia com violação da RN07 (4:15–5:30)
- **Clicar:** na guia **Resumo** e depois em **Lançar operação**.
- **Preencher:** **Venda**; Ativo `PETR4` (escolha a sugestão); Corretora **XP Investimentos**; data de hoje; Quantidade `150`; Preço `38,50`; Custos `4,90`.
- **Mostrar:** sem salvar nada, o "Resumo da operação" vem da prévia do servidor e mostra **"A venda é maior que a sua posição"**: 100 disponíveis, 150 na venda. A posição aparece como "100 → —" e o botão **Lançar venda** fica desabilitado.
- **Trocar:** Quantidade para `50`. A violação some e aparece o **lucro realizado estimado**. Clique no ⓘ do lucro: o painel mostra a conta com o preço médio da carteira e o aviso "Do formulário, ainda não salvo". Feche com **Esc**.
- **Clicar:** **Cancelar**. Nada foi salvo.

### 6. RN10 ao editar (5:30–6:35)
- **Clicar:** na guia **Histórico** e no lápis da compra de **MXRF11 de 08/01/2026** ("Editar operação de 08/01/2026, MXRF11").
- **Trocar:** Quantidade de `200` para `40`.
- **Mostrar:** **"Esta alteração deixaria uma venda maior que a posição"**. A venda de 22/05/2026 ficaria com 40 disponíveis e 50 vendidas, e **Salvar alteração** fica desabilitado. **Falar:** a regra vale para o passado; a edição retroativa recalcula tudo o que vem depois da data.
- **Clicar:** **Ver venda de 22/05/2026**. O Histórico abre com essa venda em destaque, e as 11 operações seguem iguais.

### 7. Catálogo com ativo fora do seed (6:35–7:50)
- **Clicar:** em **Ativos**, no topo, e busque `magazine`. Aparece a **MGLU3** (Magazine Luiza), que não está no seed: veio do Cadastro de Instrumentos da B3 pela carga do K5. **Falar:** a busca não diferencia maiúsculas nem acentos ("telefonica" acha a VIVT3).
- **Clicar:** no **+** da linha da MGLU3 ("Lançar operação de MGLU3"). Em "Em qual carteira lançar MGLU3?", escolha **Apresentação** e clique em **Continuar**.
- **Preencher:** Compra; o Ativo já vem preenchido; Corretora **XP Investimentos**; Quantidade `100`; Preço `10,00`; Custos `1,00`. O Resumo mostra total com custos R$ 1.001,00 e posição 0 → 100.
- **Clicar:** **Lançar compra** e depois **Ver carteira**. A MGLU3 aparece com 100 ações e preço médio **R$ 10,01**. **Falar:** os custos entram no preço médio, e a posição já aparece com o valor de mercado do último fechamento. No lugar dos gráficos, a tela diz que eles aparecem a partir do próximo fechamento (no ensaio depois das 21:30, com o fechamento do dia já carregado, eles aparecem com um ponto só).

### 8. Exclusão com confirmação (7:50–8:15)
- **Clicar:** em **Carteiras**, no topo, e na lixeira do cartão **Apresentação**. O diálogo avisa que apaga a carteira e a operação lançada nela, e o botão só habilita depois de digitar `Apresentação`. Digite o nome e clique em **Excluir carteira**.

### 9. Qualidade e encerramento (8:15–9:30)
- **Mostrar** a aba do GitHub Actions com os 4 jobs verdes (`database`, `backend`, `frontend` e `e2e`). **Falar:**
  - regras de negócio testadas no backend (Jest), com o cálculo de posição separado da API;
  - specs do frontend com Vitest e cobertura mínima de 80%;
  - E2E com Playwright contra a API e o PostgreSQL reais, sem mock: jornada completa, fluxo só com teclado e axe (WCAG 2.1 AA) em todas as telas, nos temas claro e escuro e em 390 px (celular).
- **Mostrar** (opcional, 15 s): **Tab** na tela de Ativos para exibir o anel de foco.
- **Fechar:** o que vem depois (fundamentos, proventos e IR) já tem lugar na navegação e nos dados, mas só aparece quando a etapa é entregue.

## Plano B

| Falha | O que fazer | Tempo |
|---|---|---|
| A tela mostra "Sem conexão com o servidor." | `docker compose --profile app restart api`, espere `http://localhost:3000/api/v1/health` responder 200 e clique em **Tentar agora** (a tela também tenta sozinha a cada 10 s) | 30 s |
| PostgreSQL fora do ar (a API não fica "healthy") | `docker compose --profile app up -d` e confira com `docker compose --profile app ps -a` | 1 min |
| Carteira de demonstração com dados diferentes (outra carteira, totais mudados) | Siga mesmo assim: fale dos valores que aparecem. Na próxima vez, repita o passo 1 da véspera | — |
| A data do fechamento está atrasada | Com internet: `docker compose restart worker`, espere 15 s e recarregue a página. Sem internet: siga mesmo assim; a tela diz a data dos números | 30 s |
| MGLU3 aparece "sem cotação" (as cotações entraram antes do catálogo) | Siga mesmo assim: a posição aparece pelo custo, como a renda fixa | — |
| MGLU3 não aparece (a carga do K5 não foi feita) | Na parte 7, use a **RENT3** (do seed, fora das carteiras de demonstração) e diga que o catálogo completo vem da carga do K5 | — |
| "Muitas tentativas seguidas." no login | Espere 1 minuto: o limite é de 5 logins por minuto. Enquanto isso, mostre o GitHub Actions (parte 9) | 1 min |
| Volta para o Login com "Sua sessão expirou" | Entre de novo e siga de onde parou | 15 s |
| O frontend não abre | `cd frontend && npm start` num segundo terminal (cerca de 30 s); enquanto isso, mostre o Swagger em `http://localhost:3000/api/docs` | 30 s |
| Docker inteiro fora do ar ou a máquina falha | Passe o vídeo do ensaio, narrando o mesmo roteiro | — |
