import { AssetQuotes, ReturnComparison } from '../../api/models';
import { ChartStyle } from '../../shared/charts/chart-figure';
import { CDI, IBOV } from '../../../testing/derived-values';
import { BENCHMARKS, dailyAxis, quotesFigure, returnFigure } from './asset-charts';

const STYLE: ChartStyle = {
  series: ['#c1', '#c2', '#c3', '#c4', '#c5', '#c6'],
  grid: '#grid',
  text: '#text',
  primary: '#primary',
  surface: '#surface',
  compact: false,
};
const plain = (value: string) => value.replace(/\s/g, ' ');
const QUOTES: AssetQuotes = {
  period: 'P1Y',
  lastClose: { value: '35.2', date: '2026-10-29', source: 'B3_COTAHIST' },
  dayChangePercent: null,
  marketData: { closeDate: '2026-10-29', source: 'B3_COTAHIST' },
  series: [
    { date: '2025-10-30', close: '30.1' },
    { date: '2026-10-29', close: '35.2' },
  ],
};
const ASSET_RETURN = { ...CDI, formulaCode: 'ASSET_RETURN' as const, value: '15.04' };
const COMPARISON: ReturnComparison = {
  from: '2025-10-30',
  to: '2026-10-29',
  value: ASSET_RETURN,
  cdi: CDI,
  ibov: IBOV,
  ipca: null,
};

describe('dailyAxis (frame 8: daily closes on a time axis)', () => {
  const dates = [
    '2026-01-28',
    '2026-01-29',
    '2026-02-02',
    '2026-02-03',
    '2026-03-02',
    '2026-04-01',
  ];

  it('labels each day of a month window as dd/mm and lets ECharts space them', () => {
    expect(dailyAxis(dates.slice(0, 3), 'P1M', false)).toEqual({
      labels: ['28/01', '29/01', '02/02'],
    });
  });

  it('labels only the first trading day of each month, not the first point, with the year beyond 12 months', () => {
    const axis = dailyAxis(dates, 'P1Y', false);
    expect(axis.labels).toEqual(['jan', 'jan', 'fev', 'fev', 'mar', 'abr']);
    expect([0, 1, 2, 3, 4, 5].filter(axis.showLabel!)).toEqual([2, 4, 5]);
    expect(dailyAxis(dates, 'P2Y', false).labels[2]).toBe('fev/2026');
    expect(dailyAxis(dates, 'MAX', false).labels[2]).toBe('fev/2026');
    expect(dailyAxis(dates, 'P6M', false).labels[2]).toBe('fev');
  });

  it('falls back to dd/mm when a longer window has its closes inside one month (short history)', () => {
    expect(dailyAxis(dates.slice(0, 2), 'P1Y', false)).toEqual({ labels: ['28/01', '29/01'] });
  });

  it('keeps at most 12 months on desktop and every other one on mobile (handoff, mobile)', () => {
    // 25 months: 24 month starts after the first point.
    const days = Array.from({ length: 25 }, (_, n) =>
      new Date(Date.UTC(2024, 10 + n, 3)).toISOString().slice(0, 10),
    );
    const desktop = dailyAxis(days, 'P2Y', false);
    const mobile = dailyAxis(days, 'P2Y', true);
    expect(days.map((_, i) => i).filter(desktop.showLabel!)).toHaveLength(12);
    expect(days.map((_, i) => i).filter(mobile.showLabel!)).toHaveLength(6);
  });
});

describe('quotesFigure (C2; microcopy, 13.6)', () => {
  it('summarizes the window and puts every close in the data table', () => {
    const figure = quotesFigure('PETR4', QUOTES);

    expect(plain(figure.summary)).toBe(
      'Fechamento de PETR4 de 30/10/2025 a 29/10/2026: de R$ 30,10 a R$ 35,20.',
    );
    expect(figure.table).toEqual({
      caption: 'Fechamento diário de PETR4 no período de 12 meses',
      columns: ['Data', 'Fechamento'],
      rows: [
        ['30/10/2025', expect.stringMatching(/^R\$\s30,10$/)],
        ['29/10/2026', expect.stringMatching(/^R\$\s35,20$/)],
      ],
    });
    expect(figure.legend).toEqual([]);
    const option = figure.build(STYLE) as {
      series: { data: number[]; areaStyle?: object; endLabel: { formatter: string } }[];
    };
    expect(option.series[0].data).toEqual([30.1, 35.2]);
    expect(option.series[0].areaStyle).toBeDefined();
    expect(plain(option.series[0].endLabel.formatter)).toBe('R$ 35,20');
  });
});

describe('returnFigure (C3; microcopy, 13.6)', () => {
  const series = [
    { date: '2025-10-30', value: '0', cdi: '0', ibov: '0', ipca: '0' },
    { date: '2026-10-29', value: '15.04', cdi: '11.52', ibov: '12.1', ipca: null },
  ];

  it('summarizes the asset against Ibovespa, CDI and IPCA, an index without data said in text', () => {
    const figure = returnFigure('PETR4', 'P1Y', series, COMPARISON);

    expect(figure.summary).toBe(
      'Rentabilidade acumulada em 12 meses, de 30/10/2025 a 29/10/2026: PETR4 + 15,04%, Ibovespa + 12,10%, ' +
        'CDI + 11,52%, IPCA sem dado.',
    );
    expect(figure.legend.map((item) => item.label)).toEqual(['PETR4', 'CDI', 'Ibovespa', 'IPCA —']);
    // "Rentabilidade por período" is the table of this chart: no "Ver tabela de dados".
    expect(figure.table).toBeNull();
    const option = figure.build(STYLE) as { series: { name: string }[] };
    expect(option.series.map((s) => s.name)).toEqual(['PETR4', 'CDI', 'Ibovespa', 'IPCA']);
  });

  it('orders the benchmarks as the cards and the table of frame 8', () => {
    expect(BENCHMARKS.map((b) => b.name)).toEqual(['Ibovespa', 'CDI', 'IPCA']);
  });
});
