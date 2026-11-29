import { Provider } from '@angular/core';
import { ECHARTS_LOADER } from '../app/shared/charts/chart-figure';

/**
 * jsdom draws nothing: ECharts never loads in a spec (the E2E sees the charts), and ngx-echarts gets the
 * ResizeObserver jsdom lacks. Add the provider to the TestBed of a spec that renders a chart.
 */
export function chartTesting(): Provider {
  const nothing = () => undefined;
  globalThis.ResizeObserver ??= class {
    observe = nothing;
    unobserve = nothing;
    disconnect = nothing;
  };
  return { provide: ECHARTS_LOADER, useValue: () => new Promise(() => undefined) };
}
