import { expect, test } from '@playwright/test';
import { seriousViolations, signIn } from './support';

// Project "mobile" (390 × 844): the asset page of the S1+ (D64, W6) on a phone, against the real API and the seed
// (handoff, "Mobile (390 px)"): price below the name, "Lançar operação" full width, chips and the table of the
// windows scrolling inside their card, the charts 200 px high.

test('on a phone, the price goes below the name and the charts take the width of the card (handoff, mobile)', async ({
  page,
}) => {
  await signIn(page);
  await page.goto('/ativos/PETR4');
  const name = page.getByRole('heading', { name: 'PETR4', level: 1 });
  // The last close in money, with its cents: the axis of the chart has none, and the phone draws no end label.
  const price = page.getByText(/^\s*R\$\s[\d.]+,\d{2}\s*$/).first();
  const launch = page.getByRole('button', { name: 'Lançar operação' });
  await expect(name).toBeVisible();
  await expect(price).toBeVisible();
  const nameBox = (await name.boundingBox())!;
  expect((await price.boundingBox())!.y).toBeGreaterThanOrEqual(nameBox.y + nameBox.height);
  // Full width inside the 16 px gutters.
  expect(Math.round((await launch.boundingBox())!.width)).toBe(390 - 2 * 16);

  const chart = page.getByRole('img', { name: /^Fechamento de PETR4 de/ });
  await expect(chart).toBeVisible();
  const box = (await chart.boundingBox())!;
  expect(Math.round(box.height)).toBe(200);
  expect(box.width).toBeLessThanOrEqual(390);
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`the asset page at 390 px has no serious or critical WCAG 2.1 AA violation (${colorScheme})`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    await signIn(page);
    await page.goto('/ativos/PETR4');
    await expect(page.getByRole('table', { name: 'Rentabilidade por período' })).toBeVisible();
    await expect(page.getByRole('img', { name: /^Fechamento de PETR4 de/ })).toBeVisible();
    await page.getByRole('button', { name: 'Ver tabela de dados' }).click();
    expect(await seriousViolations(page)).toEqual([]);
    // The chips and the tables scroll inside their card: the page does not scroll sideways.
    const { scrollWidth, clientWidth } = await page.evaluate(() => {
      const { scrollWidth, clientWidth } = document.documentElement;
      return { scrollWidth, clientWidth };
    });
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
  });
}
