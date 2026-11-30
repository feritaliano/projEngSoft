import {
  closeLine,
  formatAmount,
  formatAveragePrice,
  formatDate,
  formatFactor,
  formatMoney,
  formatMonth,
  formatMonthNumber,
  formatPercent,
  formatQuantity,
  formatSignedMoney,
  formatSignedPercent,
  plural,
  todayInSaoPaulo,
} from './pt-br';

describe('pt-BR formatting of the S1+ (microcopy, 13.1, 13.5 and 13.6)', () => {
  it('formats a percentage in points from the string: 2 places by default, 1 in the columns', () => {
    expect(formatPercent('39.746')).toBe('39,75%');
    expect(formatPercent('21.0249', 1)).toBe('21,0%');
    expect(formatPercent('100')).toBe('100,00%');
    expect(formatPercent('-1.7', 1)).toBe('− 1,7%');
  });

  it('gives a return its sign and tone after rounding, on both sides of zero', () => {
    expect(formatSignedPercent('9.841')).toEqual({ text: '+ 9,84%', tone: 'positive' });
    expect(formatSignedPercent('-1.704')).toEqual({ text: '− 1,70%', tone: 'negative' });
    expect(formatSignedPercent('-0.004')).toEqual({ text: '0,00%', tone: 'neutral' });
    expect(formatSignedPercent('0.004')).toEqual({ text: '0,00%', tone: 'neutral' });
    expect(formatSignedPercent('0.005')).toEqual({ text: '+ 0,01%', tone: 'positive' });
    expect(formatSignedPercent('-0.05', 1)).toEqual({ text: '− 0,1%', tone: 'negative' });
  });

  it('names months for the tables and the axis, and the IPCA month by number', () => {
    expect(formatMonth('2026-10-31')).toBe('out/2026');
    expect(formatMonth('2026-01-30', false)).toBe('jan');
    expect(formatMonthNumber('2026-09-01')).toBe('09/2026');
  });

  it('shows a quota or a factor with 6 places', () => {
    expect(formatFactor('1.0984123456')).toBe('1,098412');
    expect(formatFactor('1')).toBe('1,000000');
  });

  it('says the date and source of the close, or that none was loaded yet', () => {
    expect(closeLine('2026-10-29')).toBe('Fechamento de 29/10/2026 · B3');
    expect(closeLine('2026-10-29', true)).toBe('fechamento de 29/10/2026 · B3');
    expect(closeLine(null)).toBe('Sem fechamento da B3 carregado ainda.');
  });
});

// Intl puts a no-break space (U+00A0) between the currency and the number.
const NBSP = String.fromCharCode(0xa0);
const text = (value: string) => value.replaceAll(NBSP, ' ');

describe('pt-BR formatting (RN11: from the decimal string, no conversion to number)', () => {
  it('formats money with 2 places, rounding the full precision of the API', () => {
    expect(text(formatMoney('16151.27'))).toBe('R$ 16.151,27');
    expect(text(formatMoney('32.0326666666666666666666666666666666666667'))).toBe('R$ 32,03');
    expect(text(formatMoney('0'))).toBe('R$ 0,00');
  });

  it('keeps digits beyond the precision of a double', () => {
    expect(text(formatMoney('12345678901234567.89'))).toBe('R$ 12.345.678.901.234.567,89');
  });

  it('signs gains with + and losses with the typographic minus, and tells the tone', () => {
    expect(formatSignedMoney('693.87')).toEqual({ text: `+ R$${NBSP}693,87`, tone: 'positive' });
    expect(formatSignedMoney('-12.4')).toEqual({ text: `− R$${NBSP}12,40`, tone: 'negative' });
    expect(formatSignedMoney('0')).toEqual({ text: `R$${NBSP}0,00`, tone: 'neutral' });
    expect(formatSignedMoney('-0.001')).toEqual({ text: `R$${NBSP}0,00`, tone: 'neutral' });
  });

  it('formats the quantity by asset class (handoff U5)', () => {
    expect(formatQuantity('1500', 'STOCK')).toBe('1.500');
    expect(formatQuantity('150', 'FII')).toBe('150');
    expect(formatQuantity('0.52', 'FIXED_INCOME')).toBe('0,52');
    expect(formatQuantity('1', 'FIXED_INCOME')).toBe('1,00');
    expect(formatQuantity('0.01250000', 'CRYPTO')).toBe('0,0125');
    expect(formatQuantity('1', 'CRYPTO')).toBe('1');
    expect(formatQuantity('0.00000001', 'CRYPTO')).toBe('0,00000001');
  });

  it('formats the numbers of a "Conta": 2 places, and up to 4 for an average price', () => {
    expect(formatAmount('1804.9')).toBe('1.804,90');
    expect(formatAmount('-0.004')).toBe('0,00');
    expect(formatAmount('-12.4')).toBe('-12,40');
    expect(formatAveragePrice('32.0326666666666666666666666666666666666667')).toBe('32,0327');
    expect(formatAveragePrice('30')).toBe('30,00');
  });

  it('tells today in São Paulo, not in UTC (D54)', () => {
    // 01:30 UTC on 24/11 is still 23/11 in São Paulo (UTC−3).
    expect(todayInSaoPaulo(new Date('2026-11-24T01:30:00Z'))).toBe('2026-11-23');
  });

  it('formats an ISO date as dd/mm/aaaa', () => {
    expect(formatDate('2026-10-28')).toBe('28/10/2026');
  });

  it('pluralizes by count', () => {
    expect(plural(1, 'operação', 'operações')).toBe('1 operação');
    expect(plural(0, 'operação', 'operações')).toBe('0 operações');
  });
});
