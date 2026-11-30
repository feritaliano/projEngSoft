import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ErrorHandler } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideApiConfiguration } from '../../api/api-configuration';
import {
  AssetDto,
  AssetPerformance,
  AssetQuotes,
  DerivedValue,
  MarketPeriod,
  PortfolioDto,
} from '../../api/models';
import { CDI, IBOV, IPCA } from '../../../testing/derived-values';
import { chartTesting } from '../../../testing/charts';
import { text } from '../../../testing/text';
import { SKELETON_DELAY_MS } from '../../shared/ui/load-error';
import { ECHARTS_LOADER } from '../../shared/charts/chart-figure';
import { AssetPage, periodNotes } from './asset-page';

const API = 'http://api.test';
const URL = `${API}/api/v1/assets/PETR4`;

const PETR4: AssetDto = {
  id: 'a-petr4',
  ticker: 'PETR4',
  assetType: 'STOCK',
  displayName: 'PETR4',
  issuer: 'Petróleo Brasileiro S.A. – Petrobras',
  sector: 'Petróleo, Gás e Biocombustíveis',
};
const MARKET = { closeDate: '2026-10-29', source: 'B3_COTAHIST' as const };
const derived = (value: string, formulaCode: DerivedValue['formulaCode']): DerivedValue => ({
  value,
  formulaCode,
  asOf: '2026-10-30',
  inputs: [],
});
const QUOTES: AssetQuotes = {
  period: 'P1Y',
  lastClose: { value: '35.2', date: '2026-10-29', source: 'B3_COTAHIST' },
  dayChangePercent: derived('1.1494', 'ASSET_DAY_CHANGE_PERCENT'),
  marketData: MARKET,
  series: [
    { date: '2025-10-30', close: '30.1' },
    { date: '2026-10-29', close: '35.2' },
  ],
};
const comparison = (value: string, from: string, ipca: DerivedValue | null = IPCA) => ({
  from,
  to: '2026-10-29',
  value: derived(value, 'ASSET_RETURN'),
  cdi: CDI,
  ibov: IBOV,
  ipca,
});
// Like the seed (closes since 02/01/2025): 24 months and 5 years are longer than the history (SHORT_HISTORY).
const PERFORMANCE: AssetPerformance = {
  period: 'P1Y',
  marketData: MARKET,
  periods: [
    { period: 'P1M', comparison: comparison('3.21', '2026-09-29') },
    { period: 'P6M', comparison: comparison('-10.4', '2026-04-29') },
    { period: 'P1Y', comparison: comparison('15.04', '2025-10-29', null) },
    { period: 'P2Y', comparison: null, unavailableReason: 'SHORT_HISTORY' },
    { period: 'P5Y', comparison: null, unavailableReason: 'SHORT_HISTORY' },
  ],
  series: [
    { date: '2025-10-30', value: '0', cdi: '0', ibov: '0', ipca: '0' },
    { date: '2026-10-29', value: '15.04', cdi: '11.52', ibov: '12.1', ipca: null },
  ],
};

// jsdom has no modal <dialog> (explainer, portfolio picker); the E2E opens them in the browser.
beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false;
  };
});

describe('AssetPage (frame 8: C2 and C3, D64)', () => {
  let http: HttpTestingController;
  let harness: RouterTestingHarness;
  let handleError: ReturnType<typeof vi.fn>;
  let loadCharts: () => Promise<unknown>;

  const market = (path: 'quotes' | 'performance', period: MarketPeriod = 'P1Y') =>
    http.expectOne(
      (r) => r.url === `${URL}/${path}` && r.params.get('period') === period,
      `${path} ${period}`,
    );
  const reply = (path: 'quotes' | 'performance', body: object | number, period?: MarketPeriod) => {
    const request = market(path, period);
    if (typeof body === 'number')
      request.flush({ status: body }, { status: body, statusText: 'Error' });
    else request.flush(body);
  };
  const stable = async () => {
    await harness.fixture.whenStable();
    return harness.routeNativeElement as HTMLElement;
  };
  /** The asset, then its two market blocks. */
  const open = async (
    asset: AssetDto | number = PETR4,
    quotes: AssetQuotes | number | 'pending' = QUOTES,
    performance: AssetPerformance | number | 'pending' = PERFORMANCE,
  ) => {
    harness = await RouterTestingHarness.create('/ativos/PETR4');
    const request = http.expectOne(URL);
    if (typeof asset === 'number')
      request.flush({ status: asset }, { status: asset, statusText: 'Error' });
    else request.flush(asset);
    if (typeof asset === 'object' && asset.assetType === 'STOCK') {
      if (quotes !== 'pending') reply('quotes', quotes);
      if (performance !== 'pending') reply('performance', performance);
    }
    return stable();
  };
  const button = (element: Element, name: string) =>
    [...element.querySelectorAll('button')].find(
      (b) => (b.getAttribute('aria-label') ?? text(b)) === name,
    )!;
  const block = (element: HTMLElement, heading: string) =>
    [...element.querySelectorAll('app-market-block')].find(
      (b) => text(b.querySelector('h2')) === heading,
    ) as HTMLElement;
  const group = (element: HTMLElement, name: string) =>
    element.querySelector(`[role="group"][aria-label="${name}"]`)!;
  const pressed = (element: HTMLElement, name: string) =>
    [...group(element, name).querySelectorAll('button[aria-pressed="true"]')].map(text);
  const plain = (value: string | null | undefined) => value?.replace(/\s/g, ' ');

  beforeEach(() => {
    handleError = vi.fn();
    // As chartTesting(): ECharts never loads, unless a test makes it fail.
    loadCharts = () => new Promise(() => undefined);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideApiConfiguration(API),
        provideRouter([
          { path: 'ativos/:ticker', component: AssetPage },
          { path: 'ativos', children: [] },
        ]),
        { provide: ErrorHandler, useValue: { handleError } },
        chartTesting(),
        { provide: ECHARTS_LOADER, useValue: () => loadCharts() },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('shows the asset with its last close, the change of the day and the date and source of the close (C2)', async () => {
    const element = await open();

    expect(text(element.querySelector('nav'))).toBe('Ativos / PETR4');
    expect(element.querySelector('nav a')?.getAttribute('href')).toBe('/ativos');
    expect(text(element.querySelector('h1'))).toBe('PETR4');
    expect(text(element.querySelector('app-badge'))).toBe('Ação');
    expect(element.textContent).toContain(
      'Petróleo Brasileiro S.A. – Petrobras · Petróleo, Gás e Biocombustíveis',
    );
    const price = element.querySelector('.text-heading-lg.tabular-nums');
    expect(plain(text(price))).toBe('R$ 35,20');
    const day = [...element.querySelectorAll('span')].find((s) => text(s).endsWith('no dia'))!;
    expect(text(day)).toBe('+ 1,15% no dia');
    expect(day.className).toContain('text-positive');
    expect(button(element, 'Como foi calculado: Variação no dia')).toBeDefined();
    expect(element.textContent).toContain('Fechamento de 29/10/2026 · B3');
    // No C4 (Indicadores), C8 (Imóveis), dividends nor download or export of the series (D64b, D59b).
    expect(element.querySelector('a[download]')).toBeNull();
    const controls = [...element.querySelectorAll('a, button')].map(
      (c) => c.getAttribute('aria-label') ?? text(c),
    );
    expect(controls.filter((name) => /baixar|exportar|download|csv|xlsx/i.test(name))).toEqual([]);
    expect(element.textContent).not.toMatch(
      /Indicadores|Imóveis|Dividendos|Na sua carteira|em breve/,
    );
  });

  it('shows "—" for the change of the first trading day, without ⓘ', async () => {
    const element = await open(PETR4, { ...QUOTES, dayChangePercent: null });

    expect(element.textContent).toContain('— no dia');
    expect(button(element, 'Como foi calculado: Variação no dia')).toBeUndefined();
  });

  it('Cotação: the chart of 1A with its summary and table, another period calling only the quotes again', async () => {
    const element = await open();
    const quotes = block(element, 'Cotação');

    expect(pressed(element, 'Período da cotação')).toEqual(['1A']);
    expect([...group(element, 'Período da cotação').querySelectorAll('button')].map(text)).toEqual([
      '1M',
      '6M',
      '1A',
      '2A',
      '5A',
      'Máx',
    ]);
    expect(plain(quotes.querySelector('[role="img"]')?.getAttribute('aria-label'))).toBe(
      'Fechamento de PETR4 de 30/10/2025 a 29/10/2026: de R$ 30,10 a R$ 35,20.',
    );
    expect(text(quotes)).toContain('Fonte: B3, séries históricas (COTAHIST).');
    button(quotes, 'Ver tabela de dados').click();
    await stable();
    expect(text(quotes.querySelector('caption'))).toBe(
      'Fechamento diário de PETR4 no período de 12 meses',
    );

    const six = button(group(element, 'Período da cotação'), '6M');
    six.focus();
    six.click();
    await stable();
    expect(pressed(element, 'Período da cotação')).toEqual(['6M']);
    // Only the chart goes back to loading: the header keeps the last close and the focus stays on the button.
    expect(plain(element.textContent)).toContain('R$ 35,20');
    expect(document.activeElement).toBe(six);
    reply('quotes', { ...QUOTES, period: 'P6M' }, 'P6M');
    await stable();
    expect(text(block(element, 'Cotação').querySelector('caption'))).toBe(
      'Fechamento diário de PETR4 no período de 6 meses',
    );
  });

  it('Rentabilidade: the cards of 12 meses against Ibovespa, CDI and IPCA, the chart and an index without data (C3)', async () => {
    const element = await open();

    expect(pressed(element, 'Período da rentabilidade')).toEqual(['12 meses']);
    const cards = [...element.querySelectorAll('dl > div')].map(text);
    expect(cards).toEqual([
      'PETR4 em 12 meses + 15,0% Como foi calculado',
      'Ibovespa em 12 meses + 12,1% Fonte: B3',
      'CDI em 12 meses + 11,5% Fonte: Banco Central (SGS)',
      'IPCA em 12 meses — Fonte: Banco Central (SGS)',
    ]);
    expect(button(element, 'Como foi calculado: Rentabilidade de PETR4')).toBeDefined();
    const returns = block(element, 'Rentabilidade acumulada em 12 meses');
    expect(text(returns)).toContain('de 29/10/2025 a 29/10/2026');
    expect(returns.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe(
      'Rentabilidade acumulada em 12 meses, de 29/10/2025 a 29/10/2026: PETR4 + 15,04%, Ibovespa + 12,10%, ' +
        'CDI + 11,52%, IPCA sem dado.',
    );
    expect(text(returns)).toContain('IPCA sem dado publicado para todo o período.');
    // The table below is the alternative of this chart (microcopy, 13.6).
    expect(button(returns, 'Ver tabela de dados')).toBeUndefined();
    expect(text(returns)).toContain('Ver tabela abaixo.');
  });

  it('Rentabilidade por período: every window at once, "—" for a window longer than the history, with the notes', async () => {
    const element = await open();
    const section = element.querySelector('section[aria-labelledby="periods-title"]')!;

    expect(text(section.querySelector('p'))).toBe(
      'Até 29/10/2026. Comparação com o Ibovespa, o CDI e o IPCA no mesmo período.',
    );
    expect([...section.querySelectorAll('thead th')].map(text)).toEqual([
      'Período',
      'PETR4',
      'Ibovespa',
      'CDI',
      'IPCA',
    ]);
    expect([...section.querySelectorAll('tbody tr')].map(text)).toEqual([
      '1 mês + 3,2% ⓘ + 12,1% ⓘ + 11,5% ⓘ + 3,6% ⓘ',
      '6 meses − 10,4% ⓘ + 12,1% ⓘ + 11,5% ⓘ + 3,6% ⓘ',
      '12 meses + 15,0% ⓘ + 12,1% ⓘ + 11,5% ⓘ —',
      '24 meses — — — —',
      '5 anos — — — —',
    ]);
    expect(section.querySelector('tbody tr:nth-child(2) td span')?.className).toContain(
      'text-negative',
    );
    expect(
      [...section.querySelectorAll('tbody tr:first-child button')].map((b) =>
        b.getAttribute('aria-label'),
      ),
    ).toEqual([
      'Como foi calculado: Rentabilidade de PETR4',
      'Como foi calculado: Ibovespa no período',
      'Como foi calculado: CDI no período',
      'Como foi calculado: IPCA no período',
    ]);
    expect(text(section)).toContain(
      'Sem fechamentos suficientes para 24 meses e 5 anos: o histórico do ativo no sistema é menor que a janela.',
    );
    expect(text(section)).toContain('IPCA sem dado publicado para todo o período.');
    // It scrolls sideways on a phone: a named region the keyboard can focus.
    const region = section.querySelector('[role="region"]')!;
    expect(region.getAttribute('aria-labelledby')).toBe('periods-title');
    expect(region.getAttribute('tabindex')).toBe('0');
  });

  it('a chip switches the cards at once and only the chart reloads; a short window shows "—" and the note (13.5)', async () => {
    const element = await open();
    const chip = button(group(element, 'Período da rentabilidade'), '24 meses');
    chip.click();
    await stable();

    expect(pressed(element, 'Período da rentabilidade')).toEqual(['24 meses']);
    expect([...element.querySelectorAll('dl > div dd:first-of-type')].map(text)).toEqual([
      '—',
      '—',
      '—',
      '—',
    ]);
    expect(block(element, 'Rentabilidade acumulada em 24 meses')).toBeDefined();
    reply('performance', { ...PERFORMANCE, period: 'P2Y', series: [] }, 'P2Y');
    await stable();
    expect(text(block(element, 'Rentabilidade acumulada em 24 meses'))).toContain(
      'Sem fechamentos suficientes para 24 meses: o histórico do ativo no sistema é menor que a janela.',
    );
    expect(
      block(element, 'Rentabilidade acumulada em 24 meses').querySelector('[role="img"]'),
    ).toBeNull();
  });

  it('a chart that does not draw says where the same numbers are: its data table, or the table by period (12)', async () => {
    loadCharts = () => Promise.reject(new TypeError('Failed to fetch dynamically imported module'));
    const element = await open();
    // ngx-echarts starts the chart in a timeout after the view.
    await new Promise((resolve) => setTimeout(resolve, 10));
    await stable();

    expect(text(block(element, 'Cotação').querySelector('[role="alert"]'))).toBe(
      'Não conseguimos desenhar o gráfico. Os mesmos dados estão em “Ver tabela de dados”.',
    );
    expect(
      text(block(element, 'Rentabilidade acumulada em 12 meses').querySelector('[role="alert"]')),
    ).toBe(
      'Não conseguimos desenhar o gráfico. Os mesmos números estão na tabela “Rentabilidade por período”, abaixo.',
    );
  });

  it('an asset of the B3 without any close (NO_QUOTE): "sem cotação", "—" and the text in place of both charts', async () => {
    const noQuote = { comparison: null, unavailableReason: 'NO_QUOTE' as const };
    const element = await open(
      PETR4,
      {
        ...QUOTES,
        lastClose: null,
        dayChangePercent: null,
        unavailableReason: 'NO_QUOTE',
        series: [],
      },
      {
        ...PERFORMANCE,
        periods: PERFORMANCE.periods.map(({ period }) => ({ period, ...noQuote })),
        series: [],
        unavailableReason: 'NO_QUOTE',
      },
    );

    // "sem cotação" in place of the price, "—" in the cards and the table (microcopy, 12 and 13.5).
    expect(element.textContent).toContain('sem cotação');
    expect(element.textContent).not.toContain('R$');
    expect([...element.querySelectorAll('dl > div dd:first-of-type')].map(text)).toEqual([
      '—',
      '—',
      '—',
      '—',
    ]);
    expect(
      [...element.querySelectorAll('section[aria-labelledby="periods-title"] tbody tr')].map(text),
    ).toEqual([
      '1 mês — — — —',
      '6 meses — — — —',
      '12 meses — — — —',
      '24 meses — — — —',
      '5 anos — — — —',
    ]);

    expect(element.querySelector('[role="img"]')).toBeNull();
    expect(text(block(element, 'Cotação'))).toContain(
      'Ainda não há fechamento da B3 deste ativo no sistema.',
    );
    expect(text(block(element, 'Rentabilidade acumulada em 12 meses'))).toContain(
      'Ainda não há fechamento da B3 deste ativo no sistema.',
    );
  });

  it('says when no close of the B3 was loaded yet (microcopy, 13.5)', async () => {
    const element = await open(PETR4, {
      ...QUOTES,
      lastClose: null,
      dayChangePercent: null,
      series: [],
      marketData: { ...MARKET, closeDate: null },
    });

    expect(element.textContent).toContain('Sem fechamento da B3 carregado ainda.');
  });

  it('a market block that fails shows its error alone, and "Tentar de novo" calls only it again (handoff, S1+)', async () => {
    const element = await open(PETR4, 500);
    const quotes = block(element, 'Cotação');

    expect(text(quotes.querySelector('[role="alert"]'))).toBe(
      'Não conseguimos carregar a cotação O resto da página continua disponível. Tentar de novo',
    );
    expect(element.querySelector('h1')).not.toBeNull();
    expect(element.querySelector('section[aria-labelledby="periods-title"]')).not.toBeNull();
    expect(handleError).not.toHaveBeenCalled();

    button(quotes, 'Tentar de novo').click();
    reply('quotes', QUOTES);
    await stable();
    expect(quotes.querySelector('[role="alert"]')).toBeNull();
    expect(plain(element.textContent)).toContain('R$ 35,20');
  });

  it('both market calls failing is the error of the screen; "Tentar de novo" loads it all again (handoff, S1+)', async () => {
    const element = await open(PETR4, 500, 500);

    expect(text(element.querySelector('[role="alert"] h2'))).toBe('Não conseguimos carregar PETR4');
    expect(text(element.querySelector('[role="alert"] p'))).toBe(
      'O servidor teve um problema. Tente de novo em instantes.',
    );
    expect(element.querySelector('h1')).toBeNull();

    button(element, 'Tentar de novo').click();
    await stable();
    expect(document.activeElement?.id).toBe('asset-loading');
    http.expectOne(URL).flush(PETR4);
    reply('quotes', QUOTES);
    reply('performance', PERFORMANCE);
    await stable();
    expect(text(element.querySelector('h1'))).toBe('PETR4');
    expect(document.activeElement?.tagName).toBe('H1');
  });

  it('only the Rentabilidade failing: its block shows the error, no cards nor table, the retry calls only it', async () => {
    const element = await open(PETR4, QUOTES, 500);
    const returns = block(element, 'Rentabilidade acumulada em 12 meses');

    expect(text(returns.querySelector('[role="alert"]'))).toBe(
      'Não conseguimos calcular a rentabilidade O resto da página continua disponível. Tentar de novo',
    );
    expect(element.querySelector('h1')).not.toBeNull();
    expect(element.querySelector('dl')).toBeNull();
    expect(element.querySelector('section[aria-labelledby="periods-title"]')).toBeNull();
    expect(handleError).not.toHaveBeenCalled();

    button(returns, 'Tentar de novo').click();
    reply('performance', PERFORMANCE, 'P1Y');
    await stable();
    expect(returns.querySelector('[role="alert"]')).toBeNull();
    expect(element.querySelector('section[aria-labelledby="periods-title"]')).not.toBeNull();
  });

  it('a period that fails after the first load is the error of its block only, even both (handoff, S1+)', async () => {
    const element = await open();
    button(group(element, 'Período da cotação'), '6M').click();
    reply('quotes', 500, 'P6M');
    button(group(element, 'Período da rentabilidade'), '24 meses').click();
    reply('performance', 500, 'P2Y');
    await stable();

    // The page stays: header, both block errors, and the cards and table that `periods` already brought.
    expect(text(element.querySelector('h1'))).toBe('PETR4');
    expect(block(element, 'Cotação').querySelector('[role="alert"]')).not.toBeNull();
    const returns = block(element, 'Rentabilidade acumulada em 24 meses');
    expect(returns.querySelector('[role="alert"]')).not.toBeNull();
    expect(text(element.querySelector('dl > div dt'))).toBe('PETR4 em 24 meses');
    expect(element.querySelector('section[aria-labelledby="periods-title"]')).not.toBeNull();

    button(returns, 'Tentar de novo').click();
    reply('performance', { ...PERFORMANCE, period: 'P2Y', series: [] }, 'P2Y');
    await stable();
    expect(returns.querySelector('[role="alert"]')).toBeNull();
  });

  it('reports a market answer the front did not expect (4xx), a bug of the front', async () => {
    await open(PETR4, 400, PERFORMANCE);
    expect(handleError).toHaveBeenCalledTimes(1);
  });

  it('shows the error of the screen when the asset fails (5xx), without reporting it', async () => {
    const element = await open(500);
    expect(text(element.querySelector('[role="alert"] h2'))).toBe('Não conseguimos carregar PETR4');
    expect(handleError).not.toHaveBeenCalled();
  });

  it('also reports an answer the front did not expect (400), a bug of the front', async () => {
    const element = await open(400);
    expect(element.querySelector('[role="alert"]')).not.toBeNull();
    expect(handleError).toHaveBeenCalledTimes(1);
  });

  it('shows the 404 page for an unknown ticker', async () => {
    const element = await open(404);
    expect(text(element.querySelector('h1'))).toBe('Página não encontrada');
    expect(handleError).not.toHaveBeenCalled();
  });

  it('shows the 404 page for crypto, without market calls: no asset page until S11 (D55)', async () => {
    const element = await open({
      ...PETR4,
      ticker: 'BTC',
      assetType: 'CRYPTO',
      displayName: 'Bitcoin',
    });
    expect(text(element.querySelector('h1'))).toBe('Página não encontrada');
  });

  it('shows the skeleton only after 300 ms: "Carregando PETR4…", then the blocks with their titles (U7a)', async () => {
    harness = await RouterTestingHarness.create('/ativos/PETR4');
    const element = harness.routeNativeElement as HTMLElement;
    expect(element.textContent).not.toContain('Carregando');
    await new Promise((resolve) => setTimeout(resolve, SKELETON_DELAY_MS + 20));
    harness.detectChanges();
    expect(element.textContent).toContain('Carregando PETR4…');

    http.expectOne(URL).flush(PETR4);
    await stable();
    // Name and class from the catalog while the market calls run.
    expect(text(element.querySelector('h1'))).toBe('PETR4');
    await new Promise((resolve) => setTimeout(resolve, SKELETON_DELAY_MS + 20));
    await stable();
    expect(text(block(element, 'Cotação'))).toContain('Carregando a cotação…');
    expect(text(block(element, 'Rentabilidade acumulada em 12 meses'))).toContain(
      'Calculando a rentabilidade…',
    );
    reply('quotes', QUOTES);
    reply('performance', PERFORMANCE);
  });

  it('"Lançar operação" asks which portfolio when there are more (C1, frame 7)', async () => {
    const element = await open();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const portfolio = (id: string, name: string): PortfolioDto => ({
      id,
      name,
      operationCount: 1,
      assetCount: 1,
      lastTradeDate: null,
    });

    button(element, 'Lançar operação').click();
    http
      .expectOne(`${API}/api/v1/portfolios`)
      .flush([portfolio('p1', 'Longo prazo'), portfolio('p2', 'Dividendos')]);
    await stable();
    const dialog = element.querySelector('app-portfolio-picker')!;
    expect(text(dialog.querySelector('h2'))).toBe('Em qual carteira lançar PETR4?');
    button(dialog, 'Continuar').click();
    await stable();
    expect(navigate).toHaveBeenCalledWith(['/carteiras', 'p1', 'operacoes', 'nova'], {
      state: { asset: PETR4 },
    });
  });

  it('"Lançar operação" says next to the button that the portfolios could not be read (U7a)', async () => {
    const element = await open();
    button(element, 'Lançar operação').click();
    http.expectOne(`${API}/api/v1/portfolios`).flush(null, { status: 500, statusText: 'Error' });
    await stable();

    expect(text(element.querySelector('[role="alert"]'))).toBe(
      'Não conseguimos carregar suas carteiras. Tente de novo em instantes.',
    );
    expect(element.querySelector('h1')).not.toBeNull();
  });
});

describe('periodNotes (microcopy, 13.5)', () => {
  it('joins the short windows with comma and "e", then each index without data once', () => {
    expect(periodNotes(PERFORMANCE)).toEqual([
      'Sem fechamentos suficientes para 24 meses e 5 anos: o histórico do ativo no sistema é menor que a janela.',
      'IPCA sem dado publicado para todo o período.',
    ]);
    const three = {
      ...PERFORMANCE,
      periods: PERFORMANCE.periods.map((p) =>
        p.period === 'P1Y'
          ? { period: p.period, comparison: null, unavailableReason: 'SHORT_HISTORY' as const }
          : p,
      ),
    };
    expect(periodNotes(three)[0]).toBe(
      'Sem fechamentos suficientes para 12 meses, 24 meses e 5 anos: o histórico do ativo no sistema é menor que a janela.',
    );
    expect(periodNotes({ ...PERFORMANCE, periods: PERFORMANCE.periods.slice(0, 2) })).toEqual([]);
  });
});
