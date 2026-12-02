# Prova de conceito das fontes (PF, D59)

> Executada em 12/11/2026 pelo agente de banco de dados, sem migration e sem código de produção. A D59 foi aprovada em 12/11/2026 (`claude/fontes-de-dados.md`, seção 8); a correção F8 já foi aplicada nela. Os arquivos ficam em `data/raw/fontes-poc/`, fora do Git (`.gitignore`, linha 14: `data/raw/*`; conferido com `git check-ignore`). Horários em BRT (UTC−3).

## 1. Arquivos baixados

| # | Arquivo | URL exata | Download | SHA-256 | Registros |
|---|---|---|---|---|---|
| 1 | `COTAHIST_D12112026.ZIP` (contém `COTAHIST_D12112026.TXT`) | `https://bvmf.bmfbovespa.com.br/InstDados/SerHist/COTAHIST_D12112026.ZIP` | 12/11/2026 21:42:47 | ZIP `3c312fe86d02d33aa7a363e3e96574d0154c9a09deff29d90df58f6727e45b4a`; TXT `2b756cae734e8c4a2a5e362b9b1362c58378b20f458d6a75484aaadb70fc8eed` | 14.931 linhas: cabeçalho, trailer e 14.929 registros tipo 01 (o trailer confirma 14.929). Pregão de 12/11/2026 |
| 2 | `InstrumentsConsolidatedFile_20261112.csv` | `https://arquivos.b3.com.br/api/download/requestname?fileName=InstrumentsConsolidatedFile&date=2026-11-12` (devolve um token) → `https://arquivos.b3.com.br/api/download/?token=<token>` | 12/11/2026 21:42:58 | `d56b42fd34ffc6b3aba31255ce9939e6b10368e39f0e5117729e515a6ae4136f` | 89.971 instrumentos (89.973 linhas). Primeira linha: **"Status do Arquivo: Parcial"** (F5) |
| 3 | `IBOV_2026.csv` | `https://sistemaswebb3-listados.b3.com.br/indexStatisticsProxy/IndexCall/GetDownloadPortfolioDay/eyJpbmRleCI6IklCT1YiLCJsYW5ndWFnZSI6InB0LWJyIiwieWVhciI6IjIwMjYifQ==` (base64 de `{"index":"IBOV","language":"pt-br","year":"2026"}`; é o botão "Download" da página de dados históricos do índice). A resposta vem em base64 e foi decodificada antes de gravar | 12/11/2026 21:43:05 | `35a6de97d2e3c59674cf59b7a86717c6892f1d6f58e3842b010e8d8df72db5e0` | 36 linhas: 31 dias × 12 meses, com 216 fechamentos de 02/01 a 12/11/2026, mais 2 linhas de rodapé (mínimo e máximo do mês) |
| 4a | `listedCompaniesProxy_PETR.json` | `https://sistemaswebb3-listados.b3.com.br/listedCompaniesProxy/CompanyCall/GetListedSupplementCompany/eyJpc3N1aW5nQ29tcGFueSI6IlBFVFIiLCJsYW5ndWFnZSI6InB0LWJyIn0=` | 12/11/2026 21:43:17 | `9640204b919e1b8050e2370e4d007510b44745a43bda35b453af25c3ca3df283` | 1 emissor; 24 `cashDividends`, 6 `stockDividends`, 1 `subscriptions` |
| 4b | `listedCompaniesProxy_BBDC.json` | `…/GetListedSupplementCompany/eyJpc3N1aW5nQ29tcGFueSI6IkJCREMiLCJsYW5ndWFnZSI6InB0LWJyIn0=` | 12/11/2026 21:43:19 | `1c4d2b89f81b1f387c4c76378eee620fdf99928aa322c55ed2d4eee2bca71e9c` | 1 emissor; 32 `cashDividends`, 10 `stockDividends`, 2 `subscriptions` |
| 4c | `listedCompaniesProxy_HGLG.json` | `…/GetListedSupplementCompany/eyJpc3N1aW5nQ29tcGFueSI6IkhHTEciLCJsYW5ndWFnZSI6InB0LWJyIn0=` | 12/11/2026 21:43:22 | `1943379b36917b904fee6a37f637387c23aaaba263a1294a530b65f243499e0a` | 1 fundo; 20 `cashDividends`, 1 `stockDividends`, 2 `subscriptions` |
| 5 | candles diários BTC-BRL, Mercado Bitcoin v4: **não baixado** | `https://api.mercadobitcoin.net/api/v4/candles?symbol=BTC-BRL&resolution=1d&from=1790812800&to=1794528000` (01/10/2026 a 13/11/2026, UTC) | 12/11/2026 21:43:29–21:43:39 | — | **HTTP 403**, página do Cloudflare "Sorry, you have been blocked" (Ray ID `a599be61ca2ee2d4`) (F1) |
| 6 | `PrecoTaxaTesouroDireto.csv` | `https://www.tesourotransparente.gov.br/ckan/dataset/df56aa42-484a-4a59-8184-7676580c81e3/resource/796d2059-14e9-44e3-80c9-2d9e30b405c1/download/PrecoTaxaTesouroDireto.csv` | 12/11/2026 21:44:07 | `dc2ff589368df8e8d9740935bd22c8e1e0cf2ef08c6a2e3027ecfc6c7777502d` | 178.478 registros (178.479 linhas). Data-base de 31/12/2004 a 11/11/2026; 150 títulos (tipo + vencimento) de 8 tipos; 58 registros na última data-base |
| extra | `inf_mensal_fii_2026.zip` (geral, complemento, ativo_passivo), para a pergunta 3 | `https://dados.cvm.gov.br/dados/FII/DOC/INF_MENSAL/DADOS/inf_mensal_fii_2026.zip` | 12/11/2026 21:45:21 | `eb9dfb6d05f3c71e74ec7e53ce8328b53e429712de23db939bc3c095788b646b` | 11.785 registros em cada um dos 3 CSV; referência de jan. a out. de 2026 |

Codificação: COTAHIST, Cadastro de Instrumentos, IBOV e CVM em ISO-8859-1; JSON da B3 em UTF-8; o CSV do Tesouro só tem ASCII. Os números usam vírgula decimal, exceto nos CSV da CVM (ponto).

## 2. Campo → coluna (nomes do `glossario.md`)

### 2.1 COTAHIST → `quotes` (Cotacao) e conferência de `assets`
Registro tipo 01, layout `SeriesHistoricas_Layout.pdf`. Preços em `V99`: 13 dígitos com 2 decimais implícitos, divididos por `FATCOT`.

| Campo (posição) | Coluna |
|---|---|
| `DATA` (3–10) | `quotes.quote_date` |
| `CODNEG` (13–24) → `assets.ticker` | `quotes.asset_id` |
| `PREABE` (57–69), `PREMAX` (70–82), `PREMIN` (83–95), `PREULT` (109–121) | `open`, `high`, `low`, `close` |
| `VOLTOT` (171–188) | `volume` |
| `TOTNEG` (148–152) | `trades_count` |
| `CODISI` (231–242) | conferência de `assets.isin` |
| `CODBDI` (11–12), `TPMERC` (25–27) | filtro: mercado à vista (`TPMERC` 010) e classe (seção 3.1) |
| `ESPECI` (40–49) | conferência de `assets.share_class` (ON, PN, PNA, PNB, PNC, PND, PNV, PRA, PRB, UNT → UNIT; seção 7) e `assets.bdr_program` (DRN, DR1, DR2, DR3, DRE) |
| `FATCOT` (211–217) | divisor do preço; não é gravado |

### 2.2 Cadastro de Instrumentos → `assets` (Ativo) e `issuers` (Emissor)
Filtro `MktNm = EQUITY-CASH`. Pular a primeira linha (status do arquivo).

| Campo | Coluna |
|---|---|
| `TckrSymb` | `assets.ticker` |
| `ISIN` | `assets.isin` |
| `SctyCtgyNm` | `assets.type`: SHARES e UNIT → STOCK; ETF EQUITIES e ETF FOREIGN INDEX → ETF; BDR → BDR; FUNDS → FII **só** se for FII (F7) |
| `SpcfctnCd` (ex.: `PN      N2`, `UNT     N2`, `DRN ED`) | `assets.share_class` (primeiro token, sem o "\*" de lote de mil; CPA, REC, TPR e DIA (taxas `TAXA*`) fora do catálogo, seção 7) e `assets.bdr_program` |
| `TradgEndDt` (`9999-12-31` = negociável) | `assets.is_active` |
| `CrpnNm` | `issuers.name` |
| `CFICd`, `CorpGovnLvlNm`, `MktCptlstn` | não gravados |

### 2.3 Página do IBOV → `index_values` (ValorIndice)
Linha = dia, coluna = mês, ano no título (`IBOV - 2026`). `economic_indexes`: `code` IBOV, `periodicity` DAILY, `unit` POINTS, `source` B3.

| Campo | Coluna |
|---|---|
| ano do título + coluna do mês + `Dia` | `index_values.reference_date` |
| célula (`171.324,31`) | `index_values.value` |
| linhas de rodapé (`MÍNIMO`, `MÍNIMO`) | ignoradas (F6) |

### 2.4 `listedCompaniesProxy` → `income_distributions` (Provento), `corporate_events` (EventoCorporativo) e `issuers`

| Campo | Coluna |
|---|---|
| `cashDividends[].isinCode` → `assets.isin` | `income_distributions.asset_id` |
| `cashDividends[].label` | `type`: DIVIDENDO → DIVIDEND; JRS CAP PROPRIO → JCP; RENDIMENTO de FII → FII_INCOME; RENDIMENTO de ação sem valor no domínio (F3) |
| `cashDividends[].lastDatePrior` (última data com) | `record_date` |
| `cashDividends[].paymentDate` | `payment_date` |
| `cashDividends[].rate` | `amount_per_share` (F2) |
| constante | `source` = `B3` |
| `approvedOn`, `relatedTo`, `remarks` | não gravados |
| `stockDividends[].label` | `corporate_events.type`: DESDOBRAMENTO → SPLIT; GRUPAMENTO → REVERSE_SPLIT; BONIFICACAO → BONUS; CIS RED CAP sem valor no domínio (F4) |
| `stockDividends[].lastDatePrior` | `corporate_events.ex_date` = **pregão seguinte** à última data com |
| `stockDividends[].factor` | `ratio_from`/`ratio_to`. Desdobramento e bonificação: % de ações novas (desdobramento 100 → 1:2; 900 → 1:10; bonificação 10 → 100:110). Grupamento: ações novas por ação antiga (0,01 → 100:1). Corrigido no P1-2 (F10) |
| (fora do `listedCompaniesProxy`) | `bonus_unit_cost`: custo atribuído da bonificação, do documento da companhia (aviso aos acionistas, fato relevante ou edital) (F15) |
| `codeCVM` | `issuers.cvm_code` |
| `subscriptions[]` | fora do ER |

### 2.5 Candles diários → `crypto_prices` (PrecoCripto)
**Foxbit, API pública v3 (usada no seed, decisão de 13/11/2026):** `GET /rest/v3/markets/{par}/candlesticks?interval=1d&start_time=…&end_time=…&limit=500`. Cada candle é um vetor: `[0]` abertura do período (epoch ms, UTC) → `price_date`; `[4]` fechamento → `reference_price`; `[1]`–`[3]` abertura, máxima e mínima e `[5]`–`[10]` (fim do período, volumes, negócios) não gravados. Par `btcbrl` → `assets.ticker` BTC; `ethbrl` → ETH.

Mercado Bitcoin v4 (fonte da D59), **não conferido** (F1): pelo formato documentado (vetores `t`, `o`, `h`, `l`, `c`, `v`), `t` → `price_date` e `c` → `reference_price`.

### 2.6 Tesouro Transparente → `fixed_income_prices` (PrecoTaxaTitulo) e `fixed_income_bonds`

| Campo | Coluna |
|---|---|
| `Tipo Titulo` | `fixed_income_types.name` |
| `Data Vencimento` | `fixed_income_bonds.maturity_date` (com o tipo, identifica `asset_id`) |
| `Data Base` | `fixed_income_prices.base_date` |
| `Taxa Compra Manha`, `Taxa Venda Manha` (em %) | `buy_rate`, `sell_rate`, divididos por 100 (fração 0–1) |
| `PU Compra Manha`, `PU Venda Manha` | `buy_price`, `sell_price` |
| `PU Base Manha` | não gravado |

### 2.7 Informe mensal de FII (CVM) → `fii_monthly_reports` (InformeMensalFII)

| Campo (arquivo) | Coluna |
|---|---|
| `CNPJ_Fundo_Classe` → `issuers.cnpj` | `issuer_id` |
| `Data_Referencia`, `Versao` | `reference_month`, `version` |
| `Patrimonio_Liquido` (complemento) | `net_worth` |
| `Cotas_Emitidas` (complemento) | `shares_outstanding` |
| `Total_Numero_Cotistas` (complemento) | `shareholders_count` |
| `Percentual_Dividend_Yield_Mes` (complemento; já em fração, ex.: 0.007052; é a rentabilidade efetiva menos a patrimonial do mês e pode ser negativo, D61) | `dividend_yield_month` |

### 2.8 Informe trimestral de FII (CVM) → `fii_quarterly_reports` e `fii_report_properties`

| Campo (arquivo) | Coluna |
|---|---|
| `CNPJ_Fundo_Classe` → `issuers.cnpj` (geral) | `fii_quarterly_reports.issuer_id` |
| `Data_Referencia`, `Versao` (geral) | `reference_date`, `version` |
| posição da linha no arquivo imovel, dentro do informe | `fii_report_properties.item_number` |
| `Nome_Imovel`, `Endereco` | `name`, `address` |
| `Classe` (Imóveis para renda acabados / renda em construção / venda acabados / venda em construção) | `property_class` (RENT_FINISHED, RENT_UNDER_CONSTRUCTION, SALE_FINISHED, SALE_UNDER_CONSTRUCTION) |
| `Area` | `area` |
| `Percentual_Vacancia` (só renda acabados), `Percentual_Inadimplencia`, `Percentual_Receitas_FII`, `Percentual_Locado` (só renda em construção) | `vacancy_rate`, `delinquency_rate`, `revenue_share`, `leased_rate` (já em fração, arredondados na 8ª casa pela coluna; "-" ou vazio → NULL) |
| `Area` igual a 0 ou "-" | NULL (CHECK `area > 0`); o endereço "-" é gravado como está |

### 2.9 IPE (CVM) → `corporate_filings` (Comunicado)

| Campo | Coluna |
|---|---|
| `CNPJ_Companhia` → `issuers.cnpj` | `issuer_id` |
| `Categoria`, `Assunto` | `category`, `subject` (≤ 500 caracteres; há assuntos com 4.652) |
| `Data_Referencia` | `reference_date` |
| `Data_Entrega` (só a data) | `delivered_at`, à 00:00 de Brasília |
| `Link_Download`, `Protocolo_Entrega` | `document_url`, `cvm_protocol` |
| `Tipo`, `Especie`, `Tipo_Apresentacao`, `Versao` | não gravados |

### 2.10 DFP e ITR (CVM) → `financial_statements` e `statement_lines`

| Campo (arquivo) | Coluna |
|---|---|
| `CNPJ_CIA` → `issuers.cnpj` (índice `{dfp,itr}_cia_aberta_AAAA.csv`) | `issuer_id`; `filing_type` = DFP ou ITR pelo arquivo |
| `DT_INI_EXERC` (DRE), `DT_REFER`, `VERSAO` (maior), `DT_RECEB` | `fiscal_year_start`, `period_end`, `version`, `filed_at` (00:00 de Brasília) |
| `QT_ACAO_ORDIN_CAP_INTEGR`, `QT_ACAO_PREF_CAP_INTEGR`, `QT_ACAO_ORDIN_TESOURO`, `QT_ACAO_PREF_TESOURO` (composicao_capital, mesma versão) | `common_shares`, `preferred_shares`, `treasury_common`, `treasury_preferred` (F12) |
| arquivo `_con_` / `_ind_` | `statement_lines.scope` = CONSOLIDATED / INDIVIDUAL |
| `CD_CONTA`, `DS_CONTA` | `account_code`, `account_description` |
| `VL_CONTA` × 1.000 quando `ESCALA_MOEDA` = MIL; só `ORDEM_EXERC` = ÚLTIMO | `value` (em reais) |

## 3. Respostas

### 3.1 Tickers distintos por classe no COTAHIST (pregão de 12/11/2026, mercado à vista, `TPMERC` 010)

| Classe | `CODBDI` | Tickers | Conferência com o Cadastro de Instrumentos |
|---|---|---|---|
| Ação | 02 (lote padrão), 07 (recuperação extrajudicial), 08 (recuperação judicial) | **336** = 315 + 7 + 14 | 325 SHARES + 11 UNIT. O `CODBDI` 02 tem 316 linhas; uma delas é o IBOV11 (INDEX, seção 3.2), fora da contagem |
| FII | 12 | **280** | 280 FUNDS |
| ETF | 14 | **244** no `CODBDI`, só **158** ETF | 60 ETF EQUITIES + 98 ETF FOREIGN INDEX; os outros 86 são 85 FUNDS (FIAGRO, FIDC, FIP, FI-Infra) e 1 SHARES (PSVM11). O `CODBDI` não separa ETF de outros fundos (F7) |
| BDR | 34 (DRN), 35 (DR1, DR2, DR3), 36 (DRE) | **562** = 429 + 8 + 125 | O `CODBDI` 35 tem 9 linhas: 8 BDR e 1 UNIT (PPLA11) |

Fora das quatro classes, no mercado à vista: 5 direitos (`CODBDI` 10), 2 fundos (`CODBDI` 13: IAAG11, BBGO11) e 8 bônus (`CODBDI` 22). Em outros mercados: 6.402 opções de compra e 6.442 de venda (78/070, 82/080), 81 opções de índice (74 e 75), 370 no fracionário (96/020) e 170 a termo (62/030).

### 3.2 O COTAHIST traz linha de índice?
**Sim, uma, mas ela não serve como fechamento do Ibovespa.** A linha `IBOV11` (`CODBDI` 02, `TPMERC` 010, `ESPECI` `IBO/`, ISIN `BRIBOVINDM18`; categoria INDEX no Cadastro) registra **negócios** com o índice (27 negócios em 12/11), não o índice calculado: em 12/11, `PREULT` = 170.843,00 com abertura, máxima e mínima iguais, enquanto a página da B3 dá 171.324,31 (diferença de 481,31 pontos, 0,28%). Em outros pregões há só 1 a 20 negócios. O Ibovespa diário (R3) continua vindo da página de índices.

Conferência da série da página: os saltos de 30/09 → 05/10 (+11%) e 23/10 → 26/10 (−13,9%) aparecem também no `IBOV11` do COTAHIST (02/10: 190.487; 05/10: 208.639; 15/10: 205.194; 23/10: 204.890; 26/10: 175.492) e na PETR4 (58,68 → 53,88 em 26/10). São dados da fonte, não erro de leitura.

### 3.3 O informe mensal de FII da CVM traz rendimento por cota e data-com?
**Não.** Nenhum dos três arquivos (geral, 37 colunas; complemento, 30; ativo_passivo, 52) tem valor por cota distribuído nem data-com. O que mais se aproxima:
- `Rendimentos_Distribuir` (ativo_passivo): total em R$ a pagar no fim do mês, no passivo. HGLG11 em 09/2026: R$ 53.364.083,37.
- `Percentual_Dividend_Yield_Mes` (complemento): fração do valor patrimonial. HGLG11 em 09/2026: 0,007052 × VP de R$ 165,48 ≈ R$ 1,167 por cota, uma aproximação sem data-com.

Quem traz os dois é o `listedCompaniesProxy` da B3, que também cobre FII: HGLG11, rendimento de out/2026 = R$ 1,17 por cota, data-com (`lastDatePrior`) 30/10/2026, pagamento 16/11/2026. A frase da D59 "Rendimentos de FII pelo informe mensal da CVM" precisa de correção (F8).

Linha B da D47 (segmento do FII): o arquivo geral tem `Mandato` e `Segmento_Atuacao`, mas o `Mandato` vem vazio no HGLG11 e no MXRF11, e o `Segmento_Atuacao` não bate com o rótulo da tela (HGLG11 "Multicategoria"; MXRF11 "Logística", em 08 e 09/2026). Sem conferência, não serve de fonte para "Tijolo · logística" / "Papel · recebíveis".

## 4. Linhas do seed (`database/sql/inserts.sql`, seção 2)

PF (12/11/2026):

| Tabela | Linhas | Origem |
|---|---|---|
| `index_values` (IBOV) | 13 pregões, de 26/10 a 12/11/2026 | arquivo 3 |
| `income_distributions` | 26: PETR4 (10: 2 dividendos, 8 JCP), BBDC4 (6 JCP), HGLG11 (10 rendimentos); 6 com pagamento depois de 12/11/2026 | arquivos 4a–4c |
| `crypto_prices` | 0 na PF (F1); 25 no P1-2 (abaixo) | — |

Validado em `carteira_dev` numa transação desfeita (`ROLLBACK`) e com pais temporários. Contagens 13 e 26; a segunda execução não muda nada; pai ausente falha com `not_null_violation`. Dependências da seção 1 (BD-1): `economic_indexes` IBOV e os ativos PETR4 (`BRPETRACNPR6`), BBDC4 (`BRBBDCACNPR8`) e HGLG11 (`BRHGLGCTF004`).

Segundo corte do P1 (P1-2, 13/11/2026), seções 2.3 a 2.11 (arquivos na seção 6.1):

| Tabela | Linhas | Origem |
|---|---|---|
| `crypto_prices` | 25: BTC e ETH de 03/11 a 12/11/2026 e os dias das operações de cripto do seed | candles da Foxbit |
| `quotes` | 97: os 49 ativos negociados de 1.6 nos pregões de 30/10 e 12/11/2026 (ACWX39 sem negócio em 12/11, só em 30/10); ELET3, renda fixa e cripto sem cotação | COTAHIST |
| `fixed_income_prices` | 50: os 10 títulos de 1.7 em 5 datas-base (03/02, 10/03, 05/11, 10/11 e 11/11/2026) | arquivo 6 |
| `fii_monthly_reports` | 16: os 8 FIIs em 08 e 09/2026 (XPML11 09/2026 com DY negativo, D61) | arquivo extra (complemento) |
| `fii_quarterly_reports` | 17: os 8 FIIs em 31/03 e 30/06/2026 e o FII Opportunity em 30/06/2026 | informe trimestral |
| `fii_report_properties` | 14, um recorte: HGLG11 (6 dos 37 de 30/06), KNRI11 (2 dos 18), MXRF11 (2, venda acabados) e Opportunity (um de cada classe). Os demais informes entram sem imóveis; o KNCR11 (papel) não tem nenhum na fonte | informe trimestral |
| `corporate_filings` | 14: o Fato Relevante e o Aviso aos Acionistas mais recentes de 2026 de PETR, VALE, ITUB, ITSA, BBDC, WEGE (só aviso), BBAS (só fato) e B3SA | IPE |
| `financial_statements` | 11: DFP 2025 de PETR, BBDC, WEGE, KLBN, BBAS, B3SA, SUZB e RENT; ITR 2T26 de PETR, WEGE e BBDC (F12) | DFP, ITR |
| `statement_lines` | 44: 4 por demonstração (ativo total individual e consolidado; receita e lucro consolidados) | DFP, ITR |
| `corporate_events` | 11: 5 desdobramentos, 2 grupamentos, 4 bonificações (F10, F15) | arquivos 4a–4c e `b3-empresas/supplement_*.json` |
| `indicators` | 15 definições (código, grupo, fórmula sobre os dados do ER, unidade); não vem de arquivo | definições usuais de análise fundamentalista |

Conferido num banco migrado do zero: seed 2× com as mesmas contagens, `seed-check.sql` e `db:test` passando.

Histórico (BD-4, D64, 26/11/2026), seções 2.12 e 2.13 (arquivos na seção 6.2), de 02/01/2025 ao último pregão do seed, 12/11/2026 (466 pregões: 250 em 2025 e 216 em 2026):

| Tabela | Linhas novas | Origem |
|---|---|---|
| `quotes` | 9.744 (9.786 no arquivo, menos as 42 de 30/10 e 12/11 que já estavam em 2.4, com os mesmos valores): 466 pregões de 21 ativos, sem buraco. Os 20 ativos da B3 das carteiras do seed (AAPL34, ABEV3, BBAS3, BBDC4, BOVA11, EGIE3, HGLG11, ITSA4, ITUB4, IVVB11, KNRI11, MSFT34, MXRF11, NVDC34, PETR4, RENT3, SMAL11, TAEE11, VALE3, WEGE3) e a VIVT3 do roteiro de demonstração. A MGLU3 do roteiro não está no seed (vem do K5). `FATCOT` = 1 em todas as linhas; ISIN igual ao do seed | COTAHIST anual 2025 e 2026 |
| `index_values` (CDI) | 468: todo pregão e 24/12 e 31/12/2025 (dia útil bancário sem pregão); % ao dia, como o SGS publica | SGS 12 |
| `index_values` (IPCA) | 22: 01/2025 a 10/2026 (o de 11/2026 sai em dezembro); % no mês, `reference_date` no dia 1º | SGS 433 |
| `index_values` (IBOV) | 453: 250 de 2025 e 203 de 2026 (216 no arquivo, menos as 13 de 26/10 a 12/11 de 2.1, com os mesmos valores); todo pregão do período | `IBOV_2025.csv` (seção 6.2) e arquivo 3 |

Conferido num banco migrado do zero: seed 2× com as mesmas contagens e os mesmos valores, `seed-check.sql` (seção 10: cada ativo em todo pregão, calendário igual ao do IBOV, CDI em todo pregão, IPCA em todo mês) e `db:test` passando.

## 5. Achados e prompts de correção

| ID | Achado | Para quem |
|---|---|---|
| F1 | API v4 do Mercado Bitcoin bloqueada pelo Cloudflare para esta rede (403 em `candles`, `tickers` e `symbols`, também com UA de cliente; a v3 em `www.mercadobitcoin.net/api` respondeu 521). Não houve tentativa de contornar o bloqueio. O usuário confirmou o bloqueio também no navegador (13/11/2026) | **Decidido (13/11/2026):** `crypto_prices` vem dos candles diários da API pública da Foxbit (seções 2.5 e 6), mesma fonte do catálogo de cripto (D60c) |
| F2 | `amount_per_share` é `NUMERIC(20,8)` e a B3 publica `rate` com 11 casas; 5 linhas do BBDC4 têm 9 casas significativas e foram arredondadas na 8ª. Erro ≤ 5 × 10⁻⁹ por cota (R$ 0,005 por milhão de cotas). `received_income` não é afetado (valor informado pela corretora, D11) | **Decidido (D60):** aceito; continua `NUMERIC(20,8)`, sem migration |
| F3 | "RENDIMENTO" em ação (PETR3/PETR4: 0,01649003 e 0,02038398 em 2026, correção de proventos declarados) não tem valor em `income_type` | **Decidido (D60):** fica fora do seed e de `income_type` |
| F4 | `stockDividends` traz "CIS RED CAP" (cisão com redução de capital), sem valor em `corporate_event_type` | registrar; fora do S1 (D29) |
| F5 | Cadastro de Instrumentos baixado às 21:42 do mesmo dia veio "Parcial"; o de 30/10 em `data/raw/b3-instrumentos/` é "Final" | backend (K5) |
| F9 | O `InstrumentsConsolidatedFile` vem em Latin-1 (ISO-8859-1). O K5 tem de converter para UTF-8 antes de procurar o emissor pelo nome (`CrpnNm`); lido como UTF-8, nome com acento (ex.: "KINEA RENDA IMOBILIÁRIA…", "ISHARES IBOVESPA FUNDO DE ÍNDICE") não casa com o do seed e o emissor é duplicado | backend (K5) |
| F6 | Rodapé da página do IBOV: as duas linhas se chamam "MÍNIMO", e a segunda traz os máximos | backend (S2) |
| F7 | FUNDS no Cadastro mistura FII com FIAGRO, FIDC, FIP e FI-Infra, e o `CODBDI` 14 mistura ETF com esses fundos | backend (K5) |
| F8 | D59 (proposta) atribui rendimentos de FII ao informe mensal da CVM; o dado está no `listedCompaniesProxy` | usuário (aprovação da D59) |
| F10 | O exemplo da seção 2.4 lia o `factor` do desdobramento como proporção (100 → 1:100). É % de ações novas, como na bonificação: PETR 2008 (100) = 1:2, KLBN 2014 (400) = 1:5, HGLG 2018 (900) = 1:10. O grupamento é a fração (0,01 → 100:1). Seção 2.4 corrigida | backend (S2, ingestão de eventos) |
| F11 | O informe mensal de FII traz `Percentual_Dividend_Yield_Mes` negativo (XPML11 09/2026: −0,001103; 540 linhas de 143 fundos em 2026). O campo é a rentabilidade efetiva menos a patrimonial do mês (XPML11 09/2026: −0,000897 − 0,000206), não proventos ÷ preço; o mesmo informe traz "rendimentos a distribuir" negativo (−R$ 3.043.777), sinal de estorno, ainda na versão 1 | **Decidido (D61, 13/11/2026):** guardar como a CVM publica; CHECK `>= 0` removido (migration `20261113000000_d61_fii_dy_sign`); a linha entrou no seed |
| F12 | A composição do capital da DFP/ITR não traz a escala: Vale, Itaú, Itaúsa e Ambev informam a quantidade de ações em milhares (Vale: 4.539.007), as demais em unidades. Ficaram fora do seed | backend (S3: ler a escala no formulário ou conferir com o Cadastro da B3) |
| F13 | O Figma mostra o Tesouro IPCA+ 2035 com PM de R$ 3.846,15; o PU de mercado na época era ~R$ 2.400 (2.5). E o custo total de R$ 16.151,27 da massa das telas 3 e 4 só fecha com a soma exata (como a API faz) se o título custou R$ 2.000,00: o seed usa preço unitário 2000 ÷ 0,52 = 3846,15384615 | **Decidido (D62b, 13/11/2026):** mantido; o P2 não compara preço de compra com `fixed_income_prices` |
| F14 | A LC 224/2025 elevou o IRRF sobre JCP de 15% para 17,5% desde 01/01/2026 (Lei 9.249/1995, art. 9º, § 2º). `received_income.withheld_tax` do seed usa 17,5% (todos os JCP recebidos foram aprovados em 2026); JCP declarado em 2025 e pago em 2026 (PETR4 e BBDC4 de dez./2025) e JCP mensal do BBDC4 aprovado em 2025 ficaram sem recebimento no seed | backend (S6) e `memoria-calculo.md` (R18) |
| F15 | O `listedCompaniesProxy` não traz o custo atribuído da bonificação (`bonus_unit_cost`, obrigatório). O seed usa o valor do documento da companhia (BBDC 2022, ITSA 2025, ITUB 2025); a bonificação da KLBN 2025 ficou fora (custo da unit só em fonte secundária) | backend (S2: registro manual do custo, D29) |
| F16 | O informe mensal de FII traz `Cotas_Emitidas` fracionário (VISC11: 28828640.0000073); `shares_outstanding` é inteiro. O seed grava o inteiro mais próximo, com o original em comentário | backend (S8) |
| F17 | Preços das operações da massa fictícia fora da faixa do pregão: 54 das 58 operações em ativos da B3 com cotação no dia têm `unit_price` fora de `low`–`high`, e a compra de PETR4 de 14/03/2026 é num sábado. Lista da "Longo prazo" e efeito no K7 na seção 6.2 | **Decidido (26/11/2026):** operações sem mudança (BK-3 e E2E). **Regra da usuária (27/11/2026):** executar fora da faixa do pregão é normal; a operação vale pelo preço executado; na compra, a rentabilidade do dia é (fechamento − preço executado) ÷ preço executado (compra a 10 com fechamento a 12 = +20% no dia); na venda, o preço executado é o valor de saída (RN06). Nota na seção 6.2. **Refinamento (28/11/2026):** o retorno do dia inclui os custos; a compra entra pelo preço executado mais os custos e a venda sai pelo valor líquido; o exemplo de +20% vale sem custos |

```
F1 — OBSOLETO desde 13/11/2026 (bloqueio confirmado também no navegador; preço de cripto pela Foxbit, seção 2.5). Mantido como registro.
Agente: banco de dados. Tarefa PF (pendência).
Problema: a API v4 do Mercado Bitcoin respondeu 403 do Cloudflare ("Sorry, you have been blocked") em 12/11/2026 na rede de desenvolvimento.
Faça: baixe de outra rede (casa, 4G, universidade) e sem contornar bloqueio
https://api.mercadobitcoin.net/api/v4/candles?symbol=BTC-BRL&resolution=1d&from=<epoch>&to=<epoch>
para data/raw/fontes-poc/MB_candles_BTC-BRL_1d.json; registre URL, hora, SHA-256 e registros na seção 1 de database/docs/fontes-poc.md; confira o mapeamento da seção 2.5; acrescente ≥ 10 linhas de crypto_prices na seção 2.3 do inserts.sql, com fonte em comentário.
Se o bloqueio persistir em outra rede: leve ao usuário a escolha de outra fonte para a D44, antes de qualquer dado.
Não faça: trocar de User-Agent, usar proxy ou automatizar navegador para passar pelo bloqueio.
```

```
F2/F3 — Decisão do usuário (registrar no contexto-projeto.md, junto da aprovação da D59).
F2: manter amount_per_share em NUMERIC(20,8) e registrar o arredondamento na 8ª casa como aceito (recomendado: impacto ≤ R$ 0,005 por milhão de cotas; mantém o padrão de valores unitários), ou ampliar para NUMERIC(20,11) com migration.
F3: o "RENDIMENTO" de ação fica fora (recomendado até a regra de IR ser validada na legislação, como na D44) ou entra como novo valor de income_type (migration + memoria-calculo.md).
Depois da decisão, o agente de banco aplica e atualiza glossario.md, mapeamento.md e os testes de restrição.
```

```
F5/F7 — Agente: backend. Tarefa K5 (carga do catálogo).
1. Leia a primeira linha do InstrumentsConsolidatedFile e só carregue arquivo com "Status do Arquivo: Final"; com "Parcial", falhe com mensagem clara (sem carga parcial).
2. type de assets: SHARES/UNIT → STOCK; ETF EQUITIES/ETF FOREIGN INDEX → ETF; BDR → BDR; FUNDS → FII só quando o ticker estiver no CODBDI 12 do COTAHIST do mesmo dia (ou no cadastro de FII da CVM pelo ISIN); os demais FUNDS (FIAGRO, FIDC, FIP, FI-Infra) ficam fora do catálogo.
3. Teste com os números da PF (12/11/2026): 280 FII, 158 ETF, 562 BDR.
Referência: database/docs/fontes-poc.md, seções 2.2 e 3.1.
```

```
F6 — Agente: backend. Tarefa S2 (ingestão do IBOV).
O CSV de GetDownloadPortfolioDay vem em base64 e tem 2 linhas de rodapé com o mesmo rótulo "MÍNIMO" (a segunda traz os máximos). Leia só as linhas cujo primeiro campo é o dia (1–31), mapeie a coluna pelo mês e descarte o rodapé. Teste com data/raw/fontes-poc/IBOV_2026.csv: 216 fechamentos, 12/11/2026 = 171.324,31.
```

```
F8 — Usuário, na aprovação da D59.
Trocar "Rendimentos de FII pelo informe mensal da CVM" por "Rendimentos de FII pelo listedCompaniesProxy da B3 (valor por cota e data-com); o informe mensal da CVM alimenta PL, cotistas e DY (fii_monthly_reports)".
```

## 6. Fontes do catálogo do seed (BD-1, seção 1 do `inserts.sql`)

Baixadas em 12/11/2026 para `data/raw/` (fora do Git). Horários em BRT.

| Arquivo | URL exata | Download | SHA-256 | Registros | Alimenta |
|---|---|---|---|---|---|
| `b3-setorial/ClassifSetorial_20261112.xlsx` | `https://sistemaswebb3-listados.b3.com.br/listedCompaniesProxy/CompanyCall/GetDownloadIndustryClassification/eyJsYW5ndWFnZSI6InB0LWJyIn0=` (base64 de `{"language":"pt-br"}`; é o botão "Download" da página "Classificação setorial" da B3) | 12/11/2026 22:56 | `342a9966b1cafe0ee226de66b398a9288c5ad9ba93c40cbc2d2bc3354ba454aa` | 1 planilha, 366 linhas (setor, subsetor, segmento, nome de pregão, código, segmento de listagem) | `sectors` (3 níveis) e `issuers.sector_id` pelo código de 4 letras (`Asst` do Cadastro) |
| `cvm-cia/cad_cia_aberta.csv` | `https://dados.cvm.gov.br/dados/CIA_ABERTA/CAD/DADOS/cad_cia_aberta.csv` | 12/11/2026 22:55 | `ac6c4ea8dc95cec62dd322c4842304238a6e6869ab1f9c5a4f7c2bc2251bfd07` | 2.680 companhias | `issuers.cnpj` e `issuers.cvm_code` das companhias (situação ATIVO, casadas pelo nome com o `CrpnNm` do Cadastro; a CVM grafa "BANCO" e a B3 "BCO" em Bradesco, Banco do Brasil e Santander, conferidos à mão) |
| `cvm-intermed/cad_intermed.zip` | `https://dados.cvm.gov.br/dados/INTERMED/CAD/DADOS/cad_intermed.zip` | 12/11/2026 22:41 | `62f3642c539e5f41238c6ecc6678a3658e15df17304f09272a0e98ea4d4b3b53` | 2.354 intermediários (`cad_intermed.csv`) | `brokers.cnpj` (situação "EM FUNCIONAMENTO NORMAL"); a Rico CTVM consta como cancelada por incorporação em 04/10/2018 |
| `b3-cotahist/COTAHIST_D02012025.ZIP` | `https://bvmf.bmfbovespa.com.br/InstDados/SerHist/COTAHIST_D02012025.ZIP` | 12/11/2026 22:57 | `def09b58768bf69c570a8dbbf7752c9c834abbb75f996fb8ad040912b706e01e` | pregão de 02/01/2025 | ticker, ISIN (`BRELETACNOR6`) e espécie da ELET3, ativo fora de negociação (`is_active = false`) |
| `cripto/foxbit_markets.json` | `https://api.foxbit.com.br/rest/v3/markets` | 12/11/2026 22:57 | `a181934fa40a6ee0a04207548f8d52a9ed6d93153edebe3f5c7f1c57c0f94188` | 132 mercados, 127 pares de cripto em BRL | `assets.ticker` (símbolo) e `crypto_assets.name` das 12 criptos (D60; o Mercado Bitcoin continua bloqueado, F1) |
| `cripto/foxbit_currencies.json` | `https://api.foxbit.com.br/rest/v3/currencies` | 12/11/2026 22:57 | `9e73641b803e9a213b5932852bffb1f22fcfd603e8a05b2824d8a5d52025b820` | moedas da Foxbit | conferência dos nomes (não alimenta coluna) |

Também usados, já baixados antes: Cadastro de Instrumentos de 30/10/2026 (`data/raw/b3-instrumentos/`, "Final"; ticker, ISIN, categoria, especificação e nome do emissor), informe mensal de FII da CVM de 2026 (arquivo extra da seção 1; CNPJ dos FIIs), registro de fundos da CVM (`data/raw/cvm-fundos/registro_fundo_classe/registro_fundo.csv`; CNPJ dos ETFs) e o CSV do Tesouro (arquivo 6; tipos e títulos).

A planilha antiga `ClassifSetorial.zip` (`https://bvmf.bmfbovespa.com.br/InstDados/InformacoesEmpresas/ClassifSetorial.zip`) ainda está publicada, mas é de 15/09/2022 e não foi usada.

### 6.1 Fontes do segundo corte (P1-2, seções 2.3 a 2.10 do `inserts.sql`)

Baixadas em 13/11/2026 para `data/raw/` (fora do Git), cada uma na própria pasta. Horários em BRT.

| Arquivo | URL exata | Download | SHA-256 | Registros | Alimenta |
|---|---|---|---|---|---|
| `foxbit-candles/btcbrl_1d.json` | `https://api.foxbit.com.br/rest/v3/markets/btcbrl/candlesticks?interval=1d&start_time=2026-01-01T00:00:00.000Z&end_time=2026-11-13T00:00:00.000Z&limit=500` | 13/11/2026 08:52 | `00e705271826ab4a914a71c536e6125fcd2d86cfdf9d4e0c66710d033d69ba4b` | 317 candles diários (01/01 a 13/11/2026, UTC) | `crypto_prices` do BTC (decisão de 13/11, F1) |
| `foxbit-candles/ethbrl_1d.json` | mesma URL com `ethbrl` | 13/11/2026 08:52 | `100db70af2b08ef9fc39479fa39a7612992a977a194f4ba763e2d64fdc16271a` | 317 candles diários | `crypto_prices` do ETH |
| `b3-cotahist/COTAHIST_D30102026.ZIP` | `https://bvmf.bmfbovespa.com.br/InstDados/SerHist/COTAHIST_D30102026.ZIP` | 31/10/2026 09:56 (já no repositório local) | ZIP `8f88503d4106f3010b2ba37ba9e26cd322e7564197ac8d78caa487301c9842f6`; TXT `a115a3eb5e8f215df33c7d397ffe6d566dcf3eadc0c6e63a4ab103ccb62b9323` | pregão de 30/10/2026 | `quotes` de 30/10 (com o arquivo 1 para 12/11) |
| `cvm-fii-trim/inf_trimestral_fii_2026.zip` | `https://dados.cvm.gov.br/dados/FII/DOC/INF_TRIMESTRAL/DADOS/inf_trimestral_fii_2026.zip` | 13/11/2026 08:52 | `deb46b0607fef5ae1a3da22cc925552a1e9cefbcafb684d8dcb76cf91e6e53f5` | 16 CSV; geral com 2.760 informes, imovel com 11.410 itens | `fii_quarterly_reports`, `fii_report_properties` |
| `cvm-ipe/ipe_cia_aberta_2026.zip` | `https://dados.cvm.gov.br/dados/CIA_ABERTA/DOC/IPE/DADOS/ipe_cia_aberta_2026.zip` | 13/11/2026 08:52 | `498337a805a0efb1f5856a79fa74c9507141b0b932ddf81f19a627dc46e5279e` | 39.173 documentos | `corporate_filings` |
| `cvm-dfp/dfp_cia_aberta_2025.zip` | `https://dados.cvm.gov.br/dados/CIA_ABERTA/DOC/DFP/DADOS/dfp_cia_aberta_2025.zip` | 13/11/2026 08:52 | `a0aaf1ed8be9f7a644d1ec7eb6c17f2d0860f40416c0e3151c2c690329eeb343` | 761 entregas (índice); BPA, BPP, DRE e composição do capital | `financial_statements`, `statement_lines` (DFP 2025) |
| `cvm-itr/itr_cia_aberta_2026.zip` | `https://dados.cvm.gov.br/dados/CIA_ABERTA/DOC/ITR/DADOS/itr_cia_aberta_2026.zip` | 13/11/2026 08:58 | `115227a5d0872e23a532c0f17c17683f7218ac225013eea2901844a92b3fe4a9` | 1.498 entregas (índice), de 31/03 a 30/09/2026 | `financial_statements`, `statement_lines` (ITR 2T26) |
| `b3-empresas/supplement_{BBAS,ITSA,ITUB,KLBN}.json` | `https://sistemaswebb3-listados.b3.com.br/listedCompaniesProxy/CompanyCall/GetListedSupplementCompany/<base64>`, com o base64 de `{"issuingCompany":"<código>","language":"pt-br"}` (o mesmo endpoint dos arquivos 4a–4c) | 12/11/2026 22:40 | BBAS `6dd58623893be3c5b3bbde815c1c71022e33217f6d1f76e9776fb6d75bf5b4ff`; ITSA `3fe45778c1e45be344d9062250198fb0d2105050c322ac8988f91dc12d8e4ede`; ITUB `3c561a6b1540b54b4570f546e7e6203a26f00132ad998f4c67684a3c647e100c`; KLBN `3e2299699d92d9906493bd625b87e6dff815072485c475995d481d972506be2f` | 1 emissor cada | `corporate_events` (`stockDividends`) de BBAS3, ITSA4, ITUB4 e KLBN11 |

Também usados, já baixados antes: informe mensal de FII de 2026 (arquivo extra da seção 1; `fii_monthly_reports`), CSV do Tesouro (arquivo 6; `fixed_income_prices`), `listedCompaniesProxy` (arquivos 4a–4c) e `b3-empresas/supplement_{BBAS,ITSA,ITUB,KLBN}.json` (`corporate_events`), Cadastro de Instrumentos de 30/10/2026 (nome do emissor do FII Opportunity, `FTCE11`). Custo atribuído das bonificações (F15): edital da AGE do Bradesco de 10/03/2022 (R$ 4,128165265), aviso aos acionistas da Itaúsa de 15/12/2025 (R$ 11,370033972) e fato relevante do Itaú Unibanco de 18/12/2025 (R$ 40,00).

### 6.2 Fontes do histórico (BD-4, seções 2.12 e 2.13 do `inserts.sql`)

Em `data/raw/` (fora do Git), cada fonte na própria pasta. Horários em BRT.

| Arquivo | URL exata | Download | SHA-256 | Registros | Alimenta |
|---|---|---|---|---|---|
| `b3-cotahist/COTAHIST_A2025.ZIP` (contém `COTAHIST_A2025.TXT`) | `https://bvmf.bmfbovespa.com.br/InstDados/SerHist/COTAHIST_A2025.ZIP` | 25/11/2026 16:43 | ZIP `6cc0ad851c8f605ca30418acac48be81f1767f6ed05b4f563772d06ae448047d`; TXT `0af1d21672d799dd1d7fa67fd001e84f1d22203a33a17ebdbe2b5f322ff0b044` | 3.174.698 registros tipo 01 (o trailer confirma); pregões de 02/01 a 30/12/2025 | `quotes` de 2025 |
| `b3-cotahist/COTAHIST_A2026.ZIP` (contém `COTAHIST_A2026.TXT`) | `https://bvmf.bmfbovespa.com.br/InstDados/SerHist/COTAHIST_A2026.ZIP` | 25/11/2026 16:43 | ZIP `fa0f17f0e097e6cd993321ee39b7c367f7d96af183146bdf60c4807c94a8e514`; TXT `2afeef5a6fe392439689634b511671c6eb9fb2d87bdd6c260dd2d2594ef6e839` | 3.596.865 registros tipo 01 (o trailer confirma); pregões de 02/01 a 24/11/2026 (o seed usa até 12/11) | `quotes` de 2026 |
| `bcb-sgs/sgs12_CDI_20250102_20261112.json` | `https://api.bcb.gov.br/dados/serie/bcdata.sgs.12/dados?formato=json&dataInicial=02/01/2025&dataFinal=12/11/2026` | 26/11/2026 22:19 | `4cc8224f9a2ff12403c52a1c56f4973a2b7638f967ec1ea050ca379a864ad6d8` | 468 dias úteis (`data` dd/mm/aaaa, `valor` em % ao dia) | `index_values` do CDI |
| `bcb-sgs/sgs433_IPCA_20250101_20261112.json` | `https://api.bcb.gov.br/dados/serie/bcdata.sgs.433/dados?formato=json&dataInicial=01/01/2025&dataFinal=12/11/2026` | 26/11/2026 22:19 | `a72510989195867d1cd67db42c9b777cc892d8eadb3caa194ce44ffbe6119df7` | 22 meses, 01/2025 a 10/2026 (`valor` em % no mês) | `index_values` do IPCA |
| `b3-indices/IBOV_2025.csv` (resposta em base64 ao lado, `IBOV_2025.base64`, decodificada antes de gravar) | `https://sistemaswebb3-listados.b3.com.br/indexStatisticsProxy/IndexCall/GetDownloadPortfolioDay/eyJpbmRleCI6IklCT1YiLCJsYW5ndWFnZSI6InB0LWJyIiwieWVhciI6IjIwMjUifQ==` (base64 de `{"index":"IBOV","language":"pt-br","year":"2025"}`; autorizado pela usuária em 26/11/2026) | 26/11/2026 22:49 | `4a1388484f66b2418b4a4e6d2b9a5c1812eb25ae47624651dc2dd3e8357ff270` | 36 linhas: 31 dias × 12 meses, com 250 fechamentos de 02/01 a 30/12/2025 (os mesmos dias do COTAHIST), mais 2 linhas de rodapé (mínimo e máximo do mês, F6) | `index_values` do IBOV de 2025 |

Também usado, já baixado antes: `IBOV_2026.csv` (arquivo 3), para o IBOV de 02/01 a 12/11/2026.

O endpoint do IBOV (`GetDownloadPortfolioDay`, o botão "Download" da página de dados históricos do índice, o mesmo da PF) foi **autorizado pela usuária em 26/11/2026** para o ano de 2025; o arquivo foi baixado na sessão principal com essa autorização. Não é endpoint novo do sistema (D59b).

Eventos marcados no campo `ESPECI` do COTAHIST (sufixo depois da espécie) para esses ativos na janela: `EB` na EGIE3 (27/11/2025, abertura 28,6% abaixo do fechamento anterior), ITUB4 (18/03/2025, −8,6%; e 26/12/2025, a bonificação de 2.10), ITSA4 (22/12/2025; a bonificação de 2.10 tem ex_date 19/12) e RENT3 (05/01/2026); `EBG` e `EX` na VIVT3 (desdobramento: abertura de 15/04/2025 igual à metade do fechamento anterior). Sem marca, mas com abertura muito abaixo do fechamento anterior em 26/10/2026 (o dia em que o IBOV caiu 13,9%, seção 3.2): RENT3 (exatamente a metade), SMAL11 (exatamente 70%), BBAS3 (exatamente 2/3) e BBDC4 (−26%). Nenhum deles está no `listedCompaniesProxy` baixado (só as bonificações de ITSA4 e ITUB4 de 12/2025, já em 2.10); o COTAHIST não é ajustado (D64b). Posições do seed que atravessam uma dessas datas: só BBDC4 ("Dividendos", demo@carteirab3.dev, 200) e SMAL11 ("Aposentadoria", henrique.costa@example.com, 200), em 26/10/2026.

**Aviso para o K7 (decisão da usuária, 26/11/2026):** as posições de BBDC4 ("Dividendos", demo@carteirab3.dev, 200) e SMAL11 ("Aposentadoria", henrique.costa@example.com, 200) atravessam as quedas sem marca de 26/10/2026. O seed não muda: os fechamentos são os do COTAHIST, sem evento registrado na fonte, e entram no valor de mercado e na rentabilidade como variação de preço (sem o E1, D64b).

### 6.3 Segmento dos FIIs (D67, seção 1.2 e 1.3 do `inserts.sql`)

Em `data/raw/cvm-fii/` (fora do Git), baixados em 31/10/2026; referência até 09/2026.

| Arquivo | URL exata | SHA-256 | Registros (geral = ativo_passivo) | Alimenta |
|---|---|---|---|---|
| `inf_mensal_fii_2024.zip` | `https://dados.cvm.gov.br/dados/FII/DOC/INF_MENSAL/DADOS/inf_mensal_fii_2024.zip` | `6a21788059b1dd8425d4d4b25d26a80409206004516a7a948d7277c6150dac7d` | 11.976 | `issuers.sector_id` dos FIIs (segmento-folha sob "Fundos Imobiliários") |
| `inf_mensal_fii_2025.zip` | mesma URL com `2025` | `d43b27fb6e027abe0036ddca4872f85da57517025aa07f2c82870b35429ef296` | 13.678 | idem |
| `inf_mensal_fii_2026.zip` | mesma URL com `2026` | `242a3dbb57f1da78be2e2eb29b7447d6515317735f1fa4403acbb52a85cef7f0` | 11.735 | idem |

Gerado por `node database/scripts/fii-segments.mjs <CNPJs> data/raw/cvm-fii/inf_mensal_fii_{2024,2025,2026}` (regra e colunas no comentário da seção 1.3 do `inserts.sql`); o arquivo extra da seção 1 (12/11/2026) dá o mesmo resultado. O informe mais recente dos 9 FIIs do seed é o de 09/2026. `Segmento_Atuacao` desde 08/2025 (layout da CVM 175): Multicategoria, Outros, Logística, Shoppings, Residencial, Escritórios, Hospital, Hotel, Varejo, Educacional, Lajes Corporativas, Híbrido e vazio; até 07/2025 havia também "Títulos e Val. Mob.", que a D67 manda para Híbrido quando a composição não decide. Resultado: Papel 2 (MXRF11, KNCR11; composição), Shoppings 2 (XPML11, VISC11; segmento declarado), Logística 2 (HGLG11, BTLG11) e Varejo 1 (HGRU11), os três pela correção manual da D67d (tabela `MANUAL` do script), Híbrido 2 (KNRI11, FTCE11).

## 7. Classes de ação fora de `share_class` (BD-3, D64)

Arquivo: `data/raw/b3-instrumentos/InstrumentsConsolidatedFile_20261030.csv` ("Status do Arquivo: Final", 89.059 linhas, SHA-256 `74948058ca4a26d9890a86e9cb6f82688c367f32cc57daebeba96c77a9f83f31`), lido pelo parser do K5 na versão do PR #45, antes da mudança do BD-3 (`backend/src/modules/ingestion/domain/instruments-file.ts`), com o COTAHIST de 30/10 para os FIIs.

### 7.1 As 497 rejeições do K5

| Motivo | Linhas |
|---|---|
| `DIA LIVR`: `TAXA0L`, `TAXA16`…`TAXA365` e `TAXA16L`…`TAXA99L`, "TAXA DE FINANCIAMENTO" (categoria SHARES, `PricFctr` 1), não são ações | 435 |
| Classe de ação fora do domínio (tabela 7.2) | 44 |
| Ticker fora do formato B3 (`^[A-Z0-9]{4}[0-9]{1,2}$`): 15 ações com sufixo `B`, 14 delas do balcão organizado (`MB`) (ex.: `EQMA3B`, `ORNA4B`) e 3 BDR (`O2RI`, `VC99`, `Z9HH`) | 18 |
| **Total** | **497** |

As "62 rejeitadas por classe" do PR #45 são 497 − 435 = 44 + 18: o número junta as de classe com as de formato do ticker.

### 7.2 Linhas SHARES com classe fora do domínio (primeiro token de `SpcfctnCd`)

| Classe no arquivo | Linhas | Tickers | Decisão |
|---|---|---|---|
| PNA\* | 9 | BCEE5, CNRT5, COCN5, ESSE5, FGRT5, GPLA5, HOAM5, KALS5, MTNR5 | PNA (já existe) |
| PNB\* | 8 | DTEN6, FAEL6, HOAM6, MTAL6, NODA6, SANY6, SDRM6, STAL6 | PNB (já existe) |
| PNC | 5 | AXIA7, EQPA7, AXIA17G, AXIA19G, AXIA21G | PNC (novo) |
| PNC\* | 5 | CPCH7, CPNO7, FAEL7, MTNR7, SVPH7 | PNC (novo) |
| PND\* | 1 | RIBC8 | PND (novo) |
| PNV | 1 | DANA11 | PNV (novo) |
| PRA | 1 | OBTC11 | PRA (novo) |
| PRB | 6 | PCEM11, PCEM13, PCEM14, PCEM15, PCEM16, PCEM17 | PRB (novo) |
| CPA | 6 | CTBA11B, MCRJ11B, PMSP11B, PMSP12B, PMSP13B, PMSP14B | fora do catálogo |
| REC | 1 | MGRI15 | fora do catálogo |
| TPR | 1 | PSVM11 | fora do catálogo |
| **Total** | **44** | | 36 entram, 8 ficam fora |

Das 36 que entram, 33 gravam: AXIA17G, AXIA19G e AXIA21G têm o sufixo `G` e continuam rejeitadas pelo formato do ticker (no K5 e no CHECK `assets_ticker_check`). Simulado com o parser do K5 aceitando as classes novas e tirando o "\*": 2.261 → 2.294 entradas; rejeitadas = 435 `DIA` + 8 (CPA, REC, TPR) + 21 de ticker; com a decisão (1) abaixo, só as 21 de ticker. O Cadastro de 12/11 (`fontes-poc/`, "Parcial") tem as mesmas classes (PNC com 2 linhas sem "\*").

### 7.3 Significado dos códigos e fontes

| Código | Significado | Fonte |
|---|---|---|
| PNC, PND | Preferencial nominativa classe C, D | [EN] p. 6; [PT] p. 9; [MPO] p. 135 |
| PNV | Preferencial nominativa com direito a voto | [EN] p. 7 |
| PRA, PRB | Preferencial nominativa classe A, B resgatável | [EN] p. 7 |
| "\*" depois da classe | Cotação por lote de mil, mesma classe (os 23 papéis SHARES com "\*" colado na classe têm `PricFctr` = 1000) | [LEG] |
| P, MB, NM, N1, N2, ATZ, ED, EJ… | Sufixos de direitos diferenciados, balcão organizado, segmento de governança e situação: não são classe | [LEG]; [EN] |
| CPA | CEPAC, Certificado de Potencial Adicional de Construção (título de prefeitura negociado no balcão) | [PT] p. 8 |
| REC | Recibo de subscrição | [EN] p. 7 |
| TPR | Título perpétuo com remuneração por royalties | [EN] p. 7 |

- [EN] B3, "File Layout – Historical Quotations (COTAHIST.AAAA.TXT)", 17/04/2017 rev. 01, "ESPECI TABLE", p. 6–7: `https://www.b3.com.br/data/files/65/50/AD/26/29C8B51095EE46B5790D8AA8/HistoricalQuotations_B3.pdf`
- [PT] B3, "Layout do Arquivo – Cotações Históricas", v2.0 de 05/10/2020, "TABELA DE ESPECI", p. 8–9 (termina em PNE; incompleta): `https://www.b3.com.br/data/files/33/67/B9/50/D84057102C784E47AC094EA8/SeriesHistoricas_Layout.pdf`
- [LEG] Legenda da página "Empresas listadas" da B3 (`"(*) Cotação por lote de mil"`, `(MB) Cia. Balcão Org. Tradicional`, NM, N1, N2): `https://sistemaswebb3-listados.b3.com.br/listedCompaniesPage/assets/i18n/pt-br.json`
- [MPO] B3, Manual de Procedimentos Operacionais de Negociação, 01/07/2026, p. 135: `https://www.b3.com.br/data/files/0D/83/A3/5C/C7D1F910ADC36BE9AC094EA8/MPO%20de%20Negociacao%20da%20B3.pdf`
- [GLOS] B3, Glossário do InstrumentsConsolidatedFile, 02/02/2024, campo 47 `SpcfctnCd` (não traz a tabela de códigos): `https://b3.com.br/data/files/52/74/1E/14/4BA6D8103152D4C8AC094EA8/Glossario%20InstrumentsConsolidatedFile%202024.pdf`

Decisões do usuário (25/11/2026, nota do BD-3 na D64): (1) entram só as classes de ação; CPA, REC, TPR e as linhas `DIA LIVR` (`TAXA*`) ficam fora do catálogo, e o K5 passa a ignorá-las sem contar como rejeição (mudança do parser feita no próprio BD-3: `instruments-file.ts` e testes); (2) o formato do ticker não muda (`^[A-Z0-9]{4}[0-9]{1,2}$`): AXIA17G, AXIA19G, AXIA21G, as 15 ações com sufixo B (14 do balcão organizado) e os 3 BDR seguem rejeitados por formato, e o balcão organizado fica para o S2. Com o parser novo, o Cadastro de 30/10 dá +33 ações, zero rejeição por classe e 21 rejeições por formato do ticker.

Operações do seed fora da faixa do pregão (achado F17): 54 das 58 operações em ativos da B3 com cotação no dia têm `unit_price` fora do intervalo `low`–`high` do pregão (massa fictícia do handoff; mais uma, PETR4 em 14/03/2026, é num sábado, sem pregão). As operações não mudam (decisão da usuária; o BK-3 e o E2E conferem custo e lucro). Na "Longo prazo" (demo@carteirab3.dev), 7 das 9 operações em ativos da B3:

| Ativo | Operação | Data | Preço | Faixa do pregão |
|---|---|---|---|---|
| WEGE3 | compra | 05/01/2026 | 36,00 | 48,05–48,86 |
| MXRF11 | compra | 08/01/2026 | 10,10 | 9,50–9,54 |
| ITSA4 | compra | 20/01/2026 | 9,85 | 11,87–12,13 |
| WEGE3 | venda | 10/02/2026 | 46,55 | 52,02–53,98 |
| MXRF11 | venda | 22/05/2026 | 9,88 | 9,89–9,92 |
| PETR4 | venda | 02/06/2026 | 38,00 | 41,44–41,98 |
| BOVA11 | compra | 28/10/2026 | 118,30 | 167,16–172,11 |

A compra de PETR4 de 05/01/2026 (29,95) está dentro da faixa (29,73–30,77); a de 14/03/2026 (36,00) é num sábado. **Efeito no K7:** no dia de cada operação, o valor de mercado (quantidade × fechamento) difere do custo pela diferença entre o fechamento e o preço executado, e a TWR do dia registra esse ganho ou perda (ex.: BOVA11, 20 cotas a 118,30 contra fechamento de 168,47 em 28/10/2026, ≈ R$ 1.003 de ganho no próprio dia); a compra de sábado é avaliada pelo fechamento anterior (13/03/2026). **Decidido pela usuária (27/11/2026):** é normal uma operação ser executada com preço fora da faixa do pregão. O sistema aceita a compra ou a venda pelo preço executado. Na compra, no fim do dia, o ganho ou a perda é quantidade × (fechamento − preço executado) e a rentabilidade do dia é (fechamento − preço executado) ÷ preço executado: comprou a 10 e o pregão fechou a 12, o lucro do dia é de 20%. Na venda, o preço executado é o valor de saída, e o lucro realizado segue a RN06. Esse ganho é real e entra no valor de mercado, no resultado e na TWR do dia; o K7 não ajusta nem filtra essas operações.
