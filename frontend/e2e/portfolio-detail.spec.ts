import { expect, test } from '@playwright/test';
import {
  decimal,
  expectExplainers,
  expectNoExplainers,
  explainers,
  kpi,
  money,
  openLongoPrazo,
  seq,
  seriousViolations,
  signIn,
  signedMoney,
  tabs,
} from './support';

// Against the real API and the seed (job e2e). "Longo prazo" of the demo user = handoff, "Massa das telas 3 e 4":
// 11 operations, 6 open positions and WEGE3 closed.

test('shows the totals and the positions of "Longo prazo" as the API computes them (B6, B7)', async ({
  page,
}) => {
  const summaryResponse = page.waitForResponse((r) => r.url().endsWith('/summary'));
  const positionsResponse = page.waitForResponse((r) => r.url().endsWith('/positions'));
  await openLongoPrazo(page);

  // The API and the screen agree: the API sends full precision (the fixed income cost is 1999.99999…) and the screen
  // only rounds it to 2 places (RN11). Number() here is test code, not src/app.
  const summary = await (await summaryResponse).json();
  expect(Number(summary.totalCost.value).toFixed(2)).toBe('16151.27');
  expect(Number(summary.realizedProfit.value).toFixed(2)).toBe('693.87');
  expect(summary.assetCount).toBe(6);

  await expect(page.getByText('11 operações · 6 ativos')).toBeVisible();
  await expect(tabs(page).getByRole('link', { name: 'Resumo' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  // D68b: Patrimônio total over Valor investido; Lucro total over its parts. The market numbers follow the last close
  // of the seed, so they are checked against the API: the screen only formats them.
  await expect(kpi(page, 'Patrimônio total')).toHaveText(money(summary.equity.value));
  await expect(kpi(page, 'Valor investido')).toHaveText('R$ 16.151,27');
  await expect(kpi(page, 'Lucro total')).toHaveText(signedMoney(summary.totalProfit.value));
  await expect(kpi(page, 'Variação')).toHaveText(signedMoney(summary.unrealizedProfit.value));
  await expect(kpi(page, 'Lucro realizado')).toHaveText('+ R$ 693,87');
  await expect(kpi(page, 'Ativos em carteira')).toHaveText(/^6\s*1 posição encerrada$/);
  // D66a: the indicators of the top have no "Como foi calculado".
  for (const label of [
    'Patrimônio total',
    'Lucro total',
    'Rentabilidade total',
    'Rentabilidade 12 meses',
  ])
    await expect(kpi(page, label).locator('..').getByRole('button')).toHaveCount(0);

  const open = page.getByRole('table', { name: 'Posições abertas, agrupadas por classe' });
  // Header + 5 class groups + 6 assets, no Total row (D66b): no asset more, none less.
  await expect(open.getByRole('row')).toHaveCount(12);
  const row = (name: string | RegExp) => open.getByRole('row').filter({ hasText: name });
  await expect(row('PETR4')).toContainText(/100\s*R\$\s32,03\s*R\$\s3\.203,27\s*\+ R\$\s293,47/);
  await expect(row('ITSA4')).toContainText(/300\s*R\$\s9,87\s*R\$\s2\.961,00\s*R\$\s0,00/);
  await expect(row('BOVA11')).toContainText(/20\s*R\$\s118,45\s*R\$\s2\.369,00/);
  await expect(row('MXRF11')).toContainText(/150\s*R\$\s10,12\s*R\$\s1\.518,00\s*− R\$\s12,40/);
  await expect(row('Tesouro IPCA+ 2035')).toContainText(/0,52\s*R\$\s3\.846,15\s*R\$\s2\.000,00/);
  await expect(row('BTC')).toContainText(/0,0125\s*R\$\s328\.000,00\s*R\$\s4\.100,00/);
  // The ⓘ of the % da carteira of each row (B13), icons found by name; PM, cost, realized profit and market value
  // have none (D66b).
  for (const asset of ['PETR4', 'ITSA4', 'BOVA11', 'MXRF11', 'Tesouro IPCA+ 2035', 'BTC']) {
    await expectExplainers(row(asset), '% da carteira');
    await expectNoExplainers(
      row(asset),
      'Preço médio (PM)',
      'Custo total',
      'Lucro realizado',
      'Valor de mercado',
      'Valor de mercado (pelo custo)',
    );
  }
  // Counted too: Variação sobre o PM and % da carteira on PETR4; only % da carteira without a quote (D55).
  await expect(explainers(row('PETR4'))).toHaveCount(2);
  await expect(explainers(row('BTC'))).toHaveCount(1);
  await expect(explainers(row('Tesouro IPCA+ 2035'))).toHaveCount(1);
  await expect(row('WEGE3')).toHaveCount(0);
  // Groups by the market value of the class, highest first (D63, D64a; fixed income and crypto at cost): Ações,
  // Cripto, ETFs, Renda fixa, FIIs at the last close of the seed. A class without positions (BDRs) does not show.
  await expect(open).toContainText(/Ações[\s\S]*Cripto[\s\S]*ETFs[\s\S]*Renda fixa[\s\S]*FIIs/);
  await expect(open.getByText('BDRs')).toHaveCount(0);
  // The market columns of the S1+ (D64) are checked in market.spec.ts; other stages stay out of the DOM (D48).
  await expect(page.getByRole('button', { name: 'Carteira ideal' })).toHaveCount(0);
  await expect(tabs(page).getByRole('link', { name: 'Proventos' })).toHaveCount(0);

  // Closed positions start collapsed (D41) and open by their header (D69a).
  const toggle = page.getByRole('button', { name: 'Posições encerradas' });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByRole('button', { name: 'Mostrar' })).toHaveCount(0);
  const closed = page.getByRole('table', { name: 'Posições encerradas' });
  await expect(closed).toBeHidden();
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  // D69b: the columns of the sales, as the API sends them; the four numbers and the profit they add up to, no ⓘ.
  await expect(closed.getByRole('columnheader')).toHaveText([
    'Ativo',
    'Qtd. vendida',
    'Preço médio',
    'Preço médio de venda',
    'Custos',
    'Lucro realizado',
  ]);
  const positions: {
    asset: { ticker: string | null };
    sales: { quantity: string; averageCost: string; averagePrice: string; costs: string } | null;
    realizedProfit: { value: string };
  }[] = await (await positionsResponse).json();
  const wege3 = positions.find((p) => p.asset.ticker === 'WEGE3')!;
  const sales = wege3.sales!;
  const closedRow = closed.getByRole('row').filter({ hasText: 'WEGE3' });
  await expect(closedRow).toContainText(
    seq(
      new Intl.NumberFormat('pt-BR').format(decimal(sales.quantity)),
      money(sales.averageCost),
      money(sales.averagePrice),
      money(sales.costs),
      signedMoney(wege3.realizedProfit.value),
    ),
  );
  await expect(explainers(closedRow)).toHaveCount(0);
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(closed).toBeHidden();
});

test('the Patrimônio and Rentabilidade acumulada cards share one height; an open table grows only its card (D66d)', async ({
  page,
}) => {
  // 1280 px (Desktop Chrome): the two cards side by side (lg).
  await openLongoPrazo(page);
  const card = (name: string) =>
    page
      .locator('app-market-block')
      .filter({ has: page.getByRole('heading', { name, exact: true, level: 2 }) });
  const equity = card('Patrimônio');
  const returns = card('Rentabilidade acumulada');
  const height = async (block: typeof equity) => (await block.boundingBox())!.height;
  const gap = async () => Math.abs((await height(equity)) - (await height(returns)));
  await expect(page.getByRole('img', { name: /^Patrimônio e valor aplicado de/ })).toBeVisible();
  await expect(page.getByRole('img', { name: /^Rentabilidade acumulada de/ })).toBeVisible();

  // Closed: one height.
  await expect.poll(gap).toBeLessThan(0.5);
  const closed = await height(returns);

  // Only the Patrimônio table open: it grows, the other keeps the closed height.
  await equity.getByRole('button', { name: 'Ver tabela de dados' }).click();
  await expect(equity.getByRole('table')).toBeVisible();
  await expect.poll(() => height(equity)).toBeGreaterThan(closed + 1);
  await expect.poll(async () => Math.abs((await height(returns)) - closed)).toBeLessThan(0.5);

  // Both open: one height again.
  await returns.getByRole('button', { name: 'Ver tabela de dados' }).click();
  await expect(returns.getByRole('table')).toBeVisible();
  await expect.poll(gap).toBeLessThan(0.5);
});

test('a portfolio without operations shows the empty Resumo and History', async ({ page }) => {
  await signIn(page);
  await page.getByRole('link', { name: 'Testes FII', exact: true }).click();

  await expect(page.getByText('Nenhuma operação ainda')).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Esta carteira ainda não tem operações' }),
  ).toBeVisible();
  await expect(kpi(page, 'Valor investido')).toHaveText('R$ 0,00');

  await tabs(page).getByRole('link', { name: 'Histórico' }).click();
  await expect(
    page.getByRole('heading', { name: 'Nenhuma operação nesta carteira' }),
  ).toBeVisible();
  await expect(page.getByRole('group', { name: 'Tipo de ativo' })).toHaveCount(0);
});

test('the History lists the operations and filters them by class and broker on the backend (B5, D45)', async ({
  page,
}) => {
  await openLongoPrazo(page);
  await tabs(page).getByRole('link', { name: 'Histórico' }).click();
  await expect(page).toHaveURL(/\/carteiras\/[0-9a-f-]{36}\/historico$/);
  await expect(tabs(page).getByRole('link', { name: 'Histórico' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(page.getByText('11 operações · última em 28/10/2026')).toBeVisible();

  const table = page.getByRole('table', { name: /Operações da carteira/ });
  const rows = table.getByRole('row');
  // Header + 11 operations, most recent first.
  await expect(rows).toHaveCount(12);
  await expect(rows.nth(1)).toContainText(
    /28\/10\/2026\s*Compra.*BOVA11\s*Rico\s*20\s*R\$\s118,30\s*R\$\s3,00/,
  );
  await expect(rows.filter({ hasText: 'BTC' })).toContainText('0,0125');

  const chips = page.getByRole('group', { name: 'Tipo de ativo' });
  await expect(chips.getByRole('button')).toHaveText([
    'Todos',
    'Ações',
    'FIIs',
    'ETFs',
    'BDRs',
    'Renda fixa',
    'Cripto',
  ]);

  await chips.getByRole('button', { name: 'FIIs' }).click();
  await expect(chips.getByRole('button', { name: 'FIIs' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('2 de 11 operações')).toBeVisible();
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(1)).toContainText(/22\/05\/2026\s*Venda.*MXRF11/);

  await chips.getByRole('button', { name: 'BDRs' }).click();
  const noResult = page.getByRole('heading', { name: 'Nenhuma operação de BDRs nesta carteira' });
  await expect(noResult).toBeVisible();
  // The button of the "filtro sem resultado" block (the one next to the count does the same).
  await noResult.locator('..').getByRole('button', { name: 'Limpar filtros' }).click();
  await expect(rows).toHaveCount(12);
  await expect(page.getByText('11 operações', { exact: true })).toBeVisible();

  await page.getByLabel('Corretora').selectOption({ label: 'Rico' });
  await expect(page.getByText('2 de 11 operações')).toBeVisible();
  // Header + the 2 operations at Rico: the list was replaced, not added to.
  await expect(rows).toHaveCount(3);
  await expect(rows.filter({ hasText: 'ITSA4' })).toHaveCount(1);
  await expect(rows.filter({ hasText: 'BOVA11' })).toHaveCount(1);
});

test("another user's portfolio answers as not found (RN02)", async ({ page }) => {
  await signIn(page);
  // "Ações BR" of another user in the seed.
  await page.goto('/carteiras/00000000-0000-0000-0000-000000001104');
  await expect(page.getByRole('heading', { name: 'Página não encontrada' })).toBeVisible();
  await page.goto('/carteiras/00000000-0000-0000-0000-000000001104/historico');
  await expect(page.getByRole('heading', { name: 'Página não encontrada' })).toBeVisible();
});

test('shows the error card when a call of the Detail fails and loads again (U7a)', async ({
  page,
}) => {
  await openLongoPrazo(page);
  // The API has no way to fail on demand: the only stubbed answer of this file.
  await page.route('**/api/v1/portfolios/*/positions', (route) =>
    route.fulfill({
      status: 500,
      contentType: 'application/problem+json',
      body: JSON.stringify({ type: 'about:blank', title: 'Internal Server Error', status: 500 }),
    }),
  );
  await page.reload();
  await expect(page.getByRole('alert')).toContainText('Não conseguimos carregar esta carteira');
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(0);

  await page.unroute('**/api/v1/portfolios/*/positions');
  await page.getByRole('button', { name: 'Tentar de novo' }).click();
  await expect(page.getByRole('heading', { name: 'Longo prazo', level: 1 })).toBeVisible();
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`Detail and History have no serious or critical WCAG 2.1 AA violation (${colorScheme})`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    await openLongoPrazo(page);
    await page.getByRole('button', { name: 'Posições encerradas' }).click();
    await expect(page.getByRole('table', { name: 'Posições encerradas' })).toBeVisible();
    expect(await seriousViolations(page)).toEqual([]);

    await tabs(page).getByRole('link', { name: 'Histórico' }).click();
    await page
      .getByRole('group', { name: 'Tipo de ativo' })
      .getByRole('button', { name: 'FIIs' })
      .click();
    await expect(page.getByText('2 de 11 operações')).toBeVisible();
    expect(await seriousViolations(page)).toEqual([]);
  });
}
