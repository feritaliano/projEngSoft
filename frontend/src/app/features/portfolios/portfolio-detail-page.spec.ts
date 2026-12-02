import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ErrorHandler } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideApiConfiguration } from '../../api/api-configuration';
import {
  AssetType,
  DerivedValue,
  FormulaCode,
  PortfolioAllocation,
  PortfolioDto,
  PortfolioEvolution,
  PortfolioPerformance,
  PortfolioSummary,
  Position,
} from '../../api/models';
import { CDI, EQUITY, IBOV, TOTAL_PROFIT, TWR, WEGE3_SALES } from '../../../testing/derived-values';
import { text } from '../../../testing/text';
import { chartTesting } from '../../../testing/charts';
import { SKELETON_DELAY_MS } from '../../shared/ui/load-error';
import { PortfolioDetailPage, detailSubtitle, returnCaption } from './portfolio-detail-page';

const API = 'http://api.test';
const URL = `${API}/api/v1/portfolios/p1`;

const derived = (value: string, formulaCode: FormulaCode = 'TOTAL_COST'): DerivedValue => ({
  value,
  formulaCode,
  asOf: '2026-11-17',
  inputs: [],
});
const position = (
  ticker: string | null,
  displayName: string,
  assetType: AssetType,
  quantity: string,
  averagePrice: string | null,
  totalCost: string | null,
  realizedProfit: string,
  // Valor de mercado, Variação s/ PM and % da carteira (B8); "cost" = no quote, at cost (D55).
  market?: [string, string | 'cost', string],
): Position => {
  const noQuote = market?.[1] === 'cost';
  return {
    asset: { id: displayName, ticker, displayName, assetType },
    status: quantity === '0' ? 'CLOSED' : 'OPEN',
    quantity,
    averagePrice: averagePrice === null ? null : derived(averagePrice, 'AVG_PRICE_BUY'),
    totalCost: totalCost === null ? null : derived(totalCost),
    realizedProfit: derived(realizedProfit, 'POSITION_REALIZED_PROFIT'),
    marketValue: market
      ? derived(market[0], noQuote ? 'MARKET_VALUE_AT_COST' : 'MARKET_VALUE')
      : null,
    unrealizedProfitPercent:
      market && !noQuote ? derived(market[1], 'UNREALIZED_PROFIT_PERCENT') : null,
    portfolioWeight: market ? derived(market[2], 'PORTFOLIO_WEIGHT') : null,
    ...(noQuote ? { unavailableReason: 'NO_QUOTE' as const } : {}),
  };
};

// Seed of the demo user at the close of 29/10/2026 (handoff, "Valores dos frames"), in the order of the API (D63):
// open positions by the market value of their class, highest first, then by name; closed positions last.
const MARKET = { closeDate: '2026-10-29', source: 'B3_COTAHIST' as const };
const LONGO: PortfolioDto = {
  id: 'p1',
  name: 'Longo prazo',
  operationCount: 11,
  assetCount: 6,
  lastTradeDate: '2026-10-28',
  returns: {
    total: { value: TWR, from: '2026-01-05', to: '2026-10-29', cdi: CDI, ibov: IBOV, ipca: null },
    last12Months: null,
    last12MonthsUnavailableReason: 'SHORT_HISTORY',
    last12MonthsAvailableFrom: '2027-01-05',
  },
};
const SUMMARY: PortfolioSummary = {
  totalCost: derived('16151.27', 'PORTFOLIO_TOTAL_COST'),
  realizedProfit: derived('693.87', 'PORTFOLIO_REALIZED_PROFIT'),
  assetCount: 6,
  equity: EQUITY,
  unrealizedProfit: derived('592.23', 'PORTFOLIO_UNREALIZED_PROFIT'),
  unrealizedProfitPercent: derived('3.6669', 'PORTFOLIO_UNREALIZED_PROFIT_PERCENT'),
  totalProfit: TOTAL_PROFIT,
  marketData: MARKET,
};
const POSITIONS: Position[] = [
  position('ITSA4', 'ITSA4', 'STOCK', '300', '9.87', '2961', '0', ['3135', '5.88', '18.72']),
  position('PETR4', 'PETR4', 'STOCK', '100', '32.0326666666666666667', '3203.27', '293.47', [
    '3520',
    '9.89',
    '21.02',
  ]),
  position('BTC', 'Bitcoin', 'CRYPTO', '0.0125', '328000', '4100', '0', ['4100', 'cost', '24.49']),
  position('BOVA11', 'BOVA11', 'ETF', '20', '118.45', '2369', '0', ['2496', '5.36', '14.91']),
  position(null, 'Tesouro IPCA+ 2035', 'FIXED_INCOME', '0.52', '3846.15384615', '2000', '0', [
    '2000',
    'cost',
    '11.94',
  ]),
  position('MXRF11', 'MXRF11', 'FII', '150', '10.12', '1518', '-12.4', ['1492.5', '-1.68', '8.91']),
  { ...position('WEGE3', 'WEGE3', 'STOCK', '0', null, null, '412.8'), sales: WEGE3_SALES },
];
/** D66c: titles, the Ativo cell and the values centered, so each value sits under its title. */
/** D66c: every column centered, title and values, except Ativo, on the left. */
const expectCentered = (table: Element) => {
  expect(table.querySelectorAll('tbody td').length).toBeGreaterThan(0);
  const asset = table.querySelectorAll('thead th:first-child, tbody th[scope="row"]');
  expect(asset.length).toBeGreaterThan(1);
  for (const cell of asset) {
    expect(cell.className).toContain('text-left');
    expect(cell.className).not.toMatch(/text-(center|right)/);
  }
  for (const cell of table.querySelectorAll('thead th:not(:first-child), tbody td')) {
    expect(cell.className).toContain('text-center');
    expect(cell.className).not.toMatch(/text-(left|right)/);
  }
};
const share = (assetType: AssetType, percent: string, value: string) => ({
  assetType,
  percent: derived(percent, 'ALLOCATION_PERCENT'),
  value: derived(value, 'ALLOCATION_VALUE'),
});
const ALLOCATION: PortfolioAllocation = {
  marketData: MARKET,
  byClass: [
    share('STOCK', '39.746', '6655'),
    share('CRYPTO', '24.487', '4100'),
    share('ETF', '14.907', '2496'),
    share('FIXED_INCOME', '11.945', '2000'),
    share('FII', '8.914', '1492.5'),
  ],
  bySector: [
    {
      sector: 'Petróleo, Gás e Biocombustíveis',
      percent: derived('21.023', 'ALLOCATION_PERCENT'),
      value: derived('3520', 'ALLOCATION_VALUE'),
    },
    {
      sector: null,
      percent: derived('78.977', 'ALLOCATION_PERCENT'),
      value: derived('13223.5', 'ALLOCATION_VALUE'),
    },
  ],
};
const EVOLUTION: PortfolioEvolution = {
  marketData: MARKET,
  points: [
    { date: '2026-09-30', equity: '15800', invested: '15100' },
    { date: '2026-10-29', equity: '16743.5', invested: '16151.27' },
  ],
};
const PERFORMANCE: PortfolioPerformance = {
  marketData: MARKET,
  total: LONGO.returns!.total,
  last12Months: null,
  last12MonthsUnavailableReason: 'SHORT_HISTORY',
  series: [
    { date: '2026-09-30', value: '7.2', cdi: '10.4', ibov: '9.8', ipca: '3.4' },
    { date: '2026-10-29', value: '9.841', cdi: '11.52', ibov: '12.1', ipca: null },
  ],
};

interface Blocks {
  evolution: PortfolioEvolution | number | 'pending';
  performance: PortfolioPerformance | number | 'pending';
  allocation: PortfolioAllocation | number | 'pending';
}
const BLOCKS: Blocks = { evolution: EVOLUTION, performance: PERFORMANCE, allocation: ALLOCATION };

describe('PortfolioDetailPage (frame 4, B6, B7; S1+: B8, B9, B10, B11)', () => {
  let http: HttpTestingController;
  let harness: RouterTestingHarness;
  let handleError: ReturnType<typeof vi.fn>;

  const flush = (url: string, body: object | number) => {
    const request = http.expectOne({ method: 'GET', url });
    // forkJoin cancels the other calls when one fails.
    if (request.cancelled) return;
    if (typeof body === 'number')
      request.flush({ status: body }, { status: body, statusText: 'Error' });
    else request.flush(body);
  };
  const open = async () => {
    harness = await RouterTestingHarness.create('/carteiras/p1');
    return harness.routeNativeElement as HTMLElement;
  };
  const stable = async () => {
    await harness.fixture.whenStable();
    return harness.routeNativeElement as HTMLElement;
  };
  /** The three calls of the screen, then the market blocks, which only exist for a portfolio with operations. */
  const answer = async (
    portfolio: PortfolioDto | number = LONGO,
    summary: PortfolioSummary | number = SUMMARY,
    positions: Position[] | number = POSITIONS,
    blocks: Partial<Blocks> = {},
  ) => {
    flush(URL, portfolio);
    flush(`${URL}/summary`, summary);
    flush(`${URL}/positions`, positions);
    const withBlocks = typeof portfolio === 'object' && portfolio.operationCount > 0;
    if (withBlocks && typeof summary === 'object' && typeof positions === 'object') {
      for (const [name, body] of Object.entries({ ...BLOCKS, ...blocks })) {
        if (body !== 'pending') flush(`${URL}/${name}`, body);
      }
    }
    return stable();
  };
  const button = (element: HTMLElement, name: string) =>
    [...element.querySelectorAll('button')].find(
      (b) => (b.getAttribute('aria-label') ?? text(b)) === name,
    )!;
  /** Summary of a chart (role="img"), with the no-break spaces of Intl as plain spaces. */
  const label = (element: HTMLElement) =>
    element.querySelector('[role="img"]')?.getAttribute('aria-label')?.replace(/\s/g, ' ');
  /** Value of an indicator: the dd after its dt, as kpi() of the E2E; its parentElement is the card. */
  const kpi = (element: HTMLElement, label: string) =>
    [...element.querySelectorAll('dt')].find((dt) => text(dt) === label)!
      .nextElementSibling as HTMLElement;
  const block = (element: HTMLElement, heading: string) =>
    [...element.querySelectorAll('app-market-block')].find(
      (b) => text(b.querySelector('h2')) === heading,
    ) as HTMLElement;

  beforeEach(() => {
    handleError = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideApiConfiguration(API),
        provideRouter([
          { path: 'carteiras/:id', component: PortfolioDetailPage },
          { path: 'carteiras/:id/historico', children: [] },
        ]),
        { provide: ErrorHandler, useValue: { handleError } },
        chartTesting(),
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('shows the indicators of the API formatted in pt-BR, the returns with sign and the close (B7, B10, RN11)', async () => {
    await open();
    const element = await answer();

    expect(text(element.querySelector('h1'))).toBe('Longo prazo');
    expect(element.textContent).toContain(
      '11 operações · 6 ativos · fechamento de 29/10/2026 · B3',
    );
    const kpis = [...element.querySelector('dl')!.children].map(text);
    // 12 months null with SHORT_HISTORY: "—" and when it starts to exist (microcopy, 13.5).
    // D68b: Patrimônio total over Valor investido; Lucro total over Variação and Lucro realizado.
    expect(kpis).toEqual([
      'Patrimônio total R$ 16.743,50 Valor investido R$ 16.151,27',
      'Lucro total + R$ 1.286,10 Variação + R$ 592,23 Lucro realizado + R$ 693,87',
      'Rentabilidade total + 9,84% Desde 05/01/2026 · CDI no período + 11,52%',
      'Rentabilidade 12 meses — A carteira começou em 05/01/2026; o valor aparece a partir de 05/01/2027.',
      'Ativos em carteira 6 1 posição encerrada',
    ]);
    expect(kpi(element, 'Patrimônio total').className).toContain('text-primary');
    expect(
      ['Lucro total', 'Variação', 'Lucro realizado'].map((label) => kpi(element, label).className),
    ).toEqual([
      expect.stringContaining('text-positive'),
      expect.stringContaining('text-positive'),
      expect.stringContaining('text-positive'),
    ]);
    expect(kpi(element, 'Rentabilidade total').className).toContain('text-positive');
    // D66a: the indicators of the top have no "Como foi calculado".
    expect(element.querySelector('dl')!.querySelector('app-derived-value-explainer')).toBeNull();
  });

  it('Lucro total and its parts take the sign of the API: a loss in red with "−", a gain in green (D68b)', async () => {
    await open();
    const element = await answer(LONGO, {
      ...SUMMARY,
      totalProfit: derived('-120.5', 'PORTFOLIO_TOTAL_PROFIT'),
      unrealizedProfit: derived('-814.37', 'PORTFOLIO_UNREALIZED_PROFIT'),
    });

    expect(text(kpi(element, 'Lucro total').parentElement)).toBe(
      'Lucro total − R$ 120,50 Variação − R$ 814,37 Lucro realizado + R$ 693,87',
    );
    expect(kpi(element, 'Lucro total').className).toContain('text-negative');
    expect(kpi(element, 'Variação').className).toContain('text-negative');
    expect(kpi(element, 'Lucro realizado').className).toContain('text-positive');
  });

  it('with only positions without quote, Patrimônio total shows the equity at cost with no note, as the Patrimônio block (D55, D68b)', async () => {
    await open();
    const element = await answer(
      { ...LONGO, assetCount: 2 },
      {
        ...SUMMARY,
        assetCount: 2,
        totalCost: derived('6100', 'PORTFOLIO_TOTAL_COST'),
        equity: derived('6100', 'PORTFOLIO_EQUITY'),
        unrealizedProfit: derived('0', 'PORTFOLIO_UNREALIZED_PROFIT'),
        unrealizedProfitPercent: derived('0', 'PORTFOLIO_UNREALIZED_PROFIT_PERCENT'),
        totalProfit: derived('693.87', 'PORTFOLIO_TOTAL_PROFIT'),
      },
      POSITIONS.filter((p) => p.unavailableReason === 'NO_QUOTE'),
    );

    // The Patrimônio block flags "pelo custo" only in its ⓘ and in the fixed source line under its chart, whatever
    // the quotes; the card has neither (D66a), so it shows the value alone.
    expect(text(kpi(element, 'Patrimônio total').parentElement)).toBe(
      'Patrimônio total R$ 6.100,00 Valor investido R$ 6.100,00',
    );
  });

  it('without equity, total profit and unrealized profit from the API, the cards show "—" and keep the cost and the realized profit (D68b)', async () => {
    await open();
    const element = await answer(LONGO, {
      ...SUMMARY,
      equity: undefined,
      totalProfit: undefined,
      unrealizedProfit: undefined,
    });
    const kpis = [...element.querySelector('dl')!.children].map(text);

    expect(kpis.slice(0, 2)).toEqual([
      'Patrimônio total — Valor investido R$ 16.151,27',
      'Lucro total — Variação — Lucro realizado + R$ 693,87',
    ]);
  });

  it('shows the 12-month return with its window when the history is long enough', async () => {
    await open();
    const year = { ...LONGO.returns!.total!, value: derived('-1.7', 'TWR'), from: '2025-10-29' };
    const element = await answer({
      ...LONGO,
      returns: { total: LONGO.returns!.total, last12Months: year },
    });

    const twr = kpi(element, 'Rentabilidade 12 meses');
    expect(text(twr.parentElement)).toBe(
      'Rentabilidade 12 meses − 1,70% 29/10/2025 a 29/10/2026 · CDI no período + 11,52%',
    );
    expect(twr.className).toContain('text-negative');
  });

  it('groups the open positions by class in the order of the API, with the market columns of B8 (D63)', async () => {
    await open();
    const element = await answer();
    const table = element.querySelector('table')!;

    expect([...table.querySelectorAll('thead th')].map(text)).toEqual([
      'Ativo',
      'Quantidade',
      'Preço médio',
      'Custo total',
      'Lucro realizado',
      'Valor de mercado',
      'Variação s/ PM',
      '% da carteira',
    ]);
    // D66c: titles and cells centered, each value under its title.
    expectCentered(table);
    // The weight of the class comes from the allocation (B9): the front does not sum.
    expect([...table.querySelectorAll('th[scope="rowgroup"]')].map(text)).toEqual([
      'Ações · 39,7% da carteira',
      'Cripto · 24,5% da carteira',
      'ETFs · 14,9% da carteira',
      'Renda fixa · 11,9% da carteira',
      'FIIs · 8,9% da carteira',
    ]);
    const rows = [...table.querySelectorAll('tbody tr:not(:first-child)')].map(text);
    // Fixed income and crypto go by their cost: market value "pelo custo", "sem cotação" without ⓘ (D55, microcopy
    // 13.5). Preço médio, Custo total, Lucro realizado and Valor de mercado have no ⓘ (D66b).
    expect(rows).toEqual([
      'IT ITSA4 Ação 300 R$ 9,87 R$ 2.961,00 R$ 0,00 R$ 3.135,00 + 5,9% ⓘ 18,7% ⓘ',
      'PE PETR4 Ação 100 R$ 32,03 R$ 3.203,27 + R$ 293,47 R$ 3.520,00 + 9,9% ⓘ 21,0% ⓘ',
      'BT BTC Cripto 0,0125 R$ 328.000,00 R$ 4.100,00 R$ 0,00 R$ 4.100,00 pelo custo sem cotação 24,5% ⓘ',
      'BO BOVA11 ETF 20 R$ 118,45 R$ 2.369,00 R$ 0,00 R$ 2.496,00 + 5,4% ⓘ 14,9% ⓘ',
      'TE Tesouro IPCA+ 2035 Renda fixa 0,52 R$ 3.846,15 R$ 2.000,00 R$ 0,00 R$ 2.000,00 pelo custo sem cotação 11,9% ⓘ',
      'MX MXRF11 FII 150 R$ 10,12 R$ 1.518,00 − R$ 12,40 R$ 1.492,50 − 1,7% ⓘ 8,9% ⓘ',
    ]);
    // B13: the ⓘ of each value is named by its label (microcopy, section 1).
    const names = (row: Element) =>
      [...row.querySelectorAll('button')].map((b) => b.getAttribute('aria-label'));
    const [, petr4, btc] = table.querySelectorAll('tbody tr:not(:first-child)');
    expect(names(petr4)).toEqual([
      'Como foi calculado: Variação sobre o PM',
      'Como foi calculado: % da carteira',
    ]);
    expect(names(btc)).toEqual(['Como foi calculado: % da carteira']);
    // No Total row (D66b, revised 01/12): equity and total cost are in the indicators and the Patrimônio block.
    expect(table.querySelector('tfoot')).toBeNull();
    expect(element.querySelector('app-asset-avatar')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('links the ticker of stocks, FIIs, ETFs and BDRs to the asset page; fixed income and crypto have none (S11)', async () => {
    await open();
    const element = await answer();

    const links = [...element.querySelectorAll('table a')];
    expect(links.map(text)).toEqual(['ITSA4', 'PETR4', 'BOVA11', 'MXRF11', 'WEGE3']);
    expect(links[1].getAttribute('href')).toBe('/ativos/PETR4');
  });

  it('names the class alone in the group while the allocation has not come', async () => {
    await open();
    const element = await answer(LONGO, SUMMARY, POSITIONS, { allocation: 'pending' });

    expect(text(element.querySelector('th[scope="rowgroup"]'))).toBe('Ações');
    http.expectOne(`${URL}/allocation`).flush(ALLOCATION);
  });

  it('colors gains and losses by their sign after rounding: loss negative, zero neutral (handoff U5)', async () => {
    await open();
    const element = await answer(LONGO, {
      ...SUMMARY,
      realizedProfit: derived('-12.4', 'PORTFOLIO_REALIZED_PROFIT'),
    });
    const cell = (name: string, column: number) =>
      [...element.querySelectorAll('table tbody tr')]
        .find((row) => row.textContent?.includes(name))!
        .querySelector(`td:nth-of-type(${column})`)!;

    expect(cell('MXRF11', 4).className).toContain('text-negative');
    expect(cell('ITSA4', 4).className).toContain('text-primary');
    expect(cell('PETR4', 4).className).toContain('text-positive');
    expect(cell('MXRF11', 6).querySelector('span')?.className).toContain('text-negative');
    expect(cell('PETR4', 6).querySelector('span')?.className).toContain('text-positive');
    // The "Lucro realizado" part of the Lucro total card (D68b).
    const realized = kpi(element, 'Lucro realizado');
    expect(text(realized)).toBe('− R$ 12,40');
    expect(realized.className).toContain('text-negative');
  });

  it('shows the same values in the mobile cards, at cost and "sem cotação" for crypto (handoff, mobile)', async () => {
    await open();
    const element = await answer();
    const stocks = element.querySelector('section[aria-label="Ações"]')!;

    expect(text(stocks.querySelector('p'))).toBe('Ações · 2 ativos');
    expect(text(stocks.querySelector('li:nth-child(2)'))).toBe(
      'PE PETR4 Ação Quantidade 100 Preço médio R$ 32,03 Custo total R$ 3.203,27 ' +
        'Lucro realizado + R$ 293,47 Valor de mercado R$ 3.520,00 Variação s/ PM + 9,9% ⓘ',
    );
    expect(text(element.querySelector('section[aria-label="Cripto"] li'))).toContain(
      'Valor de mercado (pelo custo) R$ 4.100,00 Variação s/ PM sem cotação',
    );
  });

  it('opens and closes the closed positions by their header, collapsed at first (D41, D69a)', async () => {
    await open();
    const element = await answer();
    const toggle = button(element, 'Posições encerradas (1)');
    const region = element.querySelector<HTMLElement>('#closed-positions')!;
    const arrow = toggle.querySelector('app-icon')!;

    expect(toggle.closest('h2')?.id).toBe('closed-title');
    expect(toggle.getAttribute('aria-controls')).toBe('closed-positions');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(arrow.classList).toContain('rotate-90');
    expect(region.hidden).toBe(true);
    expect([...element.querySelectorAll('button')].map(text)).not.toContain('Mostrar');

    toggle.click();
    await stable();

    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(arrow.classList).toContain('-rotate-90');
    expect(region.hidden).toBe(false);

    toggle.click();
    await stable();

    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(region.hidden).toBe(true);
  });

  it('closed positions show their sales, the realized profit closing the row (D69b)', async () => {
    await open();
    const element = await answer();
    const region = element.querySelector<HTMLElement>('#closed-positions')!;

    expect([...region.querySelectorAll('thead th')].map(text)).toEqual([
      'Ativo',
      'Qtd. vendida',
      'Preço médio',
      'Preço médio de venda',
      'Custos',
      'Lucro realizado',
    ]);
    expect(text(region.querySelector('tbody tr'))).toBe(
      'WE WEGE3 Ação 40 R$ 36,12 R$ 46,55 R$ 4,30 + R$ 412,80',
    );
    expect(region.querySelector('tbody tr td:last-child')?.className).toContain('text-positive');
    expectCentered(region.querySelector('table')!);
    expect(region.querySelector('app-derived-value-explainer')).toBeNull();
    expect(text(region.querySelector('li'))).toBe(
      'WE WEGE3 Ação Qtd. vendida 40 Preço médio R$ 36,12 Preço médio de venda R$ 46,55 ' +
        'Custos R$ 4,30 Lucro realizado + R$ 412,80',
    );
  });

  it('a closed position without sales shows "—" in their columns (D69b)', async () => {
    await open();
    const element = await answer(LONGO, SUMMARY, [
      position('WEGE3', 'WEGE3', 'STOCK', '0', null, null, '-3.5'),
    ]);
    const row = element.querySelector('#closed-positions tbody tr');

    expect(text(row)).toBe('WE WEGE3 Ação — — — — − R$ 3,50');
    expect(row?.querySelector('td:last-child')?.className).toContain('text-negative');
  });

  it('Patrimônio: the equity with its gain or loss not realized and the chart with its accessible table (B8, B11)', async () => {
    await open();
    const element = await answer();
    const equity = block(element, 'Patrimônio');

    expect(text(equity)).toContain(
      'R$ 16.743,50 ⓘ + R$ 592,23 ⓘ (+ 3,67%) ⓘ não realizado Patrimônio Valor aplicado',
    );
    expect(
      [...equity.querySelectorAll('app-derived-value-explainer button')].map((b) =>
        b.getAttribute('aria-label'),
      ),
    ).toEqual([
      'Como foi calculado: Patrimônio',
      'Como foi calculado: Ganho ou perda não realizado da carteira',
      'Como foi calculado: Ganho ou perda não realizado da carteira (%)',
    ]);
    expect(label(equity)).toBe(
      'Patrimônio e valor aplicado de set/2026 a out/2026: patrimônio R$ 16.743,50, valor aplicado R$ 16.151,27.',
    );
    expect(text(equity)).toContain('Fonte: B3 (fechamento do último pregão de cada mês).');

    button(equity, 'Ver tabela de dados').click();
    await stable();
    expect(text(equity.querySelector('table'))).toBe(
      'Patrimônio e valor aplicado no fechamento de cada mês Mês Patrimônio Valor aplicado ' +
        'set/2026 R$ 15.800,00 R$ 15.100,00 out/2026 R$ 16.743,50 R$ 16.151,27',
    );
  });

  it('only one data table open aligns the chart cards to the top with the closed height; none or both stretch them (D66d)', async () => {
    await open();
    const element = await answer();
    const equity = block(element, 'Patrimônio');
    const returns = block(element, 'Rentabilidade acumulada');
    const row = equity.parentElement!;
    // jsdom has no layout: the stretched row of the closed cards measures 320 px.
    vi.spyOn(equity, 'offsetHeight', 'get').mockReturnValue(320);

    expect(row.className).not.toContain('lg:items-start');
    expect(equity.className).toContain('lg:min-h-(--closed-height)');
    expect(returns.className).toContain('lg:min-h-(--closed-height)');

    const stretched = () => {
      expect(row.className).not.toContain('lg:items-start');
      expect(row.style.getPropertyValue('--closed-height')).toBe('');
    };
    const onlyOneOpen = () => {
      expect(row.className).toContain('lg:items-start');
      expect(row.style.getPropertyValue('--closed-height')).toBe('320px');
    };

    button(equity, 'Ver tabela de dados').click();
    await stable();
    onlyOneOpen();

    // Opening the second table stretches both cards to one height again.
    vi.spyOn(equity, 'offsetHeight', 'get').mockReturnValue(900);
    button(returns, 'Ver tabela de dados').click();
    await stable();
    stretched();

    // Closing one of the two keeps the height measured with both closed, not the stretched 900 px.
    button(equity, 'Ocultar tabela de dados').click();
    await stable();
    onlyOneOpen();

    button(returns, 'Ocultar tabela de dados').click();
    await stable();
    stretched();

    // The next first open measures again, with both closed.
    vi.spyOn(equity, 'offsetHeight', 'get').mockReturnValue(340);
    button(returns, 'Ver tabela de dados').click();
    await stable();
    expect(row.className).toContain('lg:items-start');
    expect(row.style.getPropertyValue('--closed-height')).toBe('340px');
  });

  it('Rentabilidade acumulada: the TWR against CDI, Ibovespa and IPCA, an index without data said in text (B10)', async () => {
    await open();
    const element = await answer();
    const returns = block(element, 'Rentabilidade acumulada');

    expect(text(returns)).toContain('+ 9,84% ⓘ desde 05/01/2026 (TWR)');
    expect(text(returns)).toContain('Carteira CDI Ibovespa IPCA —');
    expect(text(returns)).toContain(
      'CDI no período + 11,52% ⓘ Ibovespa no período + 12,10% ⓘ IPCA no período — ' +
        'IPCA sem dado publicado para todo o período.',
    );
    expect(text(returns)).toContain('Não inclui proventos.');
    expect(label(returns)).toBe(
      'Rentabilidade acumulada de 05/01/2026 a 29/10/2026: carteira + 9,84%, CDI + 11,52%, ' +
        'Ibovespa + 12,10%, IPCA sem dado.',
    );
    // No toolbox nor download of the series (D59b): only the table of the page.
    expect(returns.querySelector('a[download]')).toBeNull();
  });

  it('Alocação: by class, or by sector with "Sem setor" and one color, switched by buttons with aria-pressed (B9)', async () => {
    await open();
    const element = await answer();
    const allocation = () =>
      block(element, 'Alocação por classe') ?? block(element, 'Alocação por setor');
    const items = () => [...allocation().querySelectorAll('li')].map(text);

    expect(items()).toEqual([
      'Ações 39,7% ⓘ R$ 6.655,00 ⓘ',
      'Cripto 24,5% ⓘ R$ 4.100,00 ⓘ',
      'ETFs 14,9% ⓘ R$ 2.496,00 ⓘ',
      'Renda fixa 11,9% ⓘ R$ 2.000,00 ⓘ',
      'FIIs 8,9% ⓘ R$ 1.492,50 ⓘ',
    ]);
    // The bars are drawn, the text says the same (handoff, "Alternativa acessível").
    const bar = allocation().querySelector('li [aria-hidden="true"] span') as HTMLElement;
    expect(bar.style.width).toBe('39.746%');
    expect(
      [...allocation().querySelector('li')!.querySelectorAll('button')].map((b) =>
        b.getAttribute('aria-label'),
      ),
    ).toEqual([
      'Como foi calculado: % de Ações na carteira',
      'Como foi calculado: Valor de mercado de Ações',
    ]);
    const group = allocation().querySelector('[role="group"]')!;
    expect(group.getAttribute('aria-label')).toBe('Agrupar alocação');
    expect(button(allocation(), 'Por classe').getAttribute('aria-pressed')).toBe('true');

    button(allocation(), 'Por setor').click();
    await stable();
    expect(text(allocation().querySelector('h2'))).toBe('Alocação por setor');
    expect(button(allocation(), 'Por setor').getAttribute('aria-pressed')).toBe('true');
    expect(items()).toEqual([
      'Petróleo, Gás e Biocombustíveis 21,0% ⓘ R$ 3.520,00 ⓘ',
      'Sem setor 79,0% ⓘ R$ 13.223,50 ⓘ',
    ]);
    const dots = [...allocation().querySelectorAll('li > span:first-child > span')];
    expect(dots.every((dot) => dot.className.includes('bg-chart-1'))).toBe(true);
  });

  it('a market block that fails shows its error alone, and "Tentar de novo" calls only it again (handoff, S1+)', async () => {
    await open();
    const element = await answer(LONGO, SUMMARY, POSITIONS, { evolution: 500 });
    const equity = block(element, 'Patrimônio');

    expect(text(equity.querySelector('[role="alert"]'))).toBe(
      'Não conseguimos carregar a evolução O resto da carteira continua disponível. Tentar de novo',
    );
    expect(element.querySelector('table')).not.toBeNull();
    expect(text(block(element, 'Rentabilidade acumulada'))).toContain('+ 9,84%');
    expect(handleError).not.toHaveBeenCalled();

    button(equity, 'Tentar de novo').click();
    flush(`${URL}/evolution`, EVOLUTION);
    await stable();
    expect(equity.querySelector('[role="alert"]')).toBeNull();
    expect(text(equity)).toContain('R$ 16.743,50');
  });

  it('reports a block failure the front did not expect (400)', async () => {
    await open();
    await answer(LONGO, SUMMARY, POSITIONS, { allocation: 400 });

    expect(handleError).toHaveBeenCalledTimes(1);
  });

  it('shows the skeleton of a slow block only after 300 ms, with its title (U7a)', async () => {
    await open();
    const element = await answer(LONGO, SUMMARY, POSITIONS, { performance: 'pending' });
    const returns = block(element, 'Rentabilidade acumulada');
    expect(text(returns)).toBe('Rentabilidade acumulada');

    await new Promise((resolve) => setTimeout(resolve, SKELETON_DELAY_MS + 20));
    await stable();
    expect(text(returns)).toBe('Rentabilidade acumulada Calculando a rentabilidade…');

    flush(`${URL}/performance`, PERFORMANCE);
  });

  it('shows the empty state of a portfolio without operations, without market blocks nor their calls', async () => {
    await open();
    const element = await answer(
      { ...LONGO, name: 'Testes FII', operationCount: 0, assetCount: 0, returns: undefined },
      { totalCost: derived('0'), realizedProfit: derived('0'), assetCount: 0 },
      [],
    );

    expect(element.textContent).toContain('Nenhuma operação ainda');
    expect(element.textContent).toContain('Esta carteira ainda não tem operações');
    expect(text(kpi(element, 'Ativos em carteira').parentElement)).toBe(
      'Ativos em carteira 0 Nenhuma posição',
    );
    expect(element.querySelector('app-market-block')).toBeNull();
    expect(element.querySelector('table')).toBeNull();
    expect(element.querySelector('#closed-title')).toBeNull();
  });

  it('shows the 404 page for a portfolio that does not exist or belongs to another user (RN02)', async () => {
    await open();
    const element = await answer(404);

    expect(text(element.querySelector('h1'))).toBe('Página não encontrada');
  });

  it('shows the whole error without the name when any call fails, and loads again on "Tentar de novo" (U7a)', async () => {
    await open();
    const element = await answer(LONGO, 500);

    expect(text(element.querySelector('[role="alert"] h2'))).toBe(
      'Não conseguimos carregar esta carteira',
    );
    expect(element.querySelector('h1')).toBeNull();

    expect(handleError).not.toHaveBeenCalled();

    element.querySelector<HTMLButtonElement>('[role="alert"] button')!.click();
    await stable();
    expect(document.activeElement?.id).toBe('detail-loading');

    // The loading region goes away with the answer: the focus moves on to the title (U7a).
    await answer();
    expect(text(element.querySelector('h1'))).toBe('Longo prazo');
    expect(document.activeElement?.tagName).toBe('H1');
  });

  it('also reports an answer the front did not expect (400), a bug of the front', async () => {
    await open();
    const element = await answer(LONGO, 400);

    expect(element.querySelector('[role="alert"]')).not.toBeNull();
    expect(handleError).toHaveBeenCalledTimes(1);
  });

  it('shows the skeleton only after 300 ms without an answer, with the titles of the new blocks (U5)', async () => {
    const element = await open();
    expect(element.textContent).not.toContain('Calculando posições');

    await new Promise((resolve) => setTimeout(resolve, SKELETON_DELAY_MS + 20));
    harness.detectChanges();
    expect(element.textContent).toContain('Calculando posições a partir das suas operações…');
    expect(text(element.querySelector('[aria-busy="true"]'))).toContain(
      'Patrimônio Rentabilidade acumulada Alocação por classe',
    );

    await answer();
  });
});

describe('detailSubtitle and returnCaption (microcopy, sections 11 and 13)', () => {
  it('counts operations and open positions, in the singular too, with the close when there is one', () => {
    expect(detailSubtitle({ ...LONGO, operationCount: 1, assetCount: 1 })).toBe(
      '1 operação · 1 ativo',
    );
    expect(detailSubtitle({ ...LONGO, operationCount: 3, assetCount: 0 })).toBe(
      '3 operações · nenhuma posição aberta',
    );
    expect(detailSubtitle({ ...LONGO, operationCount: 0, assetCount: 0 }, SUMMARY)).toBe(
      'Nenhuma operação ainda',
    );
    expect(detailSubtitle(LONGO, { ...SUMMARY, marketData: { ...MARKET, closeDate: null } })).toBe(
      '11 operações · 6 ativos · Sem fechamento da B3 carregado ainda.',
    );
  });

  it('says the CDI of the same window, "—" without it', () => {
    const total = LONGO.returns!.total!;
    expect(returnCaption({ ...total, cdi: null }, true)).toBe(
      'Desde 05/01/2026 · CDI no período —',
    );
  });
});
