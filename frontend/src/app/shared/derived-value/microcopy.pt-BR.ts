import { FormulaCode } from '../../api/models';

// Texts of "como foi calculado" from claude/microcopy.md (U4, U7a, UX-2): sections 2 (fixed texts), 3 (by formulaCode
// and input `name`), 4 (edge cases), 9 (Resumo da operação) and 13 (S1+, D64). The only place these texts live:
// templates never write them (D26).

/** Notes after the Explicação (microcopy, 13.3): no dividends (P), closes not adjusted for splits nor reverse splits (E). */
export type FormulaNote = 'P' | 'E';
/** Footers of 13.3; without one, the footer of section 2. */
export type FormulaFooter = 'C' | 'U' | 'A' | 'B' | 'I';

export interface FormulaText {
  /** Rótulo, next to the number and in the aria-label of the ⓘ; `{group}` = the class, the sector or the asset. */
  label: string;
  /** Column "De" of 13.4, for the links "Ver cálculo {of}": "do preço médio", "da variação do dia". */
  of: string;
  formula: string;
  /** Conta: `{name}` of an input or `{value}`; null for a sum of `sales[]`, `positions[]` or `portfolios[]` items. */
  account: string | null;
  explanation: string;
  /** How the value shows (13.1): R$ (default), R$ with sign, % in points, % with sign. */
  format?: 'signed-money' | 'percent' | 'signed-percent';
  notes?: readonly FormulaNote[];
  footer?: FormulaFooter;
}

export const FORMULA_TEXTS: Record<FormulaCode, FormulaText> = {
  AVG_PRICE_BUY: {
    label: 'Preço médio (PM)',
    of: 'do preço médio',
    formula:
      'PM = (qtd. anterior × PM anterior + qtd. comprada × preço + custos) ÷ (qtd. anterior + qtd. comprada)',
    // shortcut: the microcopy divides by {quantityBefore + quantityBought}; the front does no sums (D28), so the two
    // terms are shown. Change when the API sends the quantity after the buy as an input.
    account:
      '({quantityBefore} × {avgPriceBefore} + {quantityBought} × {unitPrice} + {fees}) ÷ ({quantityBefore} + {quantityBought}) = {value}',
    explanation:
      'É quanto cada unidade custou para você, em média, já somando corretagem e taxas. Vender não muda o preço médio; ele só muda quando você compra mais.',
  },
  TOTAL_COST: {
    label: 'Custo total',
    of: 'do custo total',
    formula: 'Custo total = quantidade em carteira × preço médio',
    account: '{quantity} × {avgPrice} = {value}',
    explanation:
      'É quanto você investiu nas unidades que ainda tem, incluindo custos. Quando você vende parte, o custo total cai na mesma proporção.',
  },
  REALIZED_PROFIT: {
    format: 'signed-money',
    label: 'Lucro realizado',
    of: 'do lucro realizado',
    formula:
      'Lucro realizado = qtd. vendida × preço de venda − custos − qtd. vendida × PM na data da venda',
    account: '{quantitySold} × {unitPrice} − {fees} − {quantitySold} × {avgPriceAtSale} = {value}',
    explanation:
      'É o ganho ou a perda que você concretizou ao vender, usando o preço médio da data da venda. Não é o imposto devido.',
  },
  POSITION_REALIZED_PROFIT: {
    format: 'signed-money',
    label: 'Lucro realizado',
    of: 'do lucro realizado',
    formula: 'Lucro realizado do ativo = soma do lucro realizado de cada venda dele nesta carteira',
    account: null,
    explanation:
      'Soma o ganho ou a perda de todas as vendas deste ativo nesta carteira. Sem vendas, é R$ 0,00.',
  },
  PORTFOLIO_TOTAL_COST: {
    label: 'Custo total da carteira',
    of: 'do custo total da carteira',
    formula: 'Custo total da carteira = soma do custo total de cada posição aberta',
    account: null,
    explanation:
      'É quanto você investiu nos ativos que ainda tem nesta carteira, com custos. Posições encerradas não entram.',
  },
  PORTFOLIO_REALIZED_PROFIT: {
    format: 'signed-money',
    label: 'Lucro realizado da carteira',
    of: 'do lucro realizado da carteira',
    formula:
      'Lucro realizado da carteira = soma do lucro realizado de cada ativo, abertos e encerrados',
    account: null,
    explanation:
      'Soma o ganho ou a perda de todas as vendas desta carteira, inclusive de ativos que você já vendeu por completo. Não é o imposto: o IR é apurado por pessoa, somando todas as carteiras.',
  },
  OPERATION_GROSS: {
    label: 'Valor da operação',
    of: 'do valor da operação',
    formula: 'Valor da operação = quantidade × preço unitário',
    account: '{quantity} × {unitPrice} = {value}',
    explanation: 'É o valor negociado, antes dos custos da nota.',
  },
  OPERATION_TOTAL_BUY: {
    label: 'Total com custos',
    of: 'do total com custos',
    formula: 'Total com custos = valor da operação + custos',
    account: '{grossValue} + {fees} = {value}',
    explanation: 'É quanto a compra custou de fato. Os custos entram no preço médio.',
  },
  OPERATION_NET_SELL: {
    label: 'Valor líquido',
    of: 'do valor líquido',
    formula: 'Valor líquido = valor da operação − custos',
    account: '{grossValue} − {fees} = {value}',
    explanation: 'É quanto a venda rendeu depois dos custos da nota.',
  },
  // S1+ (D64), microcopy 13.4.
  MARKET_VALUE: {
    label: 'Valor de mercado',
    of: 'do valor de mercado',
    formula: 'Valor de mercado = quantidade em carteira × último fechamento',
    account: '{quantity} × {lastClose} = {value}',
    explanation:
      'É quanto a sua posição valeria pelo fechamento do último pregão, antes de custos e impostos de uma venda.',
    notes: ['E'],
    footer: 'C',
  },
  MARKET_VALUE_AT_COST: {
    label: 'Valor de mercado (pelo custo)',
    of: 'do valor de mercado',
    formula: 'Sem cotação: valor de mercado = custo total',
    account: '{totalCost} = {value}',
    explanation:
      'Renda fixa e cripto ainda não têm cotação no sistema: entram pelo custo que você pagou, sem ganho ou perda de mercado. A cotação dessas classes chega na etapa S11.',
    footer: 'C',
  },
  UNREALIZED_PROFIT: {
    label: 'Ganho ou perda não realizado',
    of: 'do ganho ou perda não realizado',
    formula: 'Ganho ou perda não realizado = valor de mercado − custo total',
    account: '{marketValue} − {totalCost} = {value}',
    explanation:
      'É quanto você ganharia ou perderia se vendesse a posição pelo último fechamento, antes de custos e impostos. Só vira lucro realizado quando você vende.',
    format: 'signed-money',
    notes: ['E'],
    footer: 'C',
  },
  UNREALIZED_PROFIT_PERCENT: {
    label: 'Variação sobre o PM',
    of: 'da variação sobre o PM',
    formula: 'Variação sobre o PM = ganho ou perda não realizado ÷ custo total × 100',
    account: '{unrealizedProfit} ÷ {totalCost} × 100 = {value}',
    explanation:
      'É o ganho ou a perda sobre o que você pagou. Dá o mesmo que comparar o último fechamento com o seu preço médio.',
    format: 'signed-percent',
    notes: ['E'],
    footer: 'C',
  },
  POSITION_DAY_CHANGE: {
    label: 'Variação do dia',
    of: 'da variação do dia',
    formula:
      'Variação do dia = valor no fechamento − valor no pregão anterior − compras do dia + vendas do dia',
    account: '{marketValue} − {previousMarketValue} − {dayBuys} + {daySales} = {value}',
    explanation:
      'É quanto a posição ganhou ou perdeu no último pregão, sem contar como ganho o dinheiro que você pôs ou tirou nesse dia. A compra do dia conta a partir do preço que você pagou.',
    format: 'signed-money',
    notes: ['E'],
    footer: 'C',
  },
  POSITION_DAY_CHANGE_PERCENT: {
    label: 'Variação do dia (%)',
    of: 'da variação do dia em %',
    formula:
      'Variação do dia (%) = variação do dia ÷ (valor no pregão anterior + compras do dia) × 100',
    account: '{dayChange} ÷ ({previousMarketValue} + {dayBuys}) × 100 = {value}',
    explanation:
      'É a variação do dia sobre o que estava aplicado nesse dia: o valor do pregão anterior mais as compras do dia.',
    format: 'signed-percent',
    notes: ['E'],
    footer: 'C',
  },
  PORTFOLIO_WEIGHT: {
    label: '% da carteira',
    of: 'do % da carteira',
    formula: '% da carteira = valor de mercado ÷ patrimônio × 100',
    account: '{marketValue} ÷ {equity} × 100 = {value}',
    explanation:
      'É a fatia desta posição no patrimônio da carteira. Renda fixa e cripto entram pelo custo.',
    format: 'percent',
    footer: 'C',
  },
  PORTFOLIO_EQUITY: {
    label: 'Patrimônio',
    of: 'do patrimônio',
    formula: 'Patrimônio = soma do valor de mercado das posições abertas',
    account: null,
    explanation:
      'É quanto valem hoje os ativos que você tem nesta carteira, pelo fechamento do último pregão. Renda fixa e cripto entram pelo custo, porque ainda não têm cotação.',
    notes: ['E'],
    footer: 'C',
  },
  PORTFOLIO_UNREALIZED_PROFIT: {
    label: 'Ganho ou perda não realizado da carteira',
    of: 'do ganho ou perda não realizado da carteira',
    formula: 'Ganho ou perda não realizado = patrimônio − custo total da carteira',
    account: '{equity} − {totalCost} = {value}',
    explanation:
      'É quanto a carteira ganharia ou perderia se você vendesse tudo pelo último fechamento, antes de custos e impostos. Não inclui o lucro já realizado nas vendas.',
    format: 'signed-money',
    notes: ['E'],
    footer: 'C',
  },
  PORTFOLIO_UNREALIZED_PROFIT_PERCENT: {
    label: 'Ganho ou perda não realizado da carteira (%)',
    of: 'do ganho ou perda não realizado da carteira em %',
    formula: 'Ganho ou perda (%) = ganho ou perda não realizado ÷ custo total da carteira × 100',
    account: '{unrealizedProfit} ÷ {totalCost} × 100 = {value}',
    explanation: 'É esse ganho ou perda sobre o que você investiu nos ativos que ainda tem.',
    format: 'signed-percent',
    notes: ['E'],
    footer: 'C',
  },
  PORTFOLIO_TOTAL_PROFIT: {
    label: 'Lucro total da carteira',
    of: 'do lucro total da carteira',
    formula: 'Lucro total = ganho ou perda não realizado + lucro realizado',
    account: '{unrealizedProfit} + {realizedProfit} = {value}',
    explanation:
      'Junta o que você já ganhou ou perdeu nas vendas com o que ganharia ou perderia se vendesse hoje os ativos que ainda tem, pelo último fechamento, antes de custos e impostos.',
    format: 'signed-money',
    notes: ['P', 'E'],
    footer: 'C',
  },
  ALLOCATION_VALUE: {
    label: 'Valor de mercado de {group}',
    of: 'do valor de mercado do grupo',
    formula: 'Valor do grupo = soma do valor de mercado das posições abertas do grupo',
    account: null,
    explanation:
      'Soma o valor de mercado das posições abertas desta classe ou deste setor. Ativo sem setor no cadastro entra em "Sem setor".',
    notes: ['E'],
    footer: 'C',
  },
  ALLOCATION_PERCENT: {
    label: '% de {group} na carteira',
    of: 'do % do grupo na carteira',
    formula: '% do grupo = valor do grupo ÷ patrimônio × 100',
    account: '{groupValue} ÷ {equity} × 100 = {value}',
    explanation:
      'É a fatia do grupo no patrimônio da carteira. Não é recomendação de compra ou venda.',
    format: 'percent',
    footer: 'C',
  },
  TWR: {
    label: 'Rentabilidade (TWR)',
    of: 'da rentabilidade',
    formula: 'Rentabilidade = (cota no fim ÷ cota no início − 1) × 100',
    account: '({endQuota} ÷ {startQuota} − 1) × 100 = {value}',
    explanation:
      'Mede quanto o seu dinheiro rendeu sem contar aportes e retiradas como ganho: a cota começa em 1 e muda só com a variação de preço dos ativos. Assim a carteira pode ser comparada com o CDI, o Ibovespa e o IPCA.',
    format: 'signed-percent',
    notes: ['P', 'E'],
    footer: 'C',
  },
  ASSET_DAY_CHANGE_PERCENT: {
    label: 'Variação no dia',
    of: 'da variação no dia',
    formula: 'Variação no dia = (fechamento − fechamento anterior) ÷ fechamento anterior × 100',
    account: '({lastClose} − {previousClose}) ÷ {previousClose} × 100 = {value}',
    explanation: 'É quanto o preço de fechamento mudou em relação ao pregão anterior.',
    format: 'signed-percent',
    notes: ['E'],
    footer: 'A',
  },
  ASSET_RETURN: {
    label: 'Rentabilidade de {group}',
    of: 'da rentabilidade do ativo',
    formula: 'Rentabilidade = (fechamento no fim ÷ fechamento no início − 1) × 100',
    account: '({endClose} ÷ {startClose} − 1) × 100 = {value}',
    explanation: 'É a variação do preço de fechamento no período.',
    format: 'signed-percent',
    notes: ['P', 'E'],
    footer: 'A',
  },
  CDI_RETURN: {
    label: 'CDI no período',
    of: 'do CDI no período',
    formula: 'CDI = (fator no fim ÷ fator no início − 1) × 100, com as taxas diárias compostas',
    account: '({endFactor} ÷ {startFactor} − 1) × 100 = {value}',
    explanation:
      'É quanto rendeu o CDI no mesmo período, para comparação. As taxas diárias do Banco Central são compostas dia a dia.',
    format: 'signed-percent',
    footer: 'B',
  },
  IBOV_RETURN: {
    label: 'Ibovespa no período',
    of: 'do Ibovespa no período',
    formula: 'Ibovespa = (pontos no fim ÷ pontos no início − 1) × 100',
    account: '({endValue} ÷ {startValue} − 1) × 100 = {value}',
    explanation: 'É quanto variou o Ibovespa no mesmo período, para comparação.',
    format: 'signed-percent',
    footer: 'I',
  },
  IPCA_RETURN: {
    label: 'IPCA no período',
    of: 'do IPCA no período',
    formula: 'IPCA = (fator no fim ÷ fator no início − 1) × 100, com as taxas mensais compostas',
    account: '({endFactor} ÷ {startFactor} − 1) × 100 = {value}',
    explanation:
      'É a inflação do período, para comparação: só meses inteiros, até o último IPCA publicado, sem proporcional de mês incompleto.',
    format: 'signed-percent',
    footer: 'B',
  },
  USER_EQUITY: {
    label: 'Patrimônio somado',
    of: 'do patrimônio somado',
    formula: 'Patrimônio somado = soma do patrimônio de todas as suas carteiras',
    account: null,
    explanation:
      'Soma o patrimônio de todas as suas carteiras. Carteira sem operações entra com R$ 0,00.',
    notes: ['E'],
    footer: 'U',
  },
};

/**
 * "Valores usados": label of each input by its `name` (sections 3 and 13.2); `sales`, `positions` and `portfolios`
 * are labeled per item.
 */
export const INPUT_LABELS: Record<string, string> = {
  quantityBefore: 'Quantidade antes da compra',
  avgPriceBefore: 'PM antes da compra',
  quantityBought: 'Quantidade comprada',
  unitPrice: 'Preço unitário',
  fees: 'Custos (corretagem e taxas)',
  quantity: 'Quantidade em carteira',
  avgPrice: 'Preço médio',
  quantitySold: 'Quantidade vendida',
  avgPriceAtSale: 'PM na data da venda',
  grossValue: 'Valor da operação',
  lastClose: 'Último fechamento',
  previousClose: 'Fechamento anterior',
  startClose: 'Fechamento no início',
  endClose: 'Fechamento no fim',
  totalCost: 'Custo total',
  marketValue: 'Valor de mercado',
  previousMarketValue: 'Valor de mercado no pregão anterior',
  dayBuys: 'Compras do dia',
  daySales: 'Vendas do dia',
  dayChange: 'Variação do dia',
  unrealizedProfit: 'Ganho ou perda não realizado',
  realizedProfit: 'Lucro realizado',
  equity: 'Patrimônio da carteira',
  groupValue: 'Valor de mercado de {group}',
  startQuota: 'Cota no início',
  endQuota: 'Cota no fim',
  startFactor: 'Fator acumulado no início',
  endFactor: 'Fator acumulado no fim',
  startValue: 'Ibovespa no início',
  endValue: 'Ibovespa no fim',
};

/** Labels that change with the formula: in OPERATION_GROSS the quantity is the operation's; in a sale, the price. */
export const INPUT_LABEL_BY_FORMULA: Partial<Record<FormulaCode, Record<string, string>>> = {
  OPERATION_GROSS: { quantity: 'Quantidade' },
  REALIZED_PROFIT: { unitPrice: 'Preço de venda' },
};

/** Section 2, the fixed texts of the panel, and section 4, the edge cases it shows. */
export const EXPLAINER_TEXTS = {
  title: 'Como foi calculado',
  close: 'Fechar',
  formula: 'Fórmula',
  inputs: 'Valores usados',
  account: 'Conta',
  footer: (asOf: string) => `Calculado em ${asOf} a partir das suas operações nesta carteira.`,
  trigger: (label: string) => `Como foi calculado: ${label}`,
  position: (date: string) => `Suas operações até ${date}`,
  operation: (type: 'BUY' | 'SELL', date: string, broker: string) =>
    `${type === 'BUY' ? 'Compra' : 'Venda'} de ${date} · ${broker}`,
  form: 'Do formulário, ainda não salvo',
  derived: (of: string) => `Ver cálculo ${of}`,
  assetPosition: (open: boolean, of: string) =>
    `Posição ${open ? 'aberta' : 'encerrada'} · ver cálculo ${of}`,
  noSales: 'Nenhuma venda com lucro ou prejuízo nesta carteira.',
  // S1+ (D64), microcopy 13.2, 13.3 and 13.5.
  portfolio: (of: string) => `Carteira · ver cálculo ${of}`,
  quota: (date: string) => `Calculada das suas operações e dos fechamentos até ${date}`,
  dayOperations: (date: string) => `Suas operações de ${date}`,
  marketClose: (date: string) => `Fechamento de ${date} · B3 (COTAHIST)`,
  indexPoints: (date: string) => `Pontos de ${date} · B3`,
  cdiFactor: (date: string) => `Fator das taxas diárias do CDI até ${date} · Banco Central (SGS)`,
  ipcaFactor: (month: string) =>
    `Fator das taxas mensais do IPCA até ${month} · Banco Central (SGS)`,
  points: (value: string) => `${value} pontos`,
  noPositions: 'Nenhuma posição aberta nesta carteira.',
  notes: {
    P: 'Não inclui proventos (dividendos, JCP e rendimentos): mede só a variação de preço.',
    E: 'Os fechamentos da B3 não são ajustados por desdobramento ou grupamento. Se houve um no período, este número fica distorcido até a etapa S2.',
  },
  footers: {
    C: (asOf: string) =>
      `Calculado em ${asOf} a partir das suas operações nesta carteira e dos fechamentos da B3.`,
    U: (asOf: string) =>
      `Calculado em ${asOf} a partir de todas as suas carteiras e dos fechamentos da B3.`,
    A: (asOf: string) =>
      `Calculado em ${asOf} a partir dos fechamentos publicados pela B3 (COTAHIST).`,
    B: (asOf: string) =>
      `Calculado em ${asOf} a partir das taxas publicadas pelo Banco Central (SGS).`,
    I: (asOf: string) => `Calculado em ${asOf} a partir dos pontos do Ibovespa publicados pela B3.`,
  },
  /** REALIZED_PROFIT in the preview (D42). */
  estimatedLabel: 'Lucro realizado estimado',
  estimatedNote: 'Vira lucro realizado quando você salvar a venda.',
};

/** Section 2 (states of the Resumo da operação) and section 9 (its lines). */
export const SUMMARY_TEXTS = {
  title: 'Resumo da operação',
  waiting:
    'Preencha ativo, corretora, data, quantidade e preço para ver o valor da operação e como ela muda sua posição.',
  header: 'Calculado pelo servidor a partir das suas operações. Nada foi salvo ainda.',
  calculating: 'Calculando…',
  unavailable:
    'Não deu para calcular o resumo agora. Você ainda pode salvar: o servidor confere tudo de novo ao salvar.',
  retry: 'Calcular de novo',
  gone: 'Sem resumo: esta operação não existe mais.',
  fees: 'Custos',
  averagePrice: 'Preço médio',
  createHeading: (portfolio: string, date: string, type: 'BUY' | 'SELL') =>
    `Na carteira ${portfolio}, em ${date}, após esta ${type === 'BUY' ? 'compra' : 'venda'}`,
  editHeading: (asset: string, date: string) => `${asset} em ${date}, com a alteração`,
  position: (asset: string) => `Posição de ${asset}`,
  sellKeepsAverage: (price: string) => `${price} (venda não muda)`,
  rn07: (date: string, available: string, sold: string) =>
    `Venda maior que a posição em ${date}: ${available} disponíveis, ${sold} na venda.`,
  rn10: (date: string, available: string, sold: string) =>
    `Deixa a venda de ${date} maior que a posição: ${available} disponíveis, ${sold} vendidas.`,
};
