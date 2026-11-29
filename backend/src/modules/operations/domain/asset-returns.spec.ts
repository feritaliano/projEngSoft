import { Decimal } from '../../../shared/domain/decimal';
import { LocalDate } from '../../../shared/domain/local-date';
import type { ClosePoint } from '../../market-data/domain/market-data';
import { assetPerformance, assetQuotes } from './asset-returns';
import type { DerivedValue } from './derived-value';
import type { MarketIndexes } from './portfolio-returns';

const AS_OF = LocalDate.parse('2026-11-29');
const CLOSE_DATE = '2026-11-12';

const rows = (pairs: [string, string][]) =>
  pairs.map(([date, value]) => ({ date, value }));
const closesOf = (pairs: [string, string][]): ClosePoint[] =>
  pairs.map(([date, close]) => ({ date, close }));

const round = (value: string | null | undefined) =>
  value == null ? value : new Decimal(value).toFixed(6);
const inputsOf = (value: DerivedValue | null | undefined) =>
  value?.inputs.map((input) => [input.name, input.value, input.referenceDate]);

// Hand case: 12/10/2026 is a holiday, so the one-month window (from 12/10) starts at the close of 09/10; the six-month
// window (from 12/05) starts at the close of 11/05. Nothing before 11/05: one year and more is SHORT_HISTORY.
const CLOSES = closesOf([
  ['2026-05-11', '25.00'],
  ['2026-10-09', '30.00'],
  ['2026-10-13', '31.00'],
  ['2026-11-11', '32.00'],
  ['2026-11-12', '32.80'],
]);
const INDEXES: MarketIndexes = {
  cdi: rows([
    ['2026-05-11', '0.1'],
    ['2026-05-12', '0.1'],
    ['2026-10-09', '0.1'],
    ['2026-10-13', '0.1'],
    ['2026-11-11', '0.1'],
  ]),
  ipca: rows([
    ['2026-05-01', '0.1'],
    ['2026-06-01', '0.2'],
    ['2026-07-01', '0.3'],
    ['2026-08-01', '-0.1'],
    ['2026-09-01', '0.4'],
    ['2026-10-01', '0.5'],
  ]),
  ibov: rows([
    ['2026-05-11', '90000'],
    ['2026-10-09', '100000'],
    ['2026-11-12', '105000'],
  ]),
};

describe('assetQuotes (C2, D64)', () => {
  it('gives the last close and the day change over the previous close of the asset, by hand', () => {
    const quotes = assetQuotes(CLOSES, CLOSE_DATE, 'P1Y', AS_OF);

    expect(quotes.lastClose).toEqual({
      value: '32.80',
      date: '2026-11-12',
      source: 'B3_COTAHIST',
    });
    // (32.80 − 32.00) ÷ 32.00 × 100 = 2.5
    expect(quotes.dayChangePercent).toEqual({
      value: '2.5',
      formulaCode: 'ASSET_DAY_CHANGE_PERCENT',
      asOf: '2026-11-29',
      inputs: [
        {
          name: 'lastClose',
          value: '32.80',
          referenceDate: '2026-11-12',
          source: 'MARKET',
          marketSource: 'B3_COTAHIST',
        },
        {
          name: 'previousClose',
          value: '32.00',
          referenceDate: '2026-11-11',
          source: 'MARKET',
          marketSource: 'B3_COTAHIST',
        },
      ],
    });
    expect(quotes.unavailableReason).toBeUndefined();
  });

  it('lists the closes of the window, oldest first, from its start on', () => {
    expect(assetQuotes(CLOSES, CLOSE_DATE, 'P1M', AS_OF).series).toEqual(
      closesOf([
        ['2026-10-13', '31.00'],
        ['2026-11-11', '32.00'],
        ['2026-11-12', '32.80'],
      ]),
    );
  });

  it.each(['P1Y', 'MAX'] as const)(
    'starts a %s window longer than the history at the first close',
    (period) => {
      const quotes = assetQuotes(CLOSES, CLOSE_DATE, period, AS_OF);
      expect(quotes.period).toBe(period);
      expect(quotes.series).toEqual(CLOSES);
    },
  );

  it('has no day change, and no reason, on the first trading day of the asset', () => {
    const quotes = assetQuotes(
      closesOf([['2026-11-12', '10']]),
      CLOSE_DATE,
      'P1Y',
      AS_OF,
    );
    expect(quotes.lastClose?.value).toBe('10');
    expect(quotes.dayChangePercent).toBeNull();
    expect(quotes.unavailableReason).toBeUndefined();
  });

  it.each([
    ['an asset without closes', [], CLOSE_DATE],
    ['a market without any close', [], null],
  ])('answers NO_QUOTE with an empty series for %s', (_, closes, closeDate) => {
    expect(assetQuotes(closes, closeDate, 'P6M', AS_OF)).toEqual({
      lastClose: null,
      dayChangePercent: null,
      unavailableReason: 'NO_QUOTE',
      period: 'P6M',
      series: [],
    });
  });
});

describe('an asset whose last close is before the close date of the market (illiquid or suspended)', () => {
  // Last close 05/11, market closed on 12/11: the windows end at the asset's own last close.
  const STALE = closesOf([
    ['2026-10-02', '20.00'],
    ['2026-10-05', '21.00'],
    ['2026-10-20', '22.00'],
    ['2026-11-04', '23.00'],
    ['2026-11-05', '24.00'],
  ]);

  it('dates the last close by the asset and changes it over its previous close, by hand', () => {
    const quotes = assetQuotes(STALE, CLOSE_DATE, 'P1M', AS_OF);

    expect(quotes.lastClose?.date).toBe('2026-11-05');
    // (24.00 − 23.00) ÷ 23.00 × 100 = 4.347826…
    expect(round(quotes.dayChangePercent?.value)).toBe('4.347826');
    // One month up to 05/11: from 05/10 on.
    expect(quotes.series.map((close) => close.date)).toEqual([
      '2026-10-05',
      '2026-10-20',
      '2026-11-04',
      '2026-11-05',
    ]);
  });

  it('measures a window from its start up to the last close of the asset, by hand', () => {
    const performance = assetPerformance(
      STALE,
      INDEXES,
      CLOSE_DATE,
      'P1M',
      AS_OF,
    );
    const month = performance.periods[0].comparison;

    expect([month?.from, month?.to]).toEqual(['2026-10-05', '2026-11-05']);
    // (24.00 ÷ 21.00 − 1) × 100 = 14.285714…
    expect(round(month?.value.value)).toBe('14.285714');
    expect(inputsOf(month?.value)).toEqual([
      ['startClose', '21.00', '2026-10-05'],
      ['endClose', '24.00', '2026-11-05'],
    ]);
    expect(performance.series.map((point) => point.date)).toEqual([
      '2026-10-20',
      '2026-11-04',
      '2026-11-05',
    ]);
    expect(performance.unavailableReason).toBeUndefined();
  });
});

describe('assetPerformance (C3, D64)', () => {
  const performance = assetPerformance(
    CLOSES,
    INDEXES,
    CLOSE_DATE,
    'P1M',
    AS_OF,
  );
  const byPeriod = (period: string) =>
    performance.periods.find((entry) => entry.period === period)!;

  it('lists every window but MAX, in the order of MarketPeriod', () => {
    expect(performance.periods.map((entry) => entry.period)).toEqual([
      'P1M',
      'P6M',
      'P1Y',
      'P2Y',
      'P5Y',
    ]);
  });

  it('gives the return of a window close to close, from the last close at or before its start, by hand', () => {
    const { comparison } = byPeriod('P1M');

    expect(comparison?.from).toBe('2026-10-12');
    expect(comparison?.to).toBe(CLOSE_DATE);
    // (32.80 ÷ 30.00 − 1) × 100 = 9.333333…
    expect(comparison?.value.formulaCode).toBe('ASSET_RETURN');
    expect(round(comparison?.value.value)).toBe('9.333333');
    expect(inputsOf(comparison?.value)).toEqual([
      ['startClose', '30.00', '2026-10-09'],
      ['endClose', '32.80', '2026-11-12'],
    ]);
    expect(comparison?.value.inputs[0]).toMatchObject({
      source: 'MARKET',
      marketSource: 'B3_COTAHIST',
    });
  });

  it('compares the window with CDI, Ibovespa and IPCA over the same window, by hand', () => {
    const oneMonth = byPeriod('P1M').comparison;
    // CDI: the rates dated in [12/10, 12/11): 13/10 and 11/11, so 1.001² − 1.
    expect(round(oneMonth?.cdi?.value)).toBe('0.200100');
    // Ibovespa from the point at or before the start (09/10) to 12/11: 105000 ÷ 100000 − 1.
    expect(oneMonth?.ibov?.value).toBe('5');
    expect(inputsOf(oneMonth?.ibov)).toEqual([
      ['startValue', '100000', '2026-10-09'],
      ['endValue', '105000', '2026-11-12'],
    ]);
    // No whole month inside [13/10, 12/11].
    expect(oneMonth?.ipca).toBeNull();

    const sixMonths = byPeriod('P6M').comparison;
    // (32.80 ÷ 25.00 − 1) × 100
    expect(sixMonths?.value.value).toBe('31.2');
    // Rates dated in [12/05, 12/11): 12/05, 09/10, 13/10, 11/11.
    expect(round(sixMonths?.cdi?.value)).toBe('0.400600');
    expect(round(sixMonths?.ibov?.value)).toBe('16.666667');
    // June to October: 1.002 × 1.003 × 0.999 × 1.004 × 1.005 − 1.
    expect(round(sixMonths?.ipca?.value)).toBe('1.305708');
  });

  it.each(['P1Y', 'P2Y', 'P5Y'])(
    'has %s as SHORT_HISTORY without a close at or before its start',
    (period) => {
      expect(byPeriod(period)).toEqual({
        period,
        comparison: null,
        unavailableReason: 'SHORT_HISTORY',
      });
    },
  );

  it('charts the chosen window: every close after its start close, cumulative, with the benchmarks', () => {
    expect(performance.period).toBe('P1M');
    expect(performance.unavailableReason).toBeUndefined();
    expect(
      performance.series.map((point) => [
        point.date,
        round(point.value),
        round(point.cdi),
        point.ibov,
        point.ipca,
      ]),
    ).toEqual([
      // No CDI rate in [12/10, 13/10) and no Ibovespa point after 09/10 yet; on 11/11 the last CDI rate used (13/10)
      // is more than 7 days old: the series does not reach the point.
      ['2026-10-13', '3.333333', null, null, null],
      ['2026-11-11', '6.666667', null, null, null],
      ['2026-11-12', '9.333333', '0.200100', '5', null],
    ]);
  });

  it('charts a window longer than the history from the first close', () => {
    const chart = assetPerformance(CLOSES, INDEXES, CLOSE_DATE, 'P5Y', AS_OF);
    expect(chart.series.map((point) => point.date)).toEqual([
      '2026-10-09',
      '2026-10-13',
      '2026-11-11',
      '2026-11-12',
    ]);
    expect(chart.series[3].value).toBe('31.2');
    expect(
      assetPerformance(CLOSES, INDEXES, CLOSE_DATE, 'MAX', AS_OF).series,
    ).toEqual(chart.series);
  });

  it('has SHORT_HISTORY on top when the chart is empty: a single close (first trading day)', () => {
    const single = assetPerformance(
      closesOf([['2026-11-12', '10']]),
      INDEXES,
      CLOSE_DATE,
      'P1Y',
      AS_OF,
    );

    expect(single.series).toEqual([]);
    expect(single.unavailableReason).toBe('SHORT_HISTORY');
    expect(
      single.periods.every(
        (entry) => entry.unavailableReason === 'SHORT_HISTORY',
      ),
    ).toBe(true);
  });

  it('answers NO_QUOTE for every window and an empty chart without closes', () => {
    expect(assetPerformance([], INDEXES, CLOSE_DATE, 'P1Y', AS_OF)).toEqual({
      periods: ['P1M', 'P6M', 'P1Y', 'P2Y', 'P5Y'].map((period) => ({
        period,
        comparison: null,
        unavailableReason: 'NO_QUOTE',
      })),
      period: 'P1Y',
      series: [],
      unavailableReason: 'NO_QUOTE',
    });
  });
});
