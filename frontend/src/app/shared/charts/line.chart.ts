import type { EChartsCoreOption } from 'echarts/core';
import { ChartStyle } from './chart-figure';

// The only place with numbers (FE-1, D64d): ECharts plots numbers, so the API strings become number here and only
// to draw. Every text the user reads (axis aside) comes formatted from the strings by the caller.

export interface LineSeries {
  name: string;
  /** N of color/chart/N: the color follows the series (handoff, table of series). */
  color: 1 | 2 | 3 | 4 | 5 | 6;
  /** Decimal strings from the API; null where the series has no value (a gap in the line). */
  values: readonly (string | null)[];
  /** The same points formatted in pt-BR, "—" where the value is null, for the tooltip. */
  shown: readonly string[];
  dashed?: boolean;
  /** Area with 12% opacity (Patrimônio and Cotação). */
  area?: boolean;
  /** Label at the end of the line, desktop only. */
  endLabel?: string;
}

export interface LineChartData {
  /** Axis label of each point. */
  labels: readonly string[];
  /** Title of the tooltip of each point. */
  titles: readonly string[];
  unit: 'money' | 'percent';
  series: readonly LineSeries[];
  /** Which axis labels show, for daily points (asset page). */
  showLabel?: (index: number) => boolean;
}

const MONEY_AXIS = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  notation: 'compact',
  // Whole reais repeated the label of close ticks ("R$ 9" six times on MXRF11).
  maximumSignificantDigits: 4,
});
const PERCENT_AXIS = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });

/** "R$ 18 mil" or "14%" on the y axis. */
export const axisLabel = (unit: LineChartData['unit'], value: number): string =>
  unit === 'money' ? MONEY_AXIS.format(value) : `${PERCENT_AXIS.format(value)}%`;

/** The tooltip of a point: its title and one line per series, with the color mark and "—" without value. */
export function tooltip(data: LineChartData, style: ChartStyle, index: number): string {
  return [
    data.titles[index],
    ...data.series.map(
      (s) =>
        `<span style="color:${style.series[s.color - 1]}">●</span> ${s.name} ${s.shown[index] ?? '—'}`,
    ),
  ].join('<br/>');
}

/** A line chart of the S1+ with the tokens of the theme: single y axis, grid in border/default, no toolbox (D59b). */
export function lineChart(data: LineChartData, style: ChartStyle): EChartsCoreOption {
  const text = { color: style.text, fontFamily: 'inherit', fontSize: 12 };
  return {
    animation: false,
    // ECharts 6 keeps the axis labels inside the chart by itself (outerBounds); the right side leaves room for the
    // labels at the line ends.
    grid: { left: 64, right: style.compact ? 8 : 112, top: 12, bottom: 24 },
    xAxis: {
      type: 'category',
      boundaryGap: false,
      data: [...data.labels],
      axisLine: { lineStyle: { color: style.grid } },
      axisTick: { show: false },
      // The labels the caller picks; else ECharts spaces them, and on mobile a label every 2 points (months).
      axisLabel: {
        ...text,
        interval: data.showLabel ?? (style.compact ? 1 : 'auto'),
        // Years of history have more labels than a phone fits.
        hideOverlap: true,
      },
    },
    yAxis: {
      type: 'value',
      scale: data.unit === 'money',
      splitLine: { lineStyle: { color: style.grid } },
      axisLabel: { ...text, formatter: (value: number) => axisLabel(data.unit, value) },
    },
    tooltip: {
      trigger: 'axis',
      confine: true,
      axisPointer: { type: 'line', lineStyle: { color: style.text } },
      backgroundColor: style.surface,
      borderColor: style.grid,
      textStyle: { color: style.primary, fontFamily: 'inherit', fontSize: 12 },
      formatter: (params: { dataIndex: number } | { dataIndex: number }[]) =>
        tooltip(data, style, (Array.isArray(params) ? params[0] : params).dataIndex),
    },
    series: data.series.map((s) => {
      const color = style.series[s.color - 1];
      return {
        type: 'line',
        name: s.name,
        data: s.values.map((value) => (value === null ? null : Number(value))),
        // A single value draws no line: the first month of a portfolio would be blank.
        showSymbol: s.values.filter((value) => value !== null).length === 1,
        itemStyle: { color },
        lineStyle: { color, width: 2, type: s.dashed ? [6, 4] : 'solid' },
        areaStyle: s.area ? { color, opacity: 0.12 } : undefined,
        endLabel:
          s.endLabel && !style.compact
            ? { show: true, formatter: s.endLabel, ...text }
            : { show: false },
        // End labels of lines that finish close together move apart instead of overlapping.
        labelLayout: { moveOverlap: 'shiftY' },
      };
    }),
  };
}
