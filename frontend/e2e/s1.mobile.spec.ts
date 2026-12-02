import { Page, expect, test } from '@playwright/test';
import { fill, launch, seriousViolations, signIn, summary, tabs } from './support';

// Project "mobile" (390 × 844, playwright.config.ts): the mobile frames of the S1 (handoff U5, below 768 px) against
// the real API and the seed. The table views are hidden here, so the checks read the cards.

const menu = async (page: Page, item: 'Carteiras' | 'Ativos') => {
  await page.getByRole('button', { name: 'Menu' }).click();
  await page
    .getByRole('navigation', { name: 'Principal' })
    .getByRole('link', { name: item })
    .click();
};

const box = async (page: Page, name: string) =>
  (await page.getByRole('button', { name, exact: true }).boundingBox())!;

/** Frame 5, mobile: the Resumo is inside the form and above its buttons, with no side column. */
const expectResumoBeforeButtons = async (page: Page, button: string) => {
  await expect(page.locator('form').filter({ has: summary(page) })).toHaveCount(1);
  const resumo = (await summary(page).boundingBox())!;
  expect(resumo.y + resumo.height).toBeLessThanOrEqual((await box(page, button)).y);
  await expect(
    page.getByRole('heading', { name: 'Como a operação entra na carteira' }),
  ).toHaveCount(0);
};

test('a new user goes through the S1 on a phone: cards instead of tables, Resumo before the buttons, menu', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const user = {
    email: `e2e-mobile-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@carteirab3.dev`,
    password: 'senha-do-celular-123',
  };

  await page.goto('/cadastro');
  await page.getByLabel('Nome').fill('Pessoa do Celular');
  await page.getByLabel('E-mail').fill(user.email);
  await page.getByLabel('Senha').fill(user.password);
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page).toHaveURL('/carteiras');
  await page.getByLabel('Nome da carteira').fill('Celular');
  await page.getByRole('button', { name: 'Criar carteira' }).click();

  // List (frame 95-1858): "Nova carteira" across the width; touch targets of at least 44 px.
  await expect(page.getByRole('button', { name: 'Nova carteira' })).toBeVisible();
  const title = (await page
    .getByRole('heading', { name: 'Suas carteiras', level: 1 })
    .boundingBox())!;
  const create = await box(page, 'Nova carteira');
  expect(Math.abs(create.width - title.width)).toBeLessThan(1);
  expect(create.height).toBeGreaterThanOrEqual(44);
  const remove = await box(page, 'Excluir carteira Celular');
  expect(Math.min(remove.width, remove.height)).toBeGreaterThanOrEqual(44);

  // Form (frame 17-725): 100 × 30,00 + 5,00 = 3.005,00; PM 30,05.
  await page.getByRole('link', { name: 'Celular', exact: true }).click();
  await page.getByRole('link', { name: 'Lançar operação' }).click();
  await fill(page, {
    asset: 'PETR4',
    broker: 'XP Investimentos',
    date: '2026-10-01',
    quantity: '100',
    price: '30,00',
    fees: '5,00',
  });
  await expect(summary(page)).toContainText(/Total com custos\s*R\$\s3\.005,00/);
  await expectResumoBeforeButtons(page, 'Lançar compra');
  await launch(page, 'Lançar compra', 'Compra de 100 PETR4');

  // Sale: 50 × 40,00 − 5,00 − 50 × 30,05 = 492,50.
  await fill(page, {
    type: 'Venda',
    asset: 'PETR4',
    date: '2026-10-10',
    quantity: '50',
    price: '40,00',
    fees: '5,00',
  });
  await expect(summary(page)).toContainText(/Lucro realizado estimado\s*\+ R\$\s492,50/);
  await launch(page, 'Lançar venda', 'Venda de 50 PETR4');

  // Detail: the position as a card in its class group, no table.
  await page.getByRole('link', { name: 'Ver carteira' }).click();
  const position = page
    .getByRole('region', { name: 'Ações' })
    .getByRole('listitem')
    .filter({ hasText: 'PETR4' });
  await expect(position).toContainText(/Quantidade\s*50/);
  await expect(position).toContainText(/Preço médio\s*R\$\s30,05/);
  await expect(position).toContainText(/Lucro realizado\s*\+ R\$\s492,50/);
  await expect(page.getByRole('table')).toHaveCount(0);

  // History (frame 19-1307): a card per operation with the icon actions of the microcopy.
  await tabs(page).getByRole('link', { name: 'Histórico' }).click();
  const sale = page.getByRole('listitem').filter({ hasText: '10/10/2026' });
  await expect(sale).toContainText(/Venda\s*PETR4/);
  await expect(sale).toContainText(/50 × R\$\s40,00 · custos\s+R\$\s5,00/);
  await expect(page.getByRole('table')).toHaveCount(0);
  const edit = 'Editar operação de 10/10/2026, PETR4';
  const editBox = await box(page, edit);
  expect(Math.min(editBox.width, editBox.height)).toBeGreaterThanOrEqual(44);

  // Edit from the card to 42,00: 2.100,00 − 5,00 − 1.502,50 = 592,50.
  await sale.getByRole('button', { name: edit }).click();
  await expect(page.getByRole('heading', { name: 'Editar operação', level: 1 })).toBeVisible();
  await page.getByLabel('Preço unitário (R$)').fill('42,00');
  await expect(summary(page)).toContainText(/\+ R\$\s592,50/);
  await expectResumoBeforeButtons(page, 'Salvar alteração');
  await page.getByRole('button', { name: 'Salvar alteração' }).click();
  await page
    .getByRole('alertdialog', { name: 'Salvar a alteração na venda de 10/10/2026?' })
    .getByRole('button', { name: 'Salvar alteração' })
    .click();
  await expect(page).toHaveURL(/\/historico$/);
  await expect(sale).toContainText(/50 × R\$\s42,00/);

  // Delete it from the card, after the confirmation (C3).
  await sale.getByRole('button', { name: 'Excluir operação de 10/10/2026, PETR4' }).click();
  await page
    .getByRole('alertdialog', { name: 'Excluir a venda de 10/10/2026?' })
    .getByRole('button', { name: 'Excluir venda' })
    .click();
  await expect(page.getByText('1 operação · última em 01/10/2026')).toBeVisible();

  // Catalog through the menu: the card opens the form with the asset (one portfolio, no picker).
  await menu(page, 'Ativos');
  await page.getByLabel('Buscar ativo').fill('PETR4');
  await page.getByRole('button', { name: 'Lançar operação de PETR4', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Lançar operação', level: 1 })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Ativo' })).toHaveValue(/^PETR4 · /);

  // Sign out through the menu and in again.
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('button', { name: 'Sair' }).click();
  await expect(page).toHaveURL('/entrar');
  await signIn(page, user);
  await expect(page.getByRole('link', { name: 'Celular', exact: true })).toBeVisible();
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`the 7 screens of the S1 and the menu at 390 px have no serious or critical WCAG 2.1 AA violation (${colorScheme})`, async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await page.emulateMedia({ colorScheme });
    const noViolation = async () => expect(await seriousViolations(page)).toEqual([]);

    await page.goto('/cadastro');
    await expect(page.getByRole('button', { name: 'Criar conta' })).toBeVisible();
    await noViolation();
    await page.goto('/entrar');
    await expect(page.getByRole('button', { name: 'Entrar' })).toBeVisible();
    await noViolation();

    await signIn(page);
    await expect(page.getByRole('link', { name: 'Longo prazo', exact: true })).toBeVisible();
    await noViolation();
    await page.getByRole('button', { name: 'Menu' }).click();
    await expect(page.getByRole('navigation', { name: 'Principal' })).toBeVisible();
    await noViolation();
    await page.getByRole('button', { name: 'Menu' }).click();

    await page.getByRole('link', { name: 'Longo prazo', exact: true }).click();
    await expect(page.getByRole('region', { name: 'Ações' })).toBeVisible();
    await page.getByRole('button', { name: 'Posições encerradas' }).click();
    await noViolation();

    await tabs(page).getByRole('link', { name: 'Histórico' }).click();
    await expect(page.getByRole('listitem').filter({ hasText: '08/01/2026' })).toBeVisible();
    await noViolation();

    await page.getByRole('link', { name: 'Lançar operação' }).click();
    // The History has an "Ativo" filter too: wait for the form before filling it.
    await expect(page.getByRole('heading', { name: 'Lançar operação', level: 1 })).toBeVisible();
    await fill(page, {
      asset: 'PETR4',
      broker: 'XP Investimentos',
      quantity: '10',
      price: '30,00',
      fees: '0',
    });
    await expect(summary(page)).toContainText(/Total com custos\s*R\$\s300,00/);
    await noViolation();

    await menu(page, 'Ativos');
    await expect(page.getByRole('button', { name: /^Lançar operação de / }).first()).toBeVisible();
    await noViolation();
  });
}

test('the List, Detail, History and Catalog do not scroll sideways at 320 px (handoff U5, reflow)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 844 });
  const noSideScroll = async () => {
    // clientWidth is the layout viewport: unlike innerWidth, it does not grow if the phone zooms out to fit.
    const { scrollWidth, clientWidth } = await page.evaluate(() => {
      const { scrollWidth, clientWidth } = document.documentElement;
      return { scrollWidth, clientWidth };
    });
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
  };

  await signIn(page);
  await noSideScroll();
  await page.getByRole('link', { name: 'Longo prazo', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Ações' })).toBeVisible();
  await page.getByRole('button', { name: 'Posições encerradas' }).click();
  await noSideScroll();

  await tabs(page).getByRole('link', { name: 'Histórico' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: '08/01/2026' })).toBeVisible();
  await noSideScroll();

  await menu(page, 'Ativos');
  await expect(page.getByRole('button', { name: /^Lançar operação de / }).first()).toBeVisible();
  await noSideScroll();
});
