import { Component, ErrorHandler } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { chartTesting } from '../../../testing/charts';
import { text } from '../../../testing/text';
import { ThemeService } from '../../core/layout/theme.service';
import { ChartFigure, ChartStyle, DataTable, ECHARTS_LOADER, LegendItem } from './chart-figure';

@Component({
  imports: [ChartFigure],
  template: `
    <app-chart-figure
      [build]="build"
      summary="Resumo do gráfico"
      [legend]="legend"
      [table]="table"
      alternative="Os mesmos números estão na tabela “Rentabilidade por período”, abaixo."
    >
      <p>Fonte: B3</p>
    </app-chart-figure>
  `,
})
class Host {
  readonly styles: ChartStyle[] = [];
  readonly build = (style: ChartStyle) => {
    this.styles.push(style);
    return { series: [] };
  };
  readonly legend: LegendItem[] = [
    { label: 'Patrimônio', swatch: 'h-0.5 bg-chart-1' },
    { label: 'Valor aplicado', swatch: 'border-t-2 border-dashed border-chart-2' },
  ];
  table: DataTable | null = {
    caption: 'Patrimônio no fechamento de cada mês',
    columns: ['Mês', 'Patrimônio'],
    rows: [['out/2026', 'R$ 16.743,50']],
  };
}

describe('ChartFigure (handoff, "Gráficos e alternativa acessível")', () => {
  const render = async () => {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    return fixture;
  };

  beforeEach(() => TestBed.configureTestingModule({ providers: [chartTesting()] }));

  it('hides the drawing from screen readers inside a role="img" with the summary, the legend in text', async () => {
    const element: HTMLElement = (await render()).nativeElement;

    const image = element.querySelector('[role="img"]')!;
    expect(image.getAttribute('aria-label')).toBe('Resumo do gráfico');
    expect(image.querySelector('[echarts]')?.getAttribute('aria-hidden')).toBe('true');
    expect(text(element.querySelector('ul'))).toBe('Patrimônio Valor aplicado');
    expect(element.querySelector('ul li:nth-child(2) span')?.className).toContain('border-dashed');
    expect(text(element)).toContain('Fonte: B3');
  });

  it('"Ver tabela de dados" opens the same points in a table with caption, and closes it (13.6)', async () => {
    const fixture = await render();
    const element: HTMLElement = fixture.nativeElement;
    const toggle = element.querySelector<HTMLButtonElement>('button')!;

    expect(text(toggle)).toBe('Ver tabela de dados');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(element.querySelector('table')).toBeNull();
    expect(element.querySelector(`#${toggle.getAttribute('aria-controls')}`)).not.toBeNull();

    toggle.click();
    await fixture.whenStable();
    expect(text(toggle)).toBe('Ocultar tabela de dados');
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(text(element.querySelector('caption'))).toBe('Patrimônio no fechamento de cada mês');
    expect(element.querySelector('tbody th[scope="row"]')?.textContent?.trim()).toBe('out/2026');
    expect(text(element.querySelector('tbody td'))).toBe('R$ 16.743,50');
    // It scrolls sideways on a phone: a named region the keyboard can focus (axe scrollable-region-focusable).
    const region = element.querySelector(`#${toggle.getAttribute('aria-controls')}`)!;
    expect(region.getAttribute('role')).toBe('region');
    expect(region.getAttribute('aria-label')).toBe('Patrimônio no fechamento de cada mês');
    expect(region.getAttribute('tabindex')).toBe('0');

    toggle.click();
    await fixture.whenStable();
    expect(element.querySelector('table')).toBeNull();
  });

  it('has no "Ver tabela de dados" when the page has the table of its own (C3; microcopy, 13.6)', async () => {
    const fixture = TestBed.createComponent(Host);
    fixture.componentInstance.table = null;
    await fixture.whenStable();
    const element: HTMLElement = fixture.nativeElement;

    expect(element.querySelector('[role="img"]')).not.toBeNull();
    expect(element.querySelector('button')).toBeNull();
    expect(element.querySelector('[role="region"]')).toBeNull();
  });

  it('without points, says when the chart starts instead of an empty drawing and an empty table', async () => {
    const fixture = TestBed.createComponent(Host);
    fixture.componentInstance.table!.rows = [];
    await fixture.whenStable();
    const element: HTMLElement = fixture.nativeElement;

    expect(text(element)).toContain('O gráfico aparece a partir do próximo fechamento da B3.');
    expect(text(element)).toContain('Fonte: B3');
    expect(element.querySelector('[role="img"]')).toBeNull();
    expect(element.querySelector('button')).toBeNull();
  });

  it('a chunk of ECharts that fails to load becomes a message; a network failure is not reported (U7a)', async () => {
    const handleError = vi.fn();
    TestBed.overrideProvider(ECHARTS_LOADER, {
      useValue: () => Promise.reject(new TypeError('Failed to fetch dynamically imported module')),
    }).overrideProvider(ErrorHandler, { useValue: { handleError } });
    const fixture = await render();
    // ngx-echarts starts the chart in a timeout after the view.
    await new Promise((resolve) => setTimeout(resolve, 10));
    await fixture.whenStable();
    const element: HTMLElement = fixture.nativeElement;

    expect(text(element.querySelector('[role="alert"]'))).toBe(
      'Não conseguimos desenhar o gráfico. Os mesmos dados estão em “Ver tabela de dados”.',
    );
    expect(element.querySelector('[role="img"]')).toBeNull();
    expect(text(element.querySelector('button'))).toBe('Ver tabela de dados');
    expect(handleError).not.toHaveBeenCalled();
  });

  it('without a data table, the failure points to where the page has the same numbers (C3; microcopy, 12)', async () => {
    TestBed.overrideProvider(ECHARTS_LOADER, {
      useValue: () => Promise.reject(new TypeError('Failed to fetch dynamically imported module')),
    });
    const fixture = TestBed.createComponent(Host);
    fixture.componentInstance.table = null;
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 10));
    await fixture.whenStable();
    const element: HTMLElement = fixture.nativeElement;

    expect(text(element.querySelector('[role="alert"]'))).toBe(
      'Não conseguimos desenhar o gráfico. Os mesmos números estão na tabela “Rentabilidade por período”, abaixo.',
    );
    expect(element.querySelector('button')).toBeNull();
  });

  it('reports a failure of the chunk that is not the network (a bug of the front)', async () => {
    const handleError = vi.fn();
    TestBed.overrideProvider(ECHARTS_LOADER, {
      useValue: () => Promise.reject(new Error('broken chunk')),
    }).overrideProvider(ErrorHandler, { useValue: { handleError } });
    const fixture = await render();
    await new Promise((resolve) => setTimeout(resolve, 10));
    await fixture.whenStable();

    expect(handleError).toHaveBeenCalledTimes(1);
  });

  it('builds the option with the tokens of the theme, again when the theme or the width changes', async () => {
    let narrow = true;
    const listeners: (() => void)[] = [];
    vi.stubGlobal('matchMedia', (query: string) => ({
      get matches() {
        return query === '(max-width: 767px)' && narrow;
      },
      addEventListener: (_: string, listener: () => void) =>
        query === '(max-width: 767px)' && listeners.push(listener),
      removeEventListener: vi.fn(),
    }));
    document.documentElement.style.setProperty('--color-chart-1', '#2a78d6');
    try {
      const fixture = await render();
      const host = fixture.componentInstance;

      expect(host.styles.at(-1)).toMatchObject({ compact: true });
      expect(host.styles.at(-1)?.series[0]).toBe('#2a78d6');

      document.documentElement.style.setProperty('--color-chart-1', '#3987e5');
      TestBed.inject(ThemeService).toggle();
      await fixture.whenStable();
      expect(host.styles.at(-1)?.series[0]).toBe('#3987e5');

      narrow = false;
      listeners[0]();
      await fixture.whenStable();
      expect(host.styles.at(-1)).toMatchObject({ compact: false });
    } finally {
      vi.unstubAllGlobals();
      document.documentElement.style.removeProperty('--color-chart-1');
      delete document.documentElement.dataset['theme'];
      localStorage.clear();
    }
  });
});
