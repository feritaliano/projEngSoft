import { PortfolioPerformance, ReturnComparison } from '../../api/models';
import { CDI, IBOV, IPCA, TWR } from '../../../testing/derived-values';
import { ChartStyle } from '../../shared/charts/chart-figure';
import { evolutionFigure, missingIndexes, performanceFigure } from './portfolio-charts';

const MARKET = { closeDate: '2026-10-29', source: 'B3_COTAHIST' as const };
const STYLE: ChartStyle = {
  series: ['1', '2', '3', '4', '5', '6'],
  grid: 'g',
  text: 't',
  primary: 'p',
  surface: 's',
  compact: false,
};
const TOTAL: ReturnComparison = {
  value: TWR,
  from: '2026-01-05',
  to: '2026-10-29',
  cdi: CDI,
  ibov: IBOV,
  ipca: IPCA,
};
const plain = (value: string) => value.replace(/\s/g, ' ');

describe('figures of the Detail (microcopy, 13.5 and 13.6)', () => {
  it('evolution: monthly points with "mmm/aaaa" in the table and the last values in the summary', () => {
    const figure = evolutionFigure({
      marketData: MARKET,
      points: [
        { date: '2026-09-30', equity: '15800', invested: '15100' },
        { date: '2026-10-29', equity: '16743.5', invested: '16151.27' },
      ],
    });

    expect(plain(figure.summary)).toBe(
      'Patrimônio e valor aplicado de set/2026 a out/2026: patrimônio R$ 16.743,50, valor aplicado R$ 16.151,27.',
    );
    expect(figure.table!.rows.map((row) => row.map(plain))).toEqual([
      ['set/2026', 'R$ 15.800,00', 'R$ 15.100,00'],
      ['out/2026', 'R$ 16.743,50', 'R$ 16.151,27'],
    ]);
    const option = figure.build(STYLE) as { series: { areaStyle?: object }[] };
    expect(option.series[0].areaStyle).toBeDefined(); // only the equity has an area
    expect(option.series[1].areaStyle).toBeUndefined();
  });

  it('evolution without points says so instead of a summary of nothing', () => {
    expect(evolutionFigure({ marketData: MARKET, points: [] }).summary).toBe(
      'Patrimônio e valor aplicado: sem pontos ainda.',
    );
  });

  it('performance: every index in the summary, end labels from the last value each series has', () => {
    const performance: PortfolioPerformance = {
      marketData: MARKET,
      total: TOTAL,
      last12Months: null,
      series: [
        { date: '2026-09-30', value: '7.2', cdi: '10.4', ibov: '9.8', ipca: '3.4' },
        { date: '2026-10-29', value: '9.841', cdi: '11.52', ibov: '12.1', ipca: null },
      ],
    };
    const figure = performanceFigure(performance);

    expect(figure.summary).toBe(
      'Rentabilidade acumulada de 05/01/2026 a 29/10/2026: carteira + 9,84%, CDI + 11,52%, ' +
        'Ibovespa + 12,10%, IPCA + 3,60%.',
    );
    expect(figure.legend.map((item) => item.label)).toEqual([
      'Carteira',
      'CDI',
      'Ibovespa',
      'IPCA',
    ]);
    expect(figure.table!.rows[1]).toEqual(['out/2026', '+ 9,84%', '+ 11,52%', '+ 12,10%', '—']);
    const option = figure.build(STYLE) as { series: { endLabel: { formatter?: string } }[] };
    // The IPCA of October is not published yet: its line ends at its last value (September).
    expect(option.series.map((s) => s.endLabel.formatter)).toEqual([
      'Carteira 9,84%',
      'CDI 11,52%',
      'Ibovespa 12,10%',
      'IPCA 3,40%',
    ]);
  });

  it('performance: an index without data is "sem dado" in the summary and "—" in the legend', () => {
    const figure = performanceFigure({
      marketData: MARKET,
      total: { ...TOTAL, ipca: null },
      last12Months: null,
      series: [{ date: '2026-10-29', value: '9.841', cdi: null, ibov: null, ipca: null }],
    });

    expect(figure.summary).toMatch(/, IPCA sem dado\.$/);
    expect(figure.legend[3].label).toBe('IPCA —');
    const option = figure.build(STYLE) as { series: { endLabel: { show: boolean } }[] };
    expect(option.series[1].endLabel.show).toBe(false); // no CDI value at all: no end label
  });

  it('performance without operations has no window to summarize', () => {
    const figure = performanceFigure({
      marketData: MARKET,
      total: null,
      last12Months: null,
      series: [],
    });
    expect(figure.summary).toBe('Rentabilidade acumulada: sem operações ainda.');
    expect(figure.table!.caption).toBe('Rentabilidade acumulada da carteira e dos índices');
  });

  it('missingIndexes says each index without data for the whole window (13.5)', () => {
    expect(missingIndexes(TOTAL)).toEqual([]);
    expect(missingIndexes({ ...TOTAL, cdi: null, ipca: null })).toEqual([
      'CDI sem dado publicado para todo o período.',
      'IPCA sem dado publicado para todo o período.',
    ]);
  });
});
