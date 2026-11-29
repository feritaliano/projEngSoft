import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  InjectionToken,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import type { EChartsCoreOption } from 'echarts/core';
import { NGX_ECHARTS_CONFIG, NgxEchartsDirective } from 'ngx-echarts';

/** Loads ECharts when a chart first renders (D64d); a spec swaps it for a promise that never resolves. */
export const ECHARTS_LOADER = new InjectionToken<() => Promise<unknown>>('ECHARTS_LOADER', {
  providedIn: 'root',
  factory: () => () => import('./echarts'),
});

/** Colors of the tokens for the current theme (ECharts does not read CSS variables) and the mobile layout. */
export interface ChartStyle {
  /** color/chart/1 to 6. */
  series: string[];
  grid: string;
  text: string;
  primary: string;
  surface: string;
  /** Below 768 px (handoff, "Gráficos no mobile"): 200 px, sparser axis labels, no label at the line ends. */
  compact: boolean;
}

export interface LegendItem {
  label: string;
  /**
   * The line of the series, written whole so Tailwind finds the class: "h-0.5 bg-chart-1" (solid) or
   * "border-t-2 border-dashed border-chart-2" (dashed, handoff table of series).
   */
  swatch: string;
}

export interface DataTable {
  caption: string;
  columns: string[];
  rows: string[][];
}

const media = (query: string) => (typeof matchMedia === 'function' ? matchMedia(query) : null);

function readStyle(compact: boolean): ChartStyle {
  const css = getComputedStyle(document.documentElement);
  const token = (name: string) => css.getPropertyValue(`--color-${name}`).trim();
  return {
    series: [1, 2, 3, 4, 5, 6].map((n) => token(`chart-${n}`)),
    grid: token('border-default'),
    text: token('text-secondary'),
    primary: token('text-primary'),
    surface: token('bg-surface'),
    compact,
  };
}

let nextId = 0;

/**
 * A chart of the S1+ with its accessible alternative (handoff, "Gráficos e alternativa acessível"): legend in text,
 * the drawing hidden from screen readers inside a role="img" with the summary, the source note (projected) and the
 * button "Ver tabela de dados" with the same points in a table. The option is rebuilt when the theme or the width
 * changes, so the colors follow the tokens of the theme.
 */
@Component({
  selector: 'app-chart-figure',
  imports: [NgxEchartsDirective],
  providers: [
    { provide: NGX_ECHARTS_CONFIG, useFactory: () => ({ echarts: inject(ECHARTS_LOADER) }) },
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-3' },
  template: `
    <ul class="flex flex-wrap gap-x-4 gap-y-1 text-caption text-secondary" aria-hidden="true">
      @for (item of legend(); track item.label) {
        <li class="flex items-center gap-1.5">
          <span class="w-4" [class]="item.swatch"></span>
          {{ item.label }}
        </li>
      }
    </ul>
    <div role="img" [attr.aria-label]="summary()">
      <div echarts aria-hidden="true" class="h-50 md:h-64" [options]="option()"></div>
    </div>
    <ng-content />
    <button
      type="button"
      class="min-h-11 self-start rounded-sm text-label-md text-link hover:underline md:min-h-6"
      [attr.aria-expanded]="open()"
      [attr.aria-controls]="tableId"
      (click)="open.set(!open())"
    >
      {{ open() ? 'Ocultar tabela de dados' : 'Ver tabela de dados' }}
    </button>
    <div [id]="tableId" [hidden]="!open()" class="overflow-x-auto">
      @if (open()) {
        <table class="w-full tabular-nums">
          <caption class="pb-2 text-left text-label-sm text-secondary">
            {{
              table().caption
            }}
          </caption>
          <thead class="bg-subtle text-label-sm text-secondary">
            <tr>
              @for (column of table().columns; track $index) {
                <th scope="col" class="px-3 py-2" [class]="$first ? 'text-left' : 'text-right'">
                  {{ column }}
                </th>
              }
            </tr>
          </thead>
          <tbody>
            @for (row of table().rows; track $index) {
              <tr class="border-t border-default text-numeric-md text-primary">
                @for (cell of row; track $index) {
                  @if ($first) {
                    <th scope="row" class="px-3 py-2 text-left font-normal">{{ cell }}</th>
                  } @else {
                    <td class="whitespace-nowrap px-3 py-2 text-right">{{ cell }}</td>
                  }
                }
              </tr>
            }
          </tbody>
        </table>
      }
    </div>
  `,
})
export class ChartFigure {
  /** Builds the ECharts option from the API strings: lives in a *.chart.ts, the only place with numbers (FE-1). */
  readonly build = input.required<(style: ChartStyle) => EChartsCoreOption>();
  /** aria-label of the role="img" (microcopy, 13.6). */
  readonly summary = input.required<string>();
  readonly legend = input.required<LegendItem[]>();
  readonly table = input.required<DataTable>();

  protected readonly open = signal(false);
  protected readonly tableId = `chart-table-${nextId++}`;
  /** Bumped when the theme or the width class changes. */
  private readonly changes = signal(0);
  private readonly narrow = media('(max-width: 767px)');
  protected readonly option = computed(() => {
    this.changes();
    return this.build()(readStyle(this.narrow?.matches ?? false));
  });

  constructor() {
    const bump = () => this.changes.update((n) => n + 1);
    const queries = [this.narrow, media('(prefers-color-scheme: dark)')];
    for (const query of queries) query?.addEventListener('change', bump);
    inject(DestroyRef).onDestroy(() => {
      for (const query of queries) query?.removeEventListener('change', bump);
    });
  }
}
