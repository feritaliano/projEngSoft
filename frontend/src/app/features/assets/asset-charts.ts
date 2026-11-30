import { AssetQuotes, MarketPeriod, ReturnComparison, ReturnPoint } from '../../api/models';
import { lineChart } from '../../shared/charts/line.chart';
import { formatDate, formatMoney, formatMonth } from '../../shared/format/pt-br';
import { Figure, INDEXES, returnLines, signed } from '../portfolios/portfolio-charts';

/** A window by name, in the chips of C3 and in the texts of the charts (microcopy, 13.5 and 13.6). */
export const PERIOD_NAME: Record<MarketPeriod, string> = {
  P1M: '1 mês',
  P6M: '6 meses',
  P1Y: '12 meses',
  P2Y: '24 meses',
  P5Y: '5 anos',
  MAX: 'todo o histórico',
};

/**
 * Axis of daily points. In a month window, or a series inside one month (a short history), every day as "dd/mm",
 * spaced by lineChart. Longer, the month at its first trading day: the first point starts mid-month, so index 0 has
 * no label; at most 12 months on desktop and twice that step on mobile (handoff, "Gráficos no mobile"); with the year
 * beyond 12 months.
 */
export function dailyAxis(dates: readonly string[], period: MarketPeriod, compact: boolean) {
  const starts = dates.flatMap((d, i) =>
    i && d.slice(0, 7) !== dates[i - 1].slice(0, 7) ? [i] : [],
  );
  if (period === 'P1M' || !starts.length) {
    return { labels: dates.map((d) => formatDate(d).slice(0, 5)) };
  }
  const step = Math.ceil(starts.length / 12) * (compact ? 2 : 1);
  const shown = new Set(starts.filter((_, n) => n % step === 0));
  const withYear = period !== 'P6M' && period !== 'P1Y';
  return {
    labels: dates.map((d) => formatMonth(d, withYear)),
    showLabel: (index: number) => shown.has(index),
  };
}

/** Cotação (C2): the daily close of the window, with area (handoff, table of series; microcopy, 13.6). */
export function quotesFigure(ticker: string, { period, series }: AssetQuotes): Figure {
  const dates = series.map((p) => p.date);
  const closes = series.map((p) => formatMoney(p.close));
  return {
    build: (style) =>
      lineChart(
        {
          ...dailyAxis(dates, period, style.compact),
          titles: dates.map(formatDate),
          unit: 'money',
          series: [
            {
              name: ticker,
              color: 1,
              values: series.map((p) => p.close),
              shown: closes,
              area: true,
              endLabel: closes.at(-1),
            },
          ],
        },
        style,
      ),
    summary:
      `Fechamento de ${ticker} de ${formatDate(dates[0])} a ${formatDate(dates[dates.length - 1])}: ` +
      `de ${closes[0]} a ${closes[closes.length - 1]}.`,
    // One line: the frame has no legend.
    legend: [],
    table: {
      caption: `Fechamento diário de ${ticker} no período de ${PERIOD_NAME[period]}`,
      columns: ['Data', 'Fechamento'],
      rows: series.map((p, i) => [formatDate(p.date), closes[i]]),
    },
  };
}

/** The benchmarks in the order of the cards and of the table of C3 (frame 8): Ibovespa, CDI, IPCA. */
export const BENCHMARKS = (['ibov', 'cdi', 'ipca'] as const).map((key) =>
  INDEXES.find((index) => index.key === key)!,
);

/**
 * Rentabilidade acumulada (C3): the asset × CDI × Ibovespa × IPCA in the chosen window. No data table: "Rentabilidade
 * por período" is the alternative (microcopy, 13.6).
 */
export function returnFigure(
  ticker: string,
  period: MarketPeriod,
  series: readonly ReturnPoint[],
  comparison: ReturnComparison,
): Figure {
  const dates = series.map((p) => p.date);
  const benchmarks = BENCHMARKS.map(({ key, name }) => {
    const index = comparison[key];
    return index ? `${name} ${signed(index.value)}` : `${name} sem dado`;
  });
  return {
    build: (style) =>
      lineChart(
        {
          ...dailyAxis(dates, period, style.compact),
          titles: dates.map(formatDate),
          unit: 'percent',
          series: returnLines(series, ticker),
        },
        style,
      ),
    summary:
      `Rentabilidade acumulada em ${PERIOD_NAME[period]}, de ${formatDate(comparison.from)} a ` +
      `${formatDate(comparison.to)}: ${[`${ticker} ${signed(comparison.value.value)}`, ...benchmarks].join(', ')}.`,
    legend: [
      { label: ticker, swatch: 'h-0.5 bg-chart-1' },
      ...INDEXES.map(({ key, name, swatch }) => ({
        label: comparison[key] ? name : `${name} —`,
        swatch,
      })),
    ],
    table: null,
  };
}
