// ECharts with only what the charts use (D64d): line series, grid, tooltip and the layout of the end labels, drawn in
// SVG. Loaded on demand by ChartFigure, so it stays out of the initial bundle. No toolbox: no image or data export
// (D59b).
import { use } from 'echarts/core';
import { LineChart } from 'echarts/charts';
import { GridComponent, TooltipComponent } from 'echarts/components';
import { LabelLayout } from 'echarts/features';
import { SVGRenderer } from 'echarts/renderers';

use([LineChart, GridComponent, TooltipComponent, LabelLayout, SVGRenderer]);

export { init } from 'echarts/core';
