import { expect, test } from '@playwright/test';
import { seriousViolations, signIn } from './support';

// Project "mobile" (390 × 844): the List and the Detail of the S1+ (D64, W5) on a phone, against the real API and the
// seed (handoff, "Mobile (390 px)"): the cards carry the market numbers and the charts take the width of the card.

test('on a phone, the cards carry the equity, the returns and the market value at cost (handoff, mobile)', async ({
  page,
}) => {
  await signIn(page);
  const card = page
    .getByRole('listitem')
    .filter({ has: page.getByRole('link', { name: 'Longo prazo', exact: true }) });
  await expect(card).toContainText(/Patrimônio\s*R\$/);
  await expect(card).toContainText(/Rentabilidade total\s*[+−]/);

  await page.getByRole('link', { name: 'Longo prazo', exact: true }).click();
  const crypto = page.getByRole('region', { name: 'Cripto' });
  await expect(crypto).toContainText(/Valor de mercado \(pelo custo\)\s*R\$/);
  await expect(crypto).toContainText(/Variação s\/ PM\s*sem cotação/);
  const chart = page.getByRole('img', { name: /^Patrimônio e valor aplicado de/ });
  await expect(chart).toBeVisible();
  // 200 px high on mobile, as wide as its card (handoff, "Gráficos no mobile").
  const box = (await chart.boundingBox())!;
  expect(Math.round(box.height)).toBe(200);
  expect(box.width).toBeLessThanOrEqual(390);
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`List and Detail with market data at 390 px have no serious or critical WCAG 2.1 AA violation (${colorScheme})`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    await signIn(page);
    await expect(page.getByText(/^Patrimônio somado:/)).toBeVisible();
    expect(await seriousViolations(page)).toEqual([]);

    await page.getByRole('link', { name: 'Longo prazo', exact: true }).click();
    await expect(page.getByRole('img', { name: /^Rentabilidade acumulada de/ })).toBeVisible();
    for (const toggle of await page.getByRole('button', { name: 'Ver tabela de dados' }).all()) {
      await toggle.click();
    }
    expect(await seriousViolations(page)).toEqual([]);
    // The tables of the charts scroll inside their card: the page does not scroll sideways.
    const { scrollWidth, clientWidth } = await page.evaluate(() => {
      const { scrollWidth, clientWidth } = document.documentElement;
      return { scrollWidth, clientWidth };
    });
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
  });
}
