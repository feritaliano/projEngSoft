import { Page, expect, test } from '@playwright/test';
import {
  date,
  expectExplainers,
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
/** Labels of the ⓘ of a row of "Rentabilidade por período", in the order of its columns (microcopy, section 1). */
const RETURN_LABELS = [
  'Rentabilidade de PETR4',
  'Ibovespa no período',
  'CDI no período',
  'IPCA no período',
];
/** A card of the Rentabilidade by its label; a RegExp sees the raw text, with the spaces the template leaves. */
const card = (page: Page, label: string) =>
  page
    .getByRole('term')
    .filter({ hasText: new RegExp(`^\\s*${label}\\s*$`) })
    .locator('xpath=..');
/** No control to download or export the series (D59b). */
const noExport = async (page: Page) => {
  const name = /baixar|exportar|download|csv|xlsx/i;
  await expect(page.locator('a[download]')).toHaveCount(0);
  await expect(page.getByRole('button', { name })).toHaveCount(0);
  await expect(page.getByRole('link', { name })).toHaveCount(0);
};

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
  expect(quotes.dayChangePercent, 'PETR4 has two closes or more in the seed').not.toBeNull();
  await expect(page.getByText(/no dia$/)).toHaveText(
    seq(`${signedPercent(quotes.dayChangePercent.value)} no dia`),
  );
  await page.getByRole('button', { name: 'Como foi calculado: Variação no dia' }).click();
  const dayPanel = page.getByRole('dialog', { name: 'Como foi calculado' });
  await expect(dayPanel).toContainText(
    'Variação no dia = (fechamento − fechamento anterior) ÷ fechamento anterior × 100',
  );
  await expect(dayPanel).toContainText('B3 (COTAHIST)');
  await dayPanel.getByRole('button', { name: 'Fechar' }).click();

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
  await noExport(page);

  // Another period calls the quotes of its window only, and the chart draws that window.
  const sixMonthsResponse = market(page, 'quotes', 'P6M');
  await page
    .getByRole('group', { name: 'Período da cotação' })
    .getByRole('button', { name: '6M' })
    .click();
  const sixMonths: { date: string }[] = (await json(sixMonthsResponse)).series;
  await expect(
    page.getByRole('group', { name: 'Período da cotação' }).getByRole('button', { name: '6M' }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(
    page.getByRole('img', {
      name: seq(
        `Fechamento de PETR4 de ${date(sixMonths[0].date)} a ${date(sixMonths.at(-1)!.date)}:`,
      ),
    }),
  ).toBeVisible();
  // The data table opened in 1A stays open: the chart is not rebuilt on a period change.
  await expect(page.getByRole('button', { name: 'Ocultar tabela de dados' })).toBeVisible();
  await expect(
    page.getByRole('table', { name: 'Fechamento diário de PETR4 no período de 6 meses' }),
  ).toBeVisible();

  // Rentabilidade: the cards of 12 meses and every window in the table, "—" for a window without return.
  const year = performance.periods.find((p) => p.period === 'P1Y')!.comparison!;
  await expect(card(page, 'PETR4 em 12 meses')).toContainText(seq(cell(year.value)));
  await expect(card(page, 'Ibovespa em 12 meses')).toContainText(seq(cell(year.ibov)));
  await expect(card(page, 'CDI em 12 meses')).toContainText(seq(cell(year.cdi)));
  await expect(card(page, 'IPCA em 12 meses')).toContainText(seq(cell(year.ipca)));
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
    await expect(row).toContainText(seq(...values));
    // Each value has its ⓘ, a "—" has none.
    const explained = RETURN_LABELS.filter((_, j) => values[j] !== '—');
    await expect(row.getByRole('button', { name: /^Como foi calculado: / })).toHaveCount(
      explained.length,
    );
    await expectExplainers(row, ...explained);
  }
  const short = performance.periods.filter((p) => p.unavailableReason === 'SHORT_HISTORY');
  // The closes of PETR4 in the seed start on 02/01/2025: 24 months and 5 years are longer (BD-4).
  expect(short.length, 'a window longer than the history of PETR4').toBeGreaterThan(0);
  await expect(
    page
      .getByRole('region', { name: 'Rentabilidade por período' })
      .getByText(/^Sem fechamentos suficientes para .+ janela\.$/),
  ).toBeVisible();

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

  // A panel opened from a nowrap cell of the table wraps its text: no block of it scrolls sideways.
  await table
    .getByRole('button', { name: 'Como foi calculado: Ibovespa no período' })
    .first()
    .click();
  await expect(panel).toBeVisible();
  const sideways = await panel.evaluate(
    (dialog) =>
      [dialog, ...dialog.querySelectorAll('div')].filter((e) => e.scrollWidth > e.clientWidth)
        .length,
  );
  expect(sideways, 'blocks of the panel wider than the panel').toBe(0);
  await panel.getByRole('button', { name: 'Fechar' }).click();

  // No C4 (Indicadores), C8 (Imóveis), dividends nor download or export of the series (D64b, D59b).
  await noExport(page);
  await expect(
    page.getByRole('heading', { name: /Indicadores|Imóveis|Dividendos|Na sua carteira/ }),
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
  const heading = page.getByRole('heading', { name: `Rentabilidade acumulada em ${name}` });
  await expect(heading).toBeVisible();
  for (const label of ['PETR4', 'Ibovespa', 'CDI', 'IPCA']) {
    await expect(card(page, `${label} em ${name}`)).toContainText('—');
  }
  await expect(
    page
      .locator('app-market-block')
      .filter({ has: heading })
      .getByText(
        `Sem fechamentos suficientes para ${name}: o histórico do ativo no sistema é menor que a janela.`,
      ),
  ).toBeVisible();
  await expect(page.getByRole('img', { name: /^Rentabilidade acumulada em/ })).toHaveCount(0);
});

test('"Lançar operação" on the asset page asks the portfolio and opens the form with PETR4 (C1)', async ({
  page,
}) => {
  await signIn(page);
  await page.goto('/ativos/PETR4');
  await page.getByRole('button', { name: 'Lançar operação' }).click();
  const dialog = page.getByRole('dialog', { name: 'Em qual carteira lançar PETR4?' });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel(/^Dividendos/).check();
  await dialog.getByRole('button', { name: 'Continuar' }).click();

  await expect(page.getByRole('heading', { name: 'Lançar operação', level: 1 })).toBeVisible();
  await expect(page.getByText('Carteira Dividendos')).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Ativo' })).toHaveValue(/^PETR4 · /);
});

test('a position opens its asset page; fixed income and crypto have none and answer the 404 (S11)', async ({
  page,
}) => {
  await openLongoPrazo(page);
  const table = page.getByRole('table', { name: 'Posições abertas, agrupadas por classe' });
  // The table is there before counting what it does not link.
  await expect(table.getByRole('row').filter({ hasText: 'BTC' })).toBeVisible();
  await expect(table.getByRole('link', { name: 'BTC' })).toHaveCount(0);
  await expect(table.getByRole('link', { name: /^Tesouro/ })).toHaveCount(0);
  await table.getByRole('link', { name: 'PETR4', exact: true }).click();
  await expect(page).toHaveURL('/ativos/PETR4');
  await expect(page.getByRole('heading', { name: 'PETR4', level: 1 })).toBeVisible();

  await page.goto('/ativos/BTC');
  await expect(page.getByRole('heading', { name: 'Página não encontrada' })).toBeVisible();

  // An unknown ticker too.
  await page.goto('/ativos/ZZZZ9');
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
