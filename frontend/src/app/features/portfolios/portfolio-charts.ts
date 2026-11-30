import type { EChartsCoreOption } from 'echarts/core';
import {
  PortfolioEvolution,
  PortfolioPerformance,
  ReturnComparison,
  ReturnPoint,
} from '../../api/models';
import { ChartStyle, DataTable, LegendItem } from '../../shared/charts/chart-figure';
import { LineSeries, lineChart } from '../../shared/charts/line.chart';
import {
  formatDate,
  formatMoney,
  formatMonth,
  formatPercent,
  formatSignedPercent,
} from '../../shared/format/pt-br';

/** What ChartFigure draws, from the API strings: the plotting itself is in line.chart.ts (FE-1). */
export interface Figure {
  build: (style: ChartStyle) => EChartsCoreOption;
  summary: string;
  legend: LegendItem[];
  /** Null when the page has a table of its own (C3). */
  table: DataTable | null;
}

/** Patrimônio × Valor aplicado at the end of each month (B11; handoff, table of series; microcopy, 13.6). */
export function evolutionFigure({ points }: PortfolioEvolution): Figure {
  const first = points[0];
  const last = points[points.length - 1];
  const equity = points.map((p) => formatMoney(p.equity));
  const invested = points.map((p) => formatMoney(p.invested));
  return {
    build: (style) =>
      lineChart(
        {
          labels: points.map((p) => formatMonth(p.date, false)),
          titles: points.map((p) => formatDate(p.date)),
          unit: 'money',
          series: [
            {
              name: 'Patrimônio',
              color: 1,
              values: points.map((p) => p.equity),
              shown: equity,
              area: true,
              endLabel: 'Patrimônio',
            },
            {
              name: 'Aplicado',
              color: 2,
              values: points.map((p) => p.invested),
              shown: invested,
              dashed: true,
              endLabel: 'Aplicado',
            },
          ],
        },
        style,
      ),
    summary: last
      ? `Patrimônio e valor aplicado de ${formatMonth(first.date)} a ${formatMonth(last.date)}: ` +
        `patrimônio ${equity[equity.length - 1]}, valor aplicado ${invested[invested.length - 1]}.`
      : 'Patrimônio e valor aplicado: sem pontos ainda.',
    legend: [
      { label: 'Patrimônio', swatch: 'h-0.5 bg-chart-1' },
      { label: 'Valor aplicado', swatch: 'border-t-2 border-dashed border-chart-2' },
    ],
    table: {
      caption: 'Patrimônio e valor aplicado no fechamento de cada mês',
      columns: ['Mês', 'Patrimônio', 'Valor aplicado'],
      rows: points.map((p, i) => [formatMonth(p.date), equity[i], invested[i]]),
    },
  };
}

export const INDEXES = [
  { key: 'cdi', name: 'CDI', color: 2, swatch: 'h-0.5 bg-chart-2' },
  { key: 'ibov', name: 'Ibovespa', color: 3, swatch: 'h-0.5 bg-chart-3' },
  { key: 'ipca', name: 'IPCA', color: 4, swatch: 'border-t-2 border-dashed border-chart-4' },
] as const;

/** A return as on screen, "—" without value. */
export const signed = (value: string | null) =>
  value === null ? '—' : formatSignedPercent(value).text;

/** "{índice} sem dado publicado para todo o período." for each index null in the comparison (microcopy, 13.5). */
export const missingIndexes = (comparison: ReturnComparison): string[] =>
  INDEXES.filter(({ key }) => !comparison[key]).map(
    ({ name }) => `${name} sem dado publicado para todo o período.`,
  );

/**
 * The return of `name` (the portfolio or the asset, chart/1) next to CDI, Ibovespa and IPCA, each labeled at its end
 * with its last value (B10, C3; handoff, table of series).
 */
export function returnLines(series: readonly ReturnPoint[], name: string): LineSeries[] {
  const endLabel = (label: string, key: keyof ReturnPoint) => {
    const value = [...series].reverse().find((p) => p[key] !== null)?.[key] ?? null;
    return value === null ? undefined : `${label} ${formatPercent(value)}`;
  };
  return [
    {
      name,
      color: 1,
      values: series.map((p) => p.value),
      shown: series.map((p) => signed(p.value)),
      endLabel: endLabel(name, 'value'),
    },
    ...INDEXES.map(({ key, name, color }) => ({
      name,
      color,
      values: series.map((p) => p[key]),
      shown: series.map((p) => signed(p[key])),
      dashed: key === 'ipca',
      endLabel: endLabel(name, key),
    })),
  ];
}

/** Carteira × CDI × Ibovespa × IPCA since the first operation (B10; handoff, table of series; microcopy, 13.6). */
export function performanceFigure({ total, series }: PortfolioPerformance): Figure {
  const resume = total
    ? `Rentabilidade acumulada de ${formatDate(total.from)} a ${formatDate(total.to)}: ` +
      [
        `carteira ${signed(total.value.value)}`,
        ...INDEXES.map(({ key, name }) => {
          const index = total[key];
          return index ? `${name} ${signed(index.value)}` : `${name} sem dado`;
        }),
      ].join(', ') +
      '.'
    : 'Rentabilidade acumulada: sem operações ainda.';
  return {
    build: (style) =>
      lineChart(
        {
          labels: series.map((p) => formatMonth(p.date, false)),
          titles: series.map((p) => formatDate(p.date)),
          unit: 'percent',
          series: returnLines(series, 'Carteira'),
        },
        style,
      ),
    summary: resume,
    legend: [
      { label: 'Carteira', swatch: 'h-0.5 bg-chart-1' },
      ...INDEXES.map(({ key, name, swatch }) => ({
        label: total && !total[key] ? `${name} —` : name,
        swatch,
      })),
    ],
    table: {
      caption: total
        ? `Rentabilidade acumulada da carteira e dos índices desde ${formatDate(total.from)}`
        : 'Rentabilidade acumulada da carteira e dos índices',
      columns: ['Mês', 'Carteira', 'CDI', 'Ibovespa', 'IPCA'],
      rows: series.map((p) => [
        formatMonth(p.date),
        signed(p.value),
        signed(p.cdi),
        signed(p.ibov),
        signed(p.ipca),
      ]),
    },
  };
}
