import { DerivedValue } from '../../api/models';
import { FORMULA_CODE } from '../../api/models/formula-code-array';
import {
  ALLOCATION_PERCENT,
  AVG_PRICE,
  CDI,
  DAY_CHANGE,
  EQUITY,
  GROSS,
  IBOV,
  IPCA,
  MARKET_VALUE,
  PETR4,
  PORTFOLIO_COST,
  PORTFOLIO_PROFIT,
  POSITION_PROFIT,
  SALE_PROFIT,
  TOTAL_BUY,
  TOTAL_COST,
  TOTAL_PROFIT,
  TWR,
  UNREALIZED,
  UNREALIZED_PERCENT,
  USER_EQUITY,
} from '../../../testing/derived-values';
import { explain, triggerLabel } from './explanation';
import { FORMULA_TEXTS } from './microcopy.pt-BR';

const NBSP = String.fromCharCode(0xa0);
const plain = (value: string) => value.replaceAll(NBSP, ' ');
const rows = (value: DerivedValue, asset: typeof PETR4 | null = PETR4) =>
  explain({ value, asset }).rows.map((r) => ({ ...r, value: plain(r.value) }));

describe('explain (C1, the formulaCode of the microcopy, sections 3 and 13.4)', () => {
  it('has the texts of every formulaCode of the contract: the 9 of S1, the 19 of S1+ (D64) and the Lucro total (D68)', () => {
    const missing = FORMULA_CODE.filter((code) => {
      const texts = FORMULA_TEXTS[code];
      return ![texts.label, texts.of, texts.formula, texts.explanation].every(Boolean);
    });
    expect(FORMULA_CODE).toHaveLength(29);
    expect(missing).toEqual([]);
  });

  it('MARKET_VALUE: the close as a MARKET input, note (E) and the footer of the market (13.2, 13.3)', () => {
    const e = explain({ value: MARKET_VALUE, asset: PETR4 });

    expect(e.heading).toBe('Valor de mercado · PETR4');
    expect(rows(MARKET_VALUE).map((r) => [r.label, r.origin, r.value])).toEqual([
      ['Quantidade em carteira', 'Suas operações até 29/10/2026', '100'],
      ['Último fechamento', 'Fechamento de 29/10/2026 · B3 (COTAHIST)', 'R$ 35,20'],
    ]);
    expect(e.account).toBe('100 × 35,20 = 3.520,00');
    expect(e.notes).toEqual([
      'Os fechamentos da B3 não são ajustados por desdobramento ou grupamento. Se houve um no período, este número fica distorcido até a etapa S2.',
    ]);
    expect(e.footer).toBe(
      'Calculado em 30/10/2026 a partir das suas operações nesta carteira e dos fechamentos da B3.',
    );
  });

  it('percentages: with sign and 2 places in the panel, "%" in the account; links say "Ver cálculo da …" (13.1)', () => {
    const e = explain({ value: UNREALIZED_PERCENT, asset: PETR4 });

    expect(e.value).toBe('+ 9,89%');
    expect(e.tone).toBe('positive');
    expect(e.account).toBe('316,73 ÷ 3.203,27 × 100 = 9,89%');
    expect(rows(UNREALIZED_PERCENT)[0]).toMatchObject({
      label: 'Ganho ou perda não realizado',
      origin: 'Ver cálculo do ganho ou perda não realizado',
      value: '+ R$ 316,73',
      tone: 'positive',
    });
    expect(rows(UNREALIZED)[0].origin).toBe('Ver cálculo do valor de mercado');
  });

  it('POSITION_DAY_CHANGE: a loss with sign, the day operations as their own origin', () => {
    const e = explain({ value: DAY_CHANGE, asset: PETR4 });

    expect(plain(e.value)).toBe('− R$ 12,50');
    expect(e.tone).toBe('negative');
    expect(rows(DAY_CHANGE)[2]).toMatchObject({
      label: 'Compras do dia',
      origin: 'Suas operações de 29/10/2026',
    });
    expect(e.account).toBe('3.520,00 − 3.532,50 − 0,00 + 0,00 = −12,50');
  });

  it('TWR: quotas with 6 places, notes (P) and (E), the calculated quota as its origin', () => {
    const e = explain({ value: TWR, asset: null });

    expect(e.heading).toBe('Rentabilidade (TWR)');
    expect(e.value).toBe('+ 9,84%');
    expect(rows(TWR, null).map((r) => [r.label, r.origin, r.value])).toEqual([
      [
        'Cota no início',
        'Calculada das suas operações e dos fechamentos até 05/01/2026',
        '1,000000',
      ],
      ['Cota no fim', 'Calculada das suas operações e dos fechamentos até 29/10/2026', '1,098412'],
    ]);
    expect(e.account).toBe('(1,098412 ÷ 1,000000 − 1) × 100 = 9,84%');
    expect(e.notes).toHaveLength(2);
    expect(e.notes[0]).toMatch(/^Não inclui proventos/);
    expect(triggerLabel(TWR)).toBe('Como foi calculado: Rentabilidade (TWR)');
  });

  it('CDI, IPCA and Ibovespa: the factor of the rates (the IPCA by month), the points, their own footers', () => {
    const cdi = explain({ value: CDI, asset: null });
    expect(cdi.rows[1].origin).toBe(
      'Fator das taxas diárias do CDI até 29/10/2026 · Banco Central (SGS)',
    );
    expect(cdi.account).toBe('(1,115200 ÷ 1,000000 − 1) × 100 = 11,52%');
    expect(cdi.footer).toBe(
      'Calculado em 30/10/2026 a partir das taxas publicadas pelo Banco Central (SGS).',
    );
    expect(cdi.notes).toEqual([]);

    expect(explain({ value: IPCA, asset: null }).rows[1].origin).toBe(
      'Fator das taxas mensais do IPCA até 09/2026 · Banco Central (SGS)',
    );

    const ibov = explain({ value: IBOV, asset: null });
    expect(rows(IBOV, null).map((r) => [r.origin, r.value])).toEqual([
      ['Pontos de 05/01/2026 · B3', '120.000,00 pontos'],
      ['Pontos de 29/10/2026 · B3', '134.520,00 pontos'],
    ]);
    expect(ibov.footer).toBe(
      'Calculado em 30/10/2026 a partir dos pontos do Ibovespa publicados pela B3.',
    );
  });

  it('ALLOCATION_PERCENT: the group in the label and in its inputs, a weight without sign (13.4)', () => {
    const e = explain({ value: ALLOCATION_PERCENT, asset: null, group: 'Ações' });

    expect(e.heading).toBe('% de Ações na carteira');
    expect(e.value).toBe('39,75%');
    expect(e.rows[0]).toMatchObject({
      label: 'Valor de mercado de Ações',
      origin: 'Ver cálculo do valor de mercado do grupo',
    });
    expect(e.rows[0].link?.group).toBe('Ações');
    expect(explain(e.rows[0].link!).heading).toBe('Valor de mercado de Ações');
    expect(triggerLabel(ALLOCATION_PERCENT, false, 'FIIs')).toBe(
      'Como foi calculado: % de FIIs na carteira',
    );
  });

  it('PORTFOLIO_EQUITY: a sum of the market value of each position; empty, "Nenhuma posição aberta" (13.5)', () => {
    const e = explain({ value: EQUITY, asset: null });

    expect(rows(EQUITY, null)[0]).toMatchObject({
      label: 'PETR4',
      origin: 'Posição aberta · ver cálculo do valor de mercado',
      value: 'R$ 3.520,00',
    });
    expect(e.account).toBe('3.520,00 = 16.743,50');

    const empty = explain({ value: { ...EQUITY, value: '0', inputs: [] }, asset: null });
    expect(empty.empty).toBe('Nenhuma posição aberta nesta carteira.');
    expect(plain(empty.account)).toBe('= R$ 0,00');
  });

  it('PORTFOLIO_TOTAL_PROFIT: the unrealized and the realized profit, each signed and linking to its own calculation (D68)', () => {
    const e = explain({ value: TOTAL_PROFIT, asset: null });

    expect(e.heading).toBe('Lucro total da carteira');
    expect(plain(e.value)).toBe('+ R$ 1.286,10');
    expect(e.tone).toBe('positive');
    expect(rows(TOTAL_PROFIT, null).map((r) => [r.label, r.origin, r.value, r.tone])).toEqual([
      [
        'Ganho ou perda não realizado',
        'Ver cálculo do ganho ou perda não realizado da carteira',
        '+ R$ 592,23',
        'positive',
      ],
      ['Lucro realizado', 'Ver cálculo do lucro realizado da carteira', '+ R$ 693,87', 'positive'],
    ]);
    expect(e.account).toBe('592,23 + 693,87 = 1.286,10');
    expect(e.notes).toHaveLength(2);
    expect(e.footer).toBe(
      'Calculado em 30/10/2026 a partir das suas operações nesta carteira e dos fechamentos da B3.',
    );
  });

  it('USER_EQUITY: one item per portfolio, named by it, linking to its equity, with the footer (U)', () => {
    const e = explain({ value: USER_EQUITY, asset: null });

    expect(rows(USER_EQUITY, null)[0]).toMatchObject({
      label: 'Longo prazo',
      origin: 'Carteira · ver cálculo do patrimônio',
      value: 'R$ 16.743,50',
    });
    expect(e.rows[0].link?.value).toBe(EQUITY);
    expect(e.footer).toBe(
      'Calculado em 30/10/2026 a partir de todas as suas carteiras e dos fechamentos da B3.',
    );
  });

  it('a MARKET input of an unknown source has no origin line', () => {
    const e = explain({
      value: {
        ...MARKET_VALUE,
        inputs: [{ ...MARKET_VALUE.inputs[1], marketSource: 'OTHER' as never }],
      },
      asset: PETR4,
    });
    expect(e.rows[0].origin).toBeNull();
  });

  it('AVG_PRICE_BUY: inputs by name and origin, intermediate PM with 4 places, no sum in the front', () => {
    const e = explain({ value: AVG_PRICE, asset: PETR4 });

    expect(e.heading).toBe('Preço médio (PM) · PETR4');
    expect(plain(e.value)).toBe('R$ 32,03');
    expect(rows(AVG_PRICE).map((r) => [r.label, r.origin, r.value])).toEqual([
      ['Quantidade antes da compra', 'Suas operações até 13/03/2026', '100'],
      ['PM antes da compra', 'Suas operações até 13/03/2026', 'R$ 30,00'],
      ['Quantidade comprada', 'Compra de 14/03/2026 · XP Investimentos', '50'],
      ['Preço unitário', 'Compra de 14/03/2026 · XP Investimentos', 'R$ 36,00'],
      ['Custos (corretagem e taxas)', 'Compra de 14/03/2026 · XP Investimentos', 'R$ 4,90'],
    ]);
    expect(e.account).toBe('(100 × 30,00 + 50 × 36,00 + 4,90) ÷ (100 + 50) = 32,03');
    expect(e.footer).toBe('Calculado em 30/10/2026 a partir das suas operações nesta carteira.');
  });

  it('TOTAL_COST links to the PM it multiplies', () => {
    const e = explain({ value: TOTAL_COST, asset: PETR4 });

    expect(e.account).toBe('100 × 32,0327 = 3.203,27');
    expect(e.rows[1]).toMatchObject({
      label: 'Preço médio',
      origin: 'Ver cálculo do preço médio',
      link: { value: AVG_PRICE, asset: PETR4 },
    });
  });

  it('REALIZED_PROFIT: signed value with tone, sale price label; estimated in the preview (D42)', () => {
    const e = explain({ value: SALE_PROFIT, asset: PETR4 });

    expect(plain(e.value)).toBe('+ R$ 293,47');
    expect(e.tone).toBe('positive');
    expect(e.rows[1].label).toBe('Preço de venda');
    expect(e.account).toBe('50 × 38,00 − 4,90 − 50 × 32,0327 = 293,47');

    const preview = explain({ value: SALE_PROFIT, asset: PETR4 }, true);
    expect(preview.heading).toBe('Lucro realizado estimado · PETR4');
    expect(preview.explanation).toMatch(/Vira lucro realizado quando você salvar a venda\.$/);
    expect(triggerLabel(SALE_PROFIT, true)).toBe('Como foi calculado: Lucro realizado estimado');
  });

  it('POSITION_REALIZED_PROFIT: one row per sale, and the account of the sale when there is one', () => {
    const e = explain({ value: POSITION_PROFIT, asset: PETR4 });

    expect(rows(POSITION_PROFIT)[0]).toMatchObject({
      label: 'Venda de 02/06/2026 · XP Investimentos',
      origin: 'Ver cálculo do lucro realizado',
      value: '+ R$ 293,47',
      tone: 'positive',
    });
    expect(e.account).toBe('50 × 38,00 − 4,90 − 50 × 32,0327 = 293,47');
  });

  it('PORTFOLIO_REALIZED_PROFIT: one row per asset, with its status, and the signed sum', () => {
    const e = explain({ value: PORTFOLIO_PROFIT, asset: null });

    expect(e.heading).toBe('Lucro realizado da carteira');
    expect(rows(PORTFOLIO_PROFIT, null).map((r) => [r.label, r.origin, r.value])).toEqual([
      ['PETR4', 'Posição aberta · ver cálculo do lucro realizado', '+ R$ 293,47'],
      ['MXRF11', 'Posição aberta · ver cálculo do lucro realizado', '− R$ 12,40'],
      ['WEGE3', 'Posição encerrada · ver cálculo do lucro realizado', '+ R$ 412,80'],
    ]);
    expect(e.rows[2].link?.asset?.ticker).toBe('WEGE3');
    expect(e.account).toBe('293,47 − 12,40 + 412,80 = 693,87');
  });

  it('PORTFOLIO_REALIZED_PROFIT without sales says so and sums to zero (microcopy, section 4)', () => {
    const e = explain({ value: { ...PORTFOLIO_PROFIT, value: '0', inputs: [] }, asset: null });

    expect(e.empty).toBe('Nenhuma venda com lucro ou prejuízo nesta carteira.');
    expect(plain(e.account)).toBe('= R$ 0,00');
  });

  it('PORTFOLIO_TOTAL_COST: plain money rows linking to the cost of each asset', () => {
    const e = explain({ value: PORTFOLIO_COST, asset: null });

    expect(rows(PORTFOLIO_COST, null)[0]).toMatchObject({
      label: 'PETR4',
      origin: 'Posição aberta · ver cálculo do custo total',
      value: 'R$ 3.203,27',
      tone: 'neutral',
    });
    expect(e.account).toBe('3.203,27 = 3.203,27');
  });

  it('OPERATION_GROSS and OPERATION_TOTAL_BUY of the preview: the form values are not saved yet', () => {
    expect(rows(GROSS).map((r) => [r.label, r.origin])).toEqual([
      ['Quantidade', 'Do formulário, ainda não salvo'],
      ['Preço unitário', 'Do formulário, ainda não salvo'],
    ]);
    const total = explain({ value: TOTAL_BUY, asset: PETR4 });
    expect(total.rows[0].origin).toBe('Ver cálculo do valor da operação');
    expect(total.account).toBe('1.800,00 + 4,90 = 1.804,90');
    expect(
      explain({
        value: { ...TOTAL_BUY, formulaCode: 'OPERATION_NET_SELL', value: '1795.1' },
        asset: PETR4,
      }).account,
    ).toBe('1.800,00 − 4,90 = 1.795,10');
  });

  it('a negative result keeps the typographic minus; an unknown source shows only the value', () => {
    const loss: DerivedValue = {
      ...SALE_PROFIT,
      value: '-12.4',
      inputs: [{ ...SALE_PROFIT.inputs[0], source: 'FORM' as never }],
    };
    const e = explain({ value: loss, asset: PETR4 });

    expect(e.account).toContain('= −12,40');
    expect(e.rows[0].origin).toBeNull();
    expect(e.account).toContain('50 × —'); // inputs the API left out are a dash, not a guess
  });

  it('decides the sign after rounding: -0.004 is 0,00 without the minus, -12.4 keeps it', () => {
    expect(explain({ value: { ...SALE_PROFIT, value: '-0.004' }, asset: PETR4 }).account).toMatch(
      / = 0,00$/,
    );
    const [first, second, third] = PORTFOLIO_PROFIT.inputs;
    const e = explain({
      value: {
        ...PORTFOLIO_PROFIT,
        value: '-12.408',
        inputs: [
          { ...first, value: '-0.004' },
          { ...second, value: '-0.004' },
          { ...third, value: '-12.4' },
        ],
      },
      asset: null,
    });
    expect(e.account).toBe('0,00 + 0,00 − 12,40 = −12,41');
  });
});
