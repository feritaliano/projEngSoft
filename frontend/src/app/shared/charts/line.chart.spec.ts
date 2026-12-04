import { ChartStyle } from './chart-figure';
import { LineChartData, axisLabel, lineChart, tooltip } from './line.chart';

const NBSP = String.fromCharCode(0xa0);
const STYLE: ChartStyle = {
  series: ['#c1', '#c2', '#c3', '#c4', '#c5', '#c6'],
  grid: '#grid',
  text: '#text',
  primary: '#primary',
  surface: '#surface',
  compact: false,
};
const DATA: LineChartData = {
  labels: ['set', 'out'],
  titles: ['30/09/2026', '29/10/2026'],
  unit: 'percent',
  series: [
    {
      name: 'Carteira',
      color: 1,
      values: ['7.2', '9.841'],
      shown: ['+ 7,20%', '+ 9,84%'],
      endLabel: 'Carteira 9,84%',
    },
    { name: 'IPCA', color: 4, values: ['3.4', null], shown: ['+ 3,40%', '—'], dashed: true },
  ],
};

interface Series {
  data: (number | null)[];
  lineStyle: { color: string; type: unknown };
  areaStyle?: object;
  endLabel: { show: boolean; formatter?: string };
}

describe('lineChart (the only place the API strings become number, FE-1)', () => {
  it('plots the strings as numbers, a missing value as a gap, with the color of the series', () => {
    const option = lineChart(DATA, STYLE) as { series: Series[]; xAxis: { data: string[] } };

    expect(option.xAxis.data).toEqual(['set', 'out']);
    expect(option.series[0].data).toEqual([7.2, 9.841]);
    expect(option.series[1].data).toEqual([3.4, null]);
    expect(option.series[0].lineStyle).toEqual({ color: '#c1', width: 2, type: 'solid' });
    expect(option.series[1].lineStyle.type).toEqual([6, 4]); // IPCA dashed (handoff)
    expect(option.series[0].areaStyle).toBeUndefined();
  });

  it('labels the end of the lines on desktop only, and spaces the axis on mobile (handoff, mobile)', () => {
    const desktop = lineChart(DATA, STYLE) as { series: Series[] };
    expect(desktop.series[0].endLabel).toMatchObject({ show: true, formatter: 'Carteira 9,84%' });
    expect(desktop.series[1].endLabel.show).toBe(false);

    const mobile = lineChart(DATA, { ...STYLE, compact: true }) as {
      series: Series[];
      xAxis: { axisLabel: { interval: unknown } };
    };
    expect(mobile.series[0].endLabel.show).toBe(false);
    expect(mobile.xAxis.axisLabel.interval).toBe(1);
  });

  it('shows only the axis labels the caller picks, for daily points', () => {
    const showLabel = (index: number) => index === 0;
    const option = lineChart({ ...DATA, showLabel }, { ...STYLE, compact: true }) as {
      xAxis: { axisLabel: { interval: unknown } };
    };
    expect(option.xAxis.axisLabel.interval).toBe(showLabel);
  });

  it('marks the point of a series with a single value, which draws no line', () => {
    const symbols = (values: (string | null)[]) =>
      (
        lineChart({ ...DATA, series: [{ ...DATA.series[0], values }] }, STYLE) as {
          series: { showSymbol: boolean }[];
        }
      ).series[0].showSymbol;
    expect(symbols(['1'])).toBe(true);
    expect(symbols(['1', null])).toBe(true);
    expect(symbols(['1', '2'])).toBe(false);
  });

  it('has no toolbox: no image or data export (D59b)', () => {
    expect(lineChart(DATA, STYLE)).not.toHaveProperty('toolbox');
  });

  it('formats the y axis in pt-BR: compact money or percentage', () => {
    expect(axisLabel('money', 18000).replaceAll(NBSP, ' ')).toBe('R$ 18 mil');
    // Close ticks stay different: a cheap asset (MXRF11) and a portfolio of R$ 1.000.
    expect(axisLabel('money', 8.75).replaceAll(NBSP, ' ')).toBe('R$ 8,75');
    expect(axisLabel('money', 1200).replaceAll(NBSP, ' ')).toBe('R$ 1,2 mil');
    expect(axisLabel('percent', 12.5)).toBe('12,5%');
  });

  it('writes the tooltip of a point with its title and each series, "—" without value', () => {
    expect(tooltip(DATA, STYLE, 1)).toBe(
      '29/10/2026<br/><span style="color:#c1">●</span> Carteira + 9,84%' +
        '<br/><span style="color:#c4">●</span> IPCA —',
    );
    const option = lineChart(DATA, STYLE) as {
      tooltip: { formatter: (p: { dataIndex: number }[]) => string };
    };
    expect(option.tooltip.formatter([{ dataIndex: 0 }])).toContain('30/09/2026');
  });
});
