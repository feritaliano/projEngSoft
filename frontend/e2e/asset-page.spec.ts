import { Page, expect, test } from '@playwright/test';
import {
  date,
  json,
  money,
  openLongoPrazo,
  seq,
  seriousViolations,
  signIn,
  signedPercent,
} from './support';

// S1+ (D64, W6): the asset page with C2 and C3 only, against the real API and the seed, whose PETR4 has closes from
// 02/01/2025 on (BD-4). The screen is checked against the answers of the API: the front formats, the backend computes.

interface Comparison {
  from: string;
  to: string;
  value: { value: string };
  cdi: { value: string } | null;
  ibov: { value: string } | null;
  ipca: { value: string } | null;
}
interface Performance {
  periods: { period: string; comparison: Comparison | null; unavailableReason?: string }[];
}

/** The answer of a market call of the asset page for a window. */
const market = (page: Page, path: 'quotes' | 'performance', period = 'P1Y') =>
  page.waitForResponse((r) => {
    const url = new URL(r.url());
    return (
      url.pathname.endsWith(`/assets/PETR4/${path}`) && url.searchParams.get('period') === period
    );
  });
const cell = (value: { value: string } | null | undefined) =>
  value ? signedPercent(value.value, 1) : '—';

test('the catalog opens the page of PETR4: last close, change of the day, Cotação and Rentabilidade of the API (C2, C3)', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await signIn(page);
  await page.goto('/ativos');
  await page.getByLabel('Buscar ativo').fill('PETR4');
  const quotesResponse = market(page, 'quotes');
  const performanceResponse = market(page, 'performance');
  await page
    .getByRole('table', { name: /Ativos do catálogo/ })
    .getByRole('link', { name: 'PETR4', exact: true })
    .click();
  await expect(page).toHaveURL('/ativos/PETR4');
  await expect(page.getByRole('heading', { name: 'PETR4', level: 1 })).toBeVisible();
  const quotes = await json(quotesResponse);
  const performance: Performance = await json(performanceResponse);

  // Header: the last close with its date and source (D27, D59b), the change of the day with its ⓘ.
  await expect(page.getByText(`Fechamento de ${date(quotes.lastClose.date)} · B3`)).toBeVisible();
  // .first(): the end label of the chart says the last close too.
  await expect(page.getByText(seq(money(quotes.lastClose.value))).first()).toBeVisible();
  if (quotes.dayChangePercent) {
    await expect(page.getByText(/no dia$/)).toHaveText(
      seq(`${signedPercent(quotes.dayChangePercent.value)} no dia`),
    );
    await page.getByRole('button', { name: 'Como foi calculado: Variação no dia' }).click();
    const panel = page.getByRole('dialog', { name: 'Como foi calculado' });
    await expect(panel).toContainText(
      'Variação no dia = (fechamento − fechamento anterior) ÷ fechamento anterior × 100',
    );
    await expect(panel).toContainText('B3 (COTAHIST)');
    await panel.getByRole('button', { name: 'Fechar' }).click();
  }

  // Cotação: the closes of 1A behind a role="img" with the summary, and the same points in the table.
  const series: { date: string; close: string }[] = quotes.series;
  const chart = page.getByRole('img', { name: /^Fechamento de PETR4 de/ });
  await expect(chart).toHaveAccessibleName(
    seq(
      `Fechamento de PETR4 de ${date(series[0].date)} a ${date(series.at(-1)!.date)}:`,
      `de ${money(series[0].close)} a ${money(series.at(-1)!.close)}.`,
    ),
  );
  await expect(chart.locator('svg path').first()).toBeAttached();
  await page.getByRole('button', { name: 'Ver tabela de dados' }).click();
  const closes = page.getByRole('table', {
    name: 'Fechamento diário de PETR4 no período de 12 meses',
  });
  await expect(closes.getByRole('row')).toHaveCount(series.length + 1);

  // Another period calls the quotes of its window only.
  const sixMonths = market(page, 'quotes', 'P6M');
  await page
    .getByRole('group', { name: 'Período da cotação' })
    .getByRole('button', { name: '6M' })
    .click();
  await json(sixMonths);
  await expect(
    page.getByRole('group', { name: 'Período da cotação' }).getByRole('button', { name: '6M' }),
  ).toHaveAttribute('aria-pressed', 'true');

  // Rentabilidade: the cards of 12 meses and every window in the table, "—" for a window without return.
  const year = performance.periods.find((p) => p.period === 'P1Y')!.comparison!;
  const card = (label: string) =>
    page
      .getByRole('term')
      // A RegExp sees the raw text: the template leaves a space at both ends of the dt.
      .filter({ hasText: new RegExp(`^\\s*${label}\\s*$`) })
      .locator('xpath=..');
  await expect(card('PETR4 em 12 meses')).toContainText(seq(cell(year.value)));
  await expect(card('Ibovespa em 12 meses')).toContainText(seq(cell(year.ibov)));
  await expect(card('CDI em 12 meses')).toContainText(seq(cell(year.cdi)));
  await expect(card('IPCA em 12 meses')).toContainText(seq(cell(year.ipca)));
  await expect(
    page.getByRole('img', { name: /^Rentabilidade acumulada em 12 meses, de/ }),
  ).toBeVisible();
  const table = page.getByRole('table', { name: 'Rentabilidade por período' });
  await expect(table.getByRole('row')).toHaveCount(performance.periods.length + 1);
  for (const [i, { comparison }] of performance.periods.entries()) {
    const row = table.getByRole('row').nth(i + 1);
    const values = comparison
      ? [comparison.value, comparison.ibov, comparison.cdi, comparison.ipca].map(cell)
      : ['—', '—', '—', '—'];
    await expect(row).toContainText(seq(...values.flatMap((v) => (v === '—' ? [v] : [v, 'ⓘ']))));
  }
  const short = performance.periods.filter((p) => p.unavailableReason === 'SHORT_HISTORY');
  if (short.length) {
    await expect(page.getByText(/^Sem fechamentos suficientes para .+ janela\.$/)).toBeVisible();
  }

  // "Como foi calculado" of the return of the asset: closes of the B3, notes (P) and (E), footer (A).
  await page
    .getByRole('button', { name: 'Como foi calculado: Rentabilidade de PETR4' })
    .first()
    .click();
  const panel = page.getByRole('dialog', { name: 'Como foi calculado' });
  await expect(panel).toContainText(
    'Rentabilidade = (fechamento no fim ÷ fechamento no início − 1) × 100',
  );
  await expect(panel).toContainText('Não inclui proventos');
  await expect(panel).toContainText('a partir dos fechamentos publicados pela B3 (COTAHIST).');
  await panel.getByRole('button', { name: 'Fechar' }).click();

  // No C4, C8, dividends nor download of the series (D64b, D59b).
  await expect(page.locator('a[download]')).toHaveCount(0);
  await expect(
    page.getByRole('heading', { name: /Indicadores|Dividendos|Na sua carteira/ }),
  ).toHaveCount(0);
});

test('a window chip switches the cards and the chart; one longer than the history shows "—" and the note (13.5)', async ({
  page,
}) => {
  const performanceResponse = market(page, 'performance');
  await signIn(page);
  await page.goto('/ativos/PETR4');
  const performance: Performance = await json(performanceResponse);
  const short = performance.periods.find((p) => p.unavailableReason === 'SHORT_HISTORY');
  // The closes of PETR4 in the seed start on 02/01/2025: 24 months and 5 years are longer (BD-4).
  expect(short, 'a window longer than the history of PETR4').toBeDefined();

  const names: Record<string, string> = {
    P1M: '1 mês',
    P6M: '6 meses',
    P1Y: '12 meses',
    P2Y: '24 meses',
    P5Y: '5 anos',
  };
  const name = names[short!.period];
  const chosen = market(page, 'performance', short!.period);
  await page
    .getByRole('group', { name: 'Período da rentabilidade' })
    .getByRole('button', { name })
    .click();
  await json(chosen);
  await expect(
    page.getByRole('heading', { name: `Rentabilidade acumulada em ${name}` }),
  ).toBeVisible();
  await expect(
    page.getByText(
      `Sem fechamentos suficientes para ${name}: o histórico do ativo no sistema é menor que a janela.`,
    ),
  ).toBeVisible();
  await expect(page.getByRole('img', { name: /^Rentabilidade acumulada em/ })).toHaveCount(0);
});

test('a position opens its asset page; fixed income and crypto have none and answer the 404 (S11)', async ({
  page,
}) => {
  await openLongoPrazo(page);
  const table = page.getByRole('table', { name: 'Posições abertas, agrupadas por classe' });
  await expect(table.getByRole('link', { name: 'BTC' })).toHaveCount(0);
  await expect(table.getByRole('link', { name: /^Tesouro/ })).toHaveCount(0);
  await table.getByRole('link', { name: 'PETR4', exact: true }).click();
  await expect(page).toHaveURL('/ativos/PETR4');
  await expect(page.getByRole('heading', { name: 'PETR4', level: 1 })).toBeVisible();

  await page.goto('/ativos/BTC');
  await expect(page.getByRole('heading', { name: 'Página não encontrada' })).toBeVisible();
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`the asset page has no serious or critical WCAG 2.1 AA violation (${colorScheme})`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    await signIn(page);
    await page.goto('/ativos/PETR4');
    await expect(page.getByRole('table', { name: 'Rentabilidade por período' })).toBeVisible();
    await expect(page.getByRole('img', { name: /^Fechamento de PETR4 de/ })).toBeVisible();
    await page.getByRole('button', { name: 'Ver tabela de dados' }).click();
    expect(await seriousViolations(page)).toEqual([]);
  });
}
