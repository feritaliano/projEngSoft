import AxeBuilder from '@axe-core/playwright';
import { Locator, Page, Response, expect } from '@playwright/test';

// Demo user of the seed (database/sql/inserts.sql). Each test signs in on its own (rotating refresh, D39).
export const DEMO = { email: 'demo@carteirab3.dev', password: 'demo-carteira-2026' };

export const signIn = async (page: Page, { email, password } = DEMO) => {
  await page.goto('/entrar');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL('/carteiras');
};

export const openLongoPrazo = async (page: Page) => {
  await signIn(page);
  await page.getByRole('link', { name: 'Longo prazo', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Longo prazo', level: 1 })).toBeVisible();
};

export const tabs = (page: Page) => page.getByRole('navigation', { name: 'Seções da carteira' });

/**
 * Opens the data table of both charts of the Detail (S1+), once both are drawn. Each toggle is clicked once and its
 * label must turn "Ocultar tabela de dados" before the next: counting "Ver…" right after a click raced the rename.
 */
export const openDataTables = async (page: Page) => {
  const toggles = page.getByRole('button', { name: /^(Ver|Ocultar) tabela de dados$/ });
  await expect(toggles).toHaveCount(2);
  for (const toggle of await toggles.all()) {
    await toggle.click();
    await expect(toggle).toHaveText(/Ocultar tabela de dados/);
  }
};

/** WCAG 2.1 AA violations of serious or critical impact (handoff U5). */
export const seriousViolations = async (page: Page) => {
  // Finite transitions and animations still running (150 ms colors on the buttons, the explainer fade) would make axe
  // measure a color halfway. Infinite ones never finish, so they are skipped.
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => undefined)),
    ),
  );
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  return violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
};

/** Value of an indicator: the dd after its visible label (the dt of the hidden mobile cards are not visible). */
export const kpi = (page: Page, label: string) =>
  page
    .getByRole('term')
    .filter({ hasText: new RegExp(`^${label}$`) })
    .locator('xpath=following-sibling::dd[1]');

/** Saves the form and waits for its reset: both buys show the same notice, so the notice alone could be the old one. */
export const launch = async (
  page: Page,
  button: 'Lançar compra' | 'Lançar venda',
  notice: string,
) => {
  await page.getByRole('button', { name: button }).click();
  await expect(page.getByRole('status').filter({ hasText: notice })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Ativo' })).toHaveValue('');
};

/**
 * The "Como foi calculado" trigger of a label in the block (B13). It is an icon without text, so the visible text of a
 * row does not show it: it is found by its accessible name, "Como foi calculado: {Rótulo}" (microcopy, section 1).
 */
const explainer = (scope: Locator, label: string) =>
  scope.getByRole('button', { name: `Como foi calculado: ${label}`, exact: true });

export const expectExplainers = async (scope: Locator, ...labels: string[]) => {
  for (const label of labels) await expect(explainer(scope, label)).toBeVisible();
};

/**
 * Every "Como foi calculado" trigger of the block, whatever the label. The checks by label pass with no trigger at all
 * if a label is renamed; their count does not.
 */
export const explainers = (scope: Locator) =>
  scope.getByRole('button', { name: /^Como foi calculado/ });

/** The values that have no "Como foi calculado" (D66): no trigger of these labels in the block. */
export const expectNoExplainers = async (scope: Locator, ...labels: string[]) => {
  for (const label of labels) await expect(explainer(scope, label)).toHaveCount(0);
};

/** The Patrimônio block of the Detail, with the equity above the chart. */
export const equityBlock = (page: Page) =>
  page
    .locator('app-market-block')
    .filter({ has: page.getByRole('heading', { name: 'Patrimônio', exact: true, level: 2 }) });

/** The ⓘ of the equity in the Patrimônio block (D66b: the Total row is gone). */
export const equityExplainer = (page: Page) => explainer(equityBlock(page), 'Patrimônio');

export const positionRow = (page: Page, table: string, asset: string | RegExp) =>
  page.getByRole('table', { name: table }).getByRole('row').filter({ hasText: asset });

export const summary = (page: Page) => page.getByRole('region', { name: 'Resumo da operação' });

export interface Operation {
  type?: 'Compra' | 'Venda';
  asset?: string;
  broker?: string;
  date?: string;
  quantity: string;
  price: string;
  fees: string;
}

/** Fills the operation form as a user does: the asset through the search, the rest field by field. */
export const fill = async (page: Page, operation: Operation) => {
  if (operation.type) {
    await page
      .getByRole('group', { name: 'Tipo de operação' })
      .getByText(operation.type, { exact: true })
      .click();
  }
  if (operation.asset) {
    await page.getByRole('combobox', { name: 'Ativo' }).fill(operation.asset);
    await page.getByRole('option', { name: new RegExp(`^${operation.asset} `) }).click();
  }
  if (operation.broker)
    await page.getByLabel('Corretora').selectOption({ label: operation.broker });
  if (operation.date) await page.getByLabel('Data do pregão').fill(operation.date);
  await page.getByLabel('Quantidade', { exact: true }).fill(operation.quantity);
  await page.getByLabel('Preço unitário (R$)').fill(operation.price);
  await page.getByLabel('Custos (R$)').fill(operation.fees);
};

// Market numbers (S1+): the screen is checked against the answers of the API. Intl here is test code.
// Intl formats the decimal string itself, as the app does, so a value ending in 5 rounds the same way on both sides.
export const decimal = (value: string) => value as Intl.StringNumericLiteral;
export const money = (value: string) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(decimal(value));
export const signedPercent = (value: string, places = 2) =>
  `${new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: places,
    maximumFractionDigits: places,
    signDisplay: 'exceptZero',
  })
    .format(decimal(value))
    .replace('+', '+ ')
    .replace('-', '− ')}%`;
/** "+ R$ 1.286,10" and "− R$ 12,40", as the app shows a gain or a loss. */
export const signedMoney = (value: string) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', signDisplay: 'exceptZero' })
    .format(decimal(value))
    .replace('+', '+ ')
    .replace('-', '− ');
export const date = (iso: string) => iso.split('-').reverse().join('/');
/**
 * The texts in this order, whatever the whitespace between the elements. A RegExp is matched against the raw text
 * (Playwright normalizes only string expectations), so every space also matches the no-break space of Intl.
 */
export const seq = (...parts: string[]) =>
  new RegExp(
    parts.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s/g, '\\s')).join('\\s*'),
  );
/** The answer of a call, failing with its status (not a timeout) when the API errs. */
export const json = async (response: Promise<Response>) => {
  const answer = await response;
  expect(answer.status(), answer.url()).toBe(200);
  return answer.json();
};
export const api = (page: Page, path: RegExp) =>
  page.waitForResponse((r) => path.test(new URL(r.url()).pathname));
