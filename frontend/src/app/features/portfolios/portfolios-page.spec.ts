import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ErrorHandler } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideApiConfiguration } from '../../api/api-configuration';
import { PortfolioDto, PortfolioReturns, PortfolioTotals } from '../../api/models';
import { SKELETON_DELAY_MS } from '../../shared/ui/load-error';
import { EQUITY, TWR, USER_EQUITY } from '../../../testing/derived-values';
import { text } from '../../../testing/text';
import { PortfoliosPage, deletionText, portfolioSummary, returnCells } from './portfolios-page';

const API = 'http://api.test';
const LIST_URL = `${API}/api/v1/portfolios`;
const TOTALS_URL = `${API}/api/v1/portfolios/totals`;
const MARKET = { closeDate: '2026-10-29', source: 'B3_COTAHIST' as const };
const TOTALS: PortfolioTotals = { equity: USER_EQUITY, marketData: MARKET };
const comparison = (value: string, from: string, to = '2026-10-29') => ({
  value: { ...TWR, value },
  from,
  to,
  cdi: null,
  ibov: null,
  ipca: null,
});
// "Longo prazo" started in 2026: no 12-month return yet (SHORT_HISTORY).
const SHORT: PortfolioReturns = {
  total: comparison('9.841', '2026-01-05'),
  last12Months: null,
  last12MonthsUnavailableReason: 'SHORT_HISTORY',
  last12MonthsAvailableFrom: '2027-01-05',
};
const FULL: PortfolioReturns = {
  total: comparison('14.25', '2025-02-12'),
  last12Months: comparison('-1.7', '2025-10-29'),
};

// jsdom has no modal <dialog>; the browser behavior is covered by the E2E.
beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false;
  };
});

const portfolio = (overrides: Partial<PortfolioDto>): PortfolioDto => ({
  id: 'p1',
  name: 'Longo prazo',
  operationCount: 11,
  assetCount: 6,
  lastTradeDate: '2026-06-02',
  ...overrides,
});
const SEED = [
  portfolio({ equity: EQUITY, marketData: MARKET, returns: SHORT }),
  portfolio({
    id: 'p2',
    name: 'Dividendos',
    operationCount: 6,
    assetCount: 3,
    equity: { ...EQUITY, value: '4612.4' },
    marketData: MARKET,
    returns: FULL,
  }),
  portfolio({
    id: 'p3',
    name: 'Testes FII',
    operationCount: 0,
    assetCount: 0,
    lastTradeDate: null,
  }),
];
const problem = (status: number, extra: object = {}) => ({
  type: 'about:blank',
  title: 'Error',
  status,
  ...extra,
});

describe('portfolioSummary and deletionText (microcopy, section 11; frame C3)', () => {
  it('counts assets and operations, in the singular when there is one', () => {
    expect(portfolioSummary(portfolio({}))).toBe('6 ativos · 11 operações');
    expect(portfolioSummary(portfolio({ assetCount: 1, operationCount: 1 }))).toBe(
      '1 ativo · 1 operação',
    );
    expect(portfolioSummary(portfolio({ assetCount: 0, operationCount: 0 }))).toBe(
      'Sem operações ainda',
    );
    expect(portfolioSummary(portfolio({ assetCount: 0, operationCount: 4 }))).toBe(
      'nenhuma posição aberta · 4 operações',
    );
  });

  it('returnCells: the TWR with sign, "—" without operations or with less than 12 months (B10)', () => {
    const cells = (returns?: PortfolioReturns) =>
      returnCells(returns).map(({ text, tone, caption }) => [text, tone, caption]);

    expect(cells(SHORT)).toEqual([
      ['+ 9,84%', 'positive', 'desde 05/01/2026'],
      ['—', 'neutral', 'menos de 12 meses'],
    ]);
    expect(cells(FULL)[1]).toEqual(['− 1,70%', 'negative', '29/10/2025 a 29/10/2026']);
    expect(cells(undefined)).toEqual([
      ['—', 'neutral', ''],
      ['—', 'neutral', ''],
    ]);
  });

  it('says how many operations go with the portfolio', () => {
    expect(deletionText(11)).toBe(
      'Isto apaga a carteira e as 11 operações lançadas nela. A posição, o preço médio e o lucro realizado ' +
        'calculados a partir delas deixam de existir. Não dá para desfazer.',
    );
    expect(deletionText(1)).toContain('Isto apaga a carteira e a 1 operação lançada nela.');
  });
});

describe('PortfoliosPage', () => {
  let http: HttpTestingController;
  let handleError: ReturnType<typeof vi.fn>;

  const open = async (
    list: PortfolioDto[] | 'pending' = SEED,
    totals: PortfolioTotals | 'pending' = TOTALS,
  ) => {
    const harness = await RouterTestingHarness.create();
    document.body.appendChild(harness.fixture.nativeElement);
    await harness.navigateByUrl('/carteiras');
    const element = harness.routeNativeElement as HTMLElement;
    const stable = () => harness.fixture.whenStable();
    if (list !== 'pending') {
      http.expectOne({ method: 'GET', url: LIST_URL }).flush(list);
      if (totals !== 'pending' && list.length) http.expectOne(TOTALS_URL).flush(totals);
      await stable();
    }
    const button = (name: string) =>
      [...element.querySelectorAll('button')].find(
        (b) => (b.getAttribute('aria-label') ?? b.textContent?.trim()) === name,
      ) as HTMLButtonElement;
    const type = async (id: string, value: string) => {
      const input = element.querySelector(`#${id}`) as HTMLInputElement;
      input.value = value;
      input.dispatchEvent(new Event('input'));
      await stable();
    };
    const cards = () =>
      [...element.querySelectorAll('li')].map(
        (li) =>
          `${li.querySelector('a')?.textContent?.trim()} ${li.querySelector('p')?.textContent?.trim()}`,
      );
    const hint = () => element.querySelector('#portfolio-name-hint')?.textContent?.trim();
    return { harness, element, stable, button, type, cards, hint };
  };

  beforeEach(() => {
    handleError = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideApiConfiguration(API),
        provideRouter([{ path: 'carteiras', component: PortfoliosPage }]),
        { provide: ErrorHandler, useValue: { handleError } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  // GET /portfolios/totals goes after a list with a portfolio and after a deletion; the tests about it answer it.
  afterEach(() => {
    for (const request of http.match(TOTALS_URL)) request.flush(TOTALS);
    http.verify();
  });

  describe('with data', () => {
    it('shows each portfolio with its assets, operations, equity and returns (B8, B10; D64)', async () => {
      const { element, cards } = await open();

      expect(element.querySelector('h1')?.textContent?.trim()).toBe('Suas carteiras');
      expect(cards()).toEqual([
        'Longo prazo 6 ativos · 11 operações',
        'Dividendos 3 ativos · 6 operações',
        'Testes FII Sem operações ainda',
      ]);
      const [longTerm, dividends, empty] = [...element.querySelectorAll('li')].map(text);
      // 12 months null with SHORT_HISTORY: "—" and "menos de 12 meses" (microcopy, 13.5).
      expect(longTerm).toContain(
        'Patrimônio R$ 16.743,50 valor de mercado Rentabilidade total + 9,84% desde 05/01/2026 ' +
          'Rentabilidade 12 meses — menos de 12 meses',
      );
      expect(dividends).toContain(
        'R$ 4.612,40 valor de mercado Rentabilidade total + 14,25% desde 12/02/2025 ' +
          'Rentabilidade 12 meses − 1,70% 29/10/2025 a 29/10/2026',
      );
      expect(empty).toContain('Lance a primeira operação para ver patrimônio e rentabilidade.');
      expect(empty).not.toContain('Patrimônio R$');
      // A gain or loss is said by the sign, the color only follows it (handoff U5).
      const returns = [...element.querySelectorAll('li dd')].filter((dd) =>
        /%$/.test(dd.textContent!.trim()),
      );
      expect(returns.map((dd) => dd.className.match(/text-(positive|negative)/)?.[1])).toEqual([
        'positive',
        'positive',
        'negative',
      ]);
      // The card has no ⓘ: the calculation is in the Detail.
      expect(element.querySelector('li app-derived-value-explainer')).toBeNull();
      // The close of the cards is visible even if "Patrimônio somado" fails (D64c).
      expect(text(element)).toContain(
        'Fechamento de 29/10/2026 · B3. Rentabilidade pelo método TWR, que desconta aportes e retiradas. ' +
          'Não inclui proventos; renda fixa e cripto pelo custo.',
      );
      expect(element.querySelector('[aria-busy]')).toBeNull();
    });

    it('lists one card per row, each card in one line from lg (D68)', async () => {
      const { element } = await open();
      const card = element.querySelector('li')!;

      // jsdom has no layout: the breakpoints are checked in the classes; widths were measured in a browser.
      expect(card.className).toContain('lg:flex-row');
      expect(card.className).not.toContain('md:flex-row');
      expect(card.className).not.toContain('xl:');
      expect(element.querySelector('ul')!.className).not.toContain('grid-cols');
      expect(card.querySelector('dl')!.className).toContain('lg:w-130');
      expect(card.querySelector('dl')!.className).not.toContain('md:w-130');
    });

    it('shows "Patrimônio somado" with its ⓘ and the date and source of the close (USER_EQUITY, D64c)', async () => {
      const { element, stable } = await open(SEED, 'pending');
      http.expectOne(TOTALS_URL).flush(TOTALS);
      await stable();

      const header = text(element.querySelector('header'));
      expect(header).toContain('Patrimônio somado: R$ 21.355,90');
      expect(header).toContain('· fechamento de 29/10/2026 · B3');
      expect(
        element.querySelector('header [aria-label="Como foi calculado: Patrimônio somado"]'),
      ).not.toBeNull();
    });

    it('says when no close of the B3 was loaded yet (microcopy, 13.5)', async () => {
      const { element, stable } = await open(SEED, 'pending');
      http.expectOne(TOTALS_URL).flush({ ...TOTALS, marketData: { ...MARKET, closeDate: null } });
      await stable();

      expect(text(element.querySelector('header'))).toContain(
        'Sem fechamento da B3 carregado ainda.',
      );
    });

    it('a failed "Patrimônio somado" stays in its line, with "Tentar de novo" calling only it again', async () => {
      const { element, stable, button, cards } = await open(SEED, 'pending');
      http.expectOne(TOTALS_URL).flush(problem(500), { status: 500, statusText: 'Error' });
      await stable();

      // An alert: after a deletion the focus is on the title, so the failure must be announced.
      expect(text(element.querySelector('header [role="alert"]'))).toBe(
        'Patrimônio somado indisponível. Tentar de novo',
      );
      expect(cards()).toHaveLength(3);
      expect(text(element)).toContain('Fechamento de 29/10/2026 · B3.');
      expect(handleError).not.toHaveBeenCalled(); // a 5xx is expected (U7a)

      button('Tentar de novo').click();
      http.expectOne(TOTALS_URL).flush(TOTALS);
      http.expectNone(LIST_URL);
      await stable();
      expect(text(element.querySelector('header'))).toContain('Patrimônio somado: R$ 21.355,90');
    });

    it('shows the skeleton of "Patrimônio somado" only after 300 ms', async () => {
      const { element, stable } = await open(SEED, 'pending');
      const line = () => element.querySelector('header [aria-busy="true"]');
      expect(line()?.textContent?.trim()).toBe('');

      await new Promise((resolve) => setTimeout(resolve, SKELETON_DELAY_MS + 20));
      await stable();
      expect(line()?.textContent).toContain('Carregando o patrimônio…');
    });

    it('opens the portfolio from the name link, with the delete icon above it (D51)', async () => {
      const { element, button } = await open();
      const link = element.querySelector('li a') as HTMLAnchorElement;

      expect(link.getAttribute('href')).toBe('/carteiras/p1');
      expect(link.textContent?.trim()).toBe('Longo prazo');
      expect(link.title).toBe('Longo prazo');
      expect(button('Excluir carteira Longo prazo')).toBeDefined();
      expect(button('Excluir carteira Testes FII')).toBeDefined();
      // The arrow is decorative: the link is the name.
      expect(element.querySelectorAll('li a')).toHaveLength(3);
    });

    it('below 768 px, "Nova carteira" takes the full width and the touch targets are 44 px (frame 95-1858)', async () => {
      const { button } = await open();

      // jsdom applies no CSS: the classes are the breakpoint; the E2E mobile project measures the real sizes.
      expect([...button('Nova carteira').classList]).toEqual(
        expect.arrayContaining(['w-full', 'md:w-auto', 'h-11']),
      );
      expect([...button('Excluir carteira Longo prazo').classList]).toEqual(
        expect.arrayContaining(['size-11', 'md:size-8']),
      );
    });
  });

  describe('loading', () => {
    it('shows the skeleton only after 300 ms without an answer, with "Nova carteira" disabled', async () => {
      const { element, stable, button } = await open('pending');

      expect(element.querySelector('[aria-busy="true"]')?.textContent?.trim()).toBe('');
      expect(button('Nova carteira').disabled).toBe(true);

      await new Promise((resolve) => setTimeout(resolve, SKELETON_DELAY_MS + 20));
      await stable();
      expect(element.querySelector('[aria-busy="true"]')?.textContent).toContain(
        'Carregando suas carteiras…',
      );

      http.expectOne(LIST_URL).flush(SEED);
      http.expectOne(TOTALS_URL).flush(TOTALS);
      await stable();
      expect(element.querySelector('[aria-busy]')).toBeNull();
      expect(button('Nova carteira').disabled).toBe(false);
    });
  });

  describe('error (U7a)', () => {
    it('shows the error card and "Tentar de novo" loads again, with the focus on the title', async () => {
      const { element, stable, button, cards } = await open('pending');
      http.expectOne(LIST_URL).flush(problem(500), { status: 500, statusText: 'Error' });
      await stable();

      const alert = element.querySelector('[role="alert"]');
      expect(alert?.textContent).toContain('Não conseguimos carregar suas carteiras');
      expect(alert?.textContent).toContain(
        'O servidor teve um problema. Suas carteiras e operações continuam salvas.',
      );
      expect(button('Nova carteira').disabled).toBe(true);

      button('Tentar de novo').click();
      await stable();
      expect(element.querySelector('[role="alert"]')).toBeNull();
      expect(document.activeElement?.tagName).toBe('H1');

      http.expectOne(LIST_URL).flush(SEED);
      // The retry also brings "Patrimônio somado": it is asked after the list.
      http.expectOne(TOTALS_URL).flush(TOTALS);
      await stable();
      expect(cards()).toHaveLength(3);
      expect(text(element.querySelector('header'))).toContain('Patrimônio somado: R$ 21.355,90');
      expect(handleError).not.toHaveBeenCalled();
    });

    it('also reports an answer the front did not expect (400), a bug of the front', async () => {
      const { element, stable } = await open('pending');
      http.expectOne(LIST_URL).flush(problem(400), { status: 400, statusText: 'Bad Request' });
      await stable();

      expect(element.querySelector('[role="alert"]')).not.toBeNull();
      expect(handleError).toHaveBeenCalledTimes(1);
      expect(handleError).toHaveBeenCalledWith(expect.objectContaining({ status: 400 }));
    });
  });

  describe('empty', () => {
    it('guides the creation of the first portfolio, without the "Nova carteira" button', async () => {
      const { element, button } = await open([]);

      expect(element.querySelector('h2')?.textContent?.trim()).toBe('Você ainda não tem carteiras');
      // A user without portfolios has no "Patrimônio somado" (microcopy, 13.5).
      expect(element.textContent).not.toContain('Patrimônio somado');
      expect(button('Nova carteira')).toBeUndefined();
      expect(button('Cancelar')).toBeUndefined();
      const input = element.querySelector('#portfolio-name') as HTMLInputElement;
      expect(element.querySelector('label[for="portfolio-name"]')?.textContent?.trim()).toBe(
        'Nome da carteira',
      );
      expect(input.placeholder).toBe('Ex.: Longo prazo');
    });

    it('creates the first portfolio and shows it in the list (RN02)', async () => {
      const { stable, button, type, cards } = await open([]);
      await type('portfolio-name', 'Longo prazo');

      button('Criar carteira').click();
      await stable();
      expect(button('Criar carteira').disabled).toBe(true);
      expect(button('Criar carteira').getAttribute('aria-busy')).toBe('true');

      const request = http.expectOne({ method: 'POST', url: LIST_URL });
      expect(request.request.body).toEqual({ name: 'Longo prazo' });
      request.flush(portfolio({ operationCount: 0, assetCount: 0, lastTradeDate: null }), {
        status: 201,
        statusText: 'Created',
      });
      await stable();

      expect(cards()).toEqual(['Longo prazo Sem operações ainda']);
      expect(document.activeElement?.id).toBe('portfolio-p1');
    });

    it('asks for a name before sending (RN02) and focuses the field', async () => {
      const { stable, button, hint } = await open([]);

      button('Criar carteira').click();
      await stable();

      expect(hint()).toBe('Dê um nome à carteira.');
      expect(document.activeElement?.id).toBe('portfolio-name');
      http.expectNone({ method: 'POST', url: LIST_URL });
    });
  });

  describe('create', () => {
    const openPanel = async () => {
      const page = await open();
      page.button('Nova carteira').click();
      await page.stable();
      return page;
    };

    it('"Nova carteira" opens the panel with the focus in the name, and "Cancelar" closes it', async () => {
      const { element, stable, button } = await openPanel();

      expect(element.querySelector('#new-portfolio-title')?.textContent?.trim()).toBe(
        'Nova carteira',
      );
      expect(document.activeElement?.id).toBe('portfolio-name');

      button('Cancelar').click();
      await stable();
      expect(element.querySelector('#portfolio-name')).toBeNull();
    });

    it('shows a repeated name (409 ALREADY_EXISTS) in the field and keeps the panel (RN02)', async () => {
      const { stable, button, type, hint, element } = await openPanel();
      await type('portfolio-name', 'Longo prazo');
      button('Criar carteira').click();
      await stable();

      http.expectOne({ method: 'POST', url: LIST_URL }).flush(
        problem(409, {
          errors: [{ field: 'name', code: 'ALREADY_EXISTS', message: 'name already exists' }],
        }),
        { status: 409, statusText: 'Conflict' },
      );
      await stable();

      const input = element.querySelector('#portfolio-name') as HTMLInputElement;
      expect(hint()).toBe('Você já tem uma carteira com este nome. Escolha outro.');
      expect(input.getAttribute('aria-invalid')).toBe('true');
      expect(input.value).toBe('Longo prazo');
      expect(document.activeElement).toBe(input);
      expect(button('Criar carteira').disabled).toBe(false);
      expect(handleError).not.toHaveBeenCalled();
    });

    it('shows a too long name (400 TOO_LONG) with the limit from params (D56)', async () => {
      const { stable, button, type, hint } = await openPanel();
      await type('portfolio-name', 'x'.repeat(151));
      button('Criar carteira').click();
      await stable();

      http.expectOne({ method: 'POST', url: LIST_URL }).flush(
        problem(400, {
          errors: [{ field: 'name', code: 'TOO_LONG', message: 'too long', params: { max: 150 } }],
        }),
        { status: 400, statusText: 'Bad Request' },
      );
      await stable();

      expect(hint()).toBe('Use até 150 caracteres.');
    });

    it('adds the new portfolio at the end and closes the panel', async () => {
      const { element, stable, button, type, cards } = await openPanel();
      await type('portfolio-name', 'Aposentadoria');
      button('Criar carteira').click();
      await stable();

      http
        .expectOne({ method: 'POST', url: LIST_URL })
        .flush(portfolio({ id: 'p4', name: 'Aposentadoria', operationCount: 0, assetCount: 0 }));
      await stable();

      expect(cards().at(-1)).toBe('Aposentadoria Sem operações ainda');
      expect(element.querySelector('#portfolio-name')).toBeNull();
    });

    it('reports an unexpected failure and leaves a connection failure to the shell banner', async () => {
      const { stable, button, type } = await openPanel();
      await type('portfolio-name', 'Aposentadoria');

      button('Criar carteira').click();
      await stable();
      http.expectOne(LIST_URL).flush(problem(500), { status: 500, statusText: 'Error' });
      await stable();
      expect(handleError).toHaveBeenCalledTimes(1);

      button('Criar carteira').click();
      await stable();
      http.expectOne(LIST_URL).error(new ProgressEvent('error'), { status: 0 });
      await stable();
      expect(handleError).toHaveBeenCalledTimes(1);
      expect(button('Criar carteira').disabled).toBe(false);
    });
  });

  describe('delete (ConfirmDialog, C3)', () => {
    const openDialog = async (name = 'Longo prazo') => {
      const page = await open();
      page.button(`Excluir carteira ${name}`).click();
      await page.stable();
      const dialog = page.element.querySelector('app-confirm-dialog dialog') as HTMLDialogElement;
      const confirm = () => page.button('Excluir carteira');
      return { ...page, dialog, confirm };
    };

    it('says how many operations are deleted and enables "Excluir carteira" only with the name typed', async () => {
      const { dialog, confirm, type } = await openDialog();

      expect(dialog.textContent).toContain('Excluir a carteira “Longo prazo”?');
      expect(dialog.textContent).toContain(
        'Isto apaga a carteira e as 11 operações lançadas nela.',
      );
      expect(document.activeElement?.id).toBe('confirm-dialog-input');
      expect(confirm().disabled).toBe(true);

      await type('confirm-dialog-input', 'Dividendos');
      expect(confirm().disabled).toBe(true);
      await type('confirm-dialog-input', 'Longo prazo');
      expect(confirm().disabled).toBe(false);
    });

    it('deletes the portfolio and its card, with the focus back on the title', async () => {
      const { element, stable, confirm, type, cards } = await openDialog();
      await type('confirm-dialog-input', 'Longo prazo');

      confirm().click();
      await stable();
      expect(confirm().getAttribute('aria-busy')).toBe('true');

      http
        .expectOne({ method: 'DELETE', url: `${LIST_URL}/p1` })
        .flush(null, { status: 204, statusText: 'No Content' });
      await stable();

      expect(element.querySelector('app-confirm-dialog dialog')).toBeNull();
      expect(cards()).toEqual([
        'Dividendos 3 ativos · 6 operações',
        'Testes FII Sem operações ainda',
      ]);
      expect(document.activeElement?.tagName).toBe('H1');
      // Reloaded: the deleted portfolio left "Patrimônio somado".
      expect(http.match(TOTALS_URL)).toHaveLength(1);
    });

    it('treats a 404 as already deleted (another tab) and updates the list', async () => {
      const { stable, confirm, type, cards } = await openDialog('Testes FII');
      await type('confirm-dialog-input', 'Testes FII');

      confirm().click();
      await stable();
      http
        .expectOne(`${LIST_URL}/p3`)
        .flush(problem(404), { status: 404, statusText: 'Not Found' });
      await stable();

      expect(cards()).toHaveLength(2);
      expect(handleError).not.toHaveBeenCalled();
    });

    it('keeps the dialog open on an unexpected failure and reports it', async () => {
      const { element, stable, confirm, type, cards } = await openDialog();
      await type('confirm-dialog-input', 'Longo prazo');

      confirm().click();
      await stable();
      http.expectOne(`${LIST_URL}/p1`).flush(problem(500), { status: 500, statusText: 'Error' });
      await stable();

      expect(element.querySelector('app-confirm-dialog dialog')).not.toBeNull();
      expect(confirm().disabled).toBe(false);
      expect(handleError).toHaveBeenCalledTimes(1);
      expect(cards()).toHaveLength(3);
    });

    it('"Cancelar" closes without deleting', async () => {
      const { element, stable, button, cards } = await openDialog();

      button('Cancelar').click();
      await stable();

      expect(element.querySelector('app-confirm-dialog dialog')).toBeNull();
      expect(cards()).toHaveLength(3);
      http.expectNone({ method: 'DELETE' });
    });
  });
});
