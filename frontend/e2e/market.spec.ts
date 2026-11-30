import { Page, Response, expect, test } from '@playwright/test';
import { kpi, openDataTables, openLongoPrazo, seriousViolations, signIn } from './support';

// S1+ (D64, W5): the List and the Detail with the market numbers, against the real API and the seed, whose quotes and
// indexes go up to its last trading day (BD-4). The screen is checked against the answers of the API: the front
// formats, the backend computes (D28). Number() and Intl here are test code, not src/app.

// Intl formats the decimal string itself, as the app does, so a value ending in 5 rounds the same way on both sides.
const decimal = (value: string) => value as Intl.StringNumericLiteral;
const money = (value: string) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(decimal(value));
const signedPercent = (value: string, places = 2) =>
  `${new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: places,
    maximumFractionDigits: places,
    signDisplay: 'exceptZero',
  })
    .format(decimal(value))
    .replace('+', '+ ')
    .replace('-', '− ')}%`;
const date = (iso: string) => iso.split('-').reverse().join('/');
/**
 * The texts in this order, whatever the whitespace between the elements. A RegExp is matched against the raw text
 * (Playwright normalizes only string expectations), so every space also matches the no-break space of Intl.
 */
const seq = (...parts: string[]) =>
  new RegExp(
    parts.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s/g, '\\s')).join('\\s*'),
  );
/** The answer of a call, failing with its status (not a timeout) when the API errs. */
const json = async (response: Promise<Response>) => {
  const answer = await response;
  expect(answer.status(), answer.url()).toBe(200);
  return answer.json();
};
const api = (page: Page, path: RegExp) =>
  page.waitForResponse((r) => path.test(new URL(r.url()).pathname));

test('the List shows "Patrimônio somado" and, on each card, the equity and the returns of the API (B8, B10)', async ({
  page,
}) => {
  const totalsResponse = api(page, /\/portfolios\/totals$/);
  const listResponse = api(page, /\/portfolios$/);
  await signIn(page);
  const totals = await json(totalsResponse);
  const list: { name: string; equity?: { value: string }; returns?: Record<string, never> }[] =
    await json(listResponse);

  await expect(page.getByText('Patrimônio somado:')).toContainText(
    seq(
      `Patrimônio somado: ${money(totals.equity.value)}`,
      'ⓘ',
      `· fechamento de ${date(totals.marketData.closeDate)} · B3`,
    ),
  );

  const card = (name: string) =>
    page.getByRole('listitem').filter({ has: page.getByRole('link', { name, exact: true }) });
  const longTerm = list.find((p) => p.name === 'Longo prazo')!;
  const returns = longTerm.returns as unknown as {
    total: { value: { value: string }; from: string };
    last12MonthsUnavailableReason?: string;
  };
  await expect(card('Longo prazo')).toContainText(
    seq('Patrimônio', money(longTerm.equity!.value), 'valor de mercado'),
  );
  await expect(card('Longo prazo')).toContainText(
    seq(
      'Rentabilidade total',
      signedPercent(returns.total.value.value),
      `desde ${date(returns.total.from)}`,
    ),
  );
  // "Longo prazo" starts in 2026: less than 12 months of history (SHORT_HISTORY).
  expect(returns.last12MonthsUnavailableReason).toBe('SHORT_HISTORY');
  await expect(card('Longo prazo')).toContainText(
    seq('Rentabilidade 12 meses', '—', 'menos de 12 meses'),
  );
  await expect(card('Testes FII')).toContainText(
    'Lance a primeira operação para ver patrimônio e rentabilidade.',
  );
  await expect(
    page.getByText('Não inclui proventos; renda fixa e cripto pelo custo.'),
  ).toBeVisible();

  // The ⓘ of "Patrimônio somado" sums the equity of each portfolio (USER_EQUITY).
  await page.getByRole('button', { name: 'Como foi calculado: Patrimônio somado' }).click();
  const panel = page.getByRole('dialog', { name: 'Como foi calculado' });
  await expect(panel).toContainText(
    'Patrimônio somado = soma do patrimônio de todas as suas carteiras',
  );
  await expect(panel).toContainText('Carteira · ver cálculo do patrimônio');
  await panel.getByRole('button', { name: 'Fechar' }).click();
});

test('the Detail shows the indicators, the market columns, the allocation and the two charts of the API (B8–B11)', async ({
  page,
}) => {
  test.setTimeout(60_000);
  const summaryResponse = api(page, /\/summary$/);
  const positionsResponse = api(page, /\/positions$/);
  const allocationResponse = api(page, /\/allocation$/);
  const evolutionResponse = api(page, /\/evolution$/);
  const performanceResponse = api(page, /\/performance$/);
  await openLongoPrazo(page);
  const summary = await json(summaryResponse);
  const positions: {
    asset: { ticker: string | null; displayName: string };
    marketValue: { value: string } | null;
    unrealizedProfitPercent: { value: string } | null;
    portfolioWeight: { value: string } | null;
    unavailableReason?: string;
  }[] = await json(positionsResponse);
  const allocation = await json(allocationResponse);
  const evolution = await json(evolutionResponse);
  const performance = await json(performanceResponse);

  // Header and indicators: the close of the B3 and the TWR since the first operation.
  await expect(
    page.getByText(
      `11 operações · 6 ativos · fechamento de ${date(summary.marketData.closeDate)} · B3`,
    ),
  ).toBeVisible();
  const total = performance.total;
  await expect(kpi(page, 'Rentabilidade total')).toHaveText(signedPercent(total.value.value));
  await expect(kpi(page, 'Rentabilidade 12 meses')).toHaveText('—');
  await expect(
    page.getByText(`Desde ${date(total.from)} · CDI no período ${signedPercent(total.cdi.value)}`),
  ).toBeVisible();
  await expect(page.getByText('A carteira começou em')).toContainText(
    /\d{2}\/\d{2}\/\d{4}; o valor aparece a partir de \d{2}\/\d{2}\/\d{4}\./,
  );

  // Market columns of B8: PETR4 by its close, BTC by its cost ("pelo custo", "sem cotação", D55).
  const table = page.getByRole('table', { name: 'Posições abertas, agrupadas por classe' });
  const petr4 = positions.find((p) => p.asset.ticker === 'PETR4')!;
  await expect(table.getByRole('row').filter({ hasText: 'PETR4' })).toContainText(
    seq(
      money(petr4.marketValue!.value),
      'ⓘ',
      signedPercent(petr4.unrealizedProfitPercent!.value, 1),
      'ⓘ',
    ),
  );
  const btc = positions.find((p) => p.asset.ticker === 'BTC')!;
  expect(btc.unavailableReason).toBe('NO_QUOTE');
  await expect(table.getByRole('row').filter({ hasText: 'BTC' })).toContainText(
    /pelo custo\s*sem cotação/,
  );
  await expect(table.getByRole('row').filter({ hasText: /^\s*Total/ })).toContainText(
    seq(money(summary.equity.value), 'ⓘ', '100%'),
  );
  const stocks = allocation.byClass.find((c: { assetType: string }) => c.assetType === 'STOCK');
  const stocksShare = new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(decimal(stocks.percent.value));
  await expect(table.getByRole('rowgroup').filter({ hasText: 'Ações ·' }).first()).toContainText(
    `Ações · ${stocksShare}% da carteira`,
  );

  // Allocation by class, then by sector: one item per group, read as text (handoff, accessible alternative).
  const allocationBlock = page.locator('app-market-block').filter({
    has: page.getByRole('group', { name: 'Agrupar alocação' }),
  });
  await expect(allocationBlock.getByRole('listitem')).toHaveCount(allocation.byClass.length);
  await expect(allocationBlock.getByRole('listitem').first()).toContainText(
    seq('Ações', `${stocksShare}%`),
  );
  await allocationBlock.getByRole('button', { name: 'Por setor' }).click();
  await expect(allocationBlock.getByRole('heading', { name: 'Alocação por setor' })).toBeVisible();
  await expect(allocationBlock.getByRole('button', { name: 'Por setor' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(allocationBlock.getByRole('listitem')).toHaveCount(allocation.bySector.length);
  await expect(allocationBlock).toContainText('Sem setor');

  // The two charts are drawn (ECharts in SVG), each behind a role="img" with its summary and a table of its points.
  const charts = page.getByRole('img', {
    name: /^(Patrimônio e valor aplicado|Rentabilidade acumulada) de/,
  });
  await expect(charts).toHaveCount(2);
  await expect(charts.first().locator('svg path').first()).toBeAttached();
  await page.getByRole('button', { name: 'Ver tabela de dados' }).first().click();
  const evolutionTable = page.getByRole('table', {
    name: 'Patrimônio e valor aplicado no fechamento de cada mês',
  });
  await expect(evolutionTable.getByRole('row')).toHaveCount(evolution.points.length + 1);
  const last = evolution.points.at(-1);
  await expect(evolutionTable.getByRole('row').last()).toContainText(money(last.equity));
  // No download of the series (D59b). The toolbox is not even registered (echarts.ts); line.chart.spec.ts guards it.
  await expect(page.locator('a[download]')).toHaveCount(0);

  // "Como foi calculado" of the TWR: quotas, notes (P) and (E) and footer (C) (microcopy, 13.3 and 13.4).
  await page
    .getByRole('button', { name: 'Como foi calculado: Rentabilidade (TWR)' })
    .first()
    .click();
  const panel = page.getByRole('dialog', { name: 'Como foi calculado' });
  await expect(panel).toContainText('Rentabilidade = (cota no fim ÷ cota no início − 1) × 100');
  await expect(panel).toContainText('Cota no início');
  await expect(panel).toContainText('Não inclui proventos');
  await expect(panel).toContainText('não são ajustados por desdobramento ou grupamento');
  await expect(panel).toContainText('dos fechamentos da B3.');
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`List and Detail with market data have no serious or critical WCAG 2.1 AA violation (${colorScheme})`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    await signIn(page);
    await expect(page.getByText('Patrimônio somado:')).toBeVisible();
    expect(await seriousViolations(page)).toEqual([]);

    await page.getByRole('link', { name: 'Longo prazo', exact: true }).click();
    await openDataTables(page);
    await page.getByRole('button', { name: 'Por setor' }).click();
    await expect(page.getByRole('heading', { name: 'Alocação por setor' })).toBeVisible();
    expect(await seriousViolations(page)).toEqual([]);
  });
}
