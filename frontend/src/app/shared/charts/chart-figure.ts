import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ErrorHandler,
  InjectionToken,
  Injectable,
  computed,
  inject,
  input,
  model,
  signal,
} from '@angular/core';
import type { EChartsCoreOption } from 'echarts/core';
import { NGX_ECHARTS_CONFIG, NgxEchartsDirective } from 'ngx-echarts';
import { ThemeService } from '../../core/layout/theme.service';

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
 * Loads ECharts for one chart. A chunk that fails to come (network, a deploy that changed its name) turns into a
 * message instead of a blank box, and the promise stays pending so nothing goes unhandled; a network failure is
 * expected (U7a), anything else also goes to the ErrorHandler.
 */
@Injectable()
class ChartLoad {
  private readonly loader = inject(ECHARTS_LOADER);
  private readonly errors = inject(ErrorHandler);
  readonly failed = signal(false);
  readonly load = () =>
    this.loader().catch((error: unknown) => {
      this.failed.set(true);
      // A dynamic import that cannot fetch its chunk rejects with a TypeError.
      if (!(error instanceof TypeError)) this.errors.handleError(error);
      return new Promise<never>(() => undefined);
    });
}

/**
 * A chart of the S1+ with its accessible alternative (handoff, "Gráficos (ngx-echarts) e alternativa acessível"):
 * legend in text (aria-hidden: the summary and the table say it), the drawing hidden from screen readers inside a
 * role="img" with the summary, the source note (projected) and, unless the page has a table of its own (C3), the
 * button "Ver tabela de dados" with the same points in a table. The option is rebuilt when the theme changes or the width crosses 768 px, so the colors follow the
 * tokens of the theme.
 */
@Component({
  selector: 'app-chart-figure',
  imports: [NgxEchartsDirective],
  providers: [
    ChartLoad,
    { provide: NGX_ECHARTS_CONFIG, useFactory: () => ({ echarts: inject(ChartLoad).load }) },
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex min-w-0 flex-col gap-3' },
  template: `
    <ul class="flex flex-wrap gap-x-4 gap-y-1 text-caption text-secondary" aria-hidden="true">
      @for (item of legend(); track item.label) {
        <li class="flex items-center gap-1.5">
          <span class="w-4" [class]="item.swatch"></span>
          {{ item.label }}
        </li>
      }
    </ul>
    @if (empty()) {
      <!-- Microcopy, section 12: every operation is after the last close. -->
      <p class="text-body-sm text-secondary">
        O gráfico aparece a partir do próximo fechamento da B3.
      </p>
    } @else if (chart.failed()) {
      <!-- Microcopy, section 12: the text says where the same numbers are. -->
      <p role="alert" class="text-body-sm text-secondary">
        Não conseguimos desenhar o gráfico.
        @if (table()) {
          Os mesmos dados estão em “Ver tabela de dados”.
        } @else {
          {{ alternative() }}
        }
      </p>
    } @else {
      <div role="img" [attr.aria-label]="summary()">
        <!-- An option ECharts refuses is a bug of the front: it goes to the ErrorHandler, not only to the console. -->
        <div
          echarts
          aria-hidden="true"
          class="h-50 md:h-64"
          [options]="option()"
          (optionsError)="errors.handleError($event)"
        ></div>
      </div>
    }
    <ng-content />
    @if (!empty() && table(); as data) {
      <button
        type="button"
        class="min-h-11 self-start rounded-sm text-label-md text-link hover:underline md:min-h-6"
        [attr.aria-expanded]="open()"
        [attr.aria-controls]="tableId"
        (click)="open.set(!open())"
      >
        {{ open() ? 'Ocultar tabela de dados' : 'Ver tabela de dados' }}
      </button>
      <!-- The table scrolls sideways inside the card on a phone: the region takes the focus so the keyboard can scroll
           it (WCAG 2.1.1, axe scrollable-region-focusable), named by the caption of the table. -->
      <div
        [id]="tableId"
        [hidden]="!open()"
        role="region"
        [attr.aria-label]="open() ? data.caption : null"
        [attr.tabindex]="open() ? 0 : null"
        class="overflow-x-auto rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        @if (open()) {
          <table class="w-full tabular-nums">
            <caption class="pb-2 text-left text-label-sm text-secondary">
              {{
                data.caption
              }}
            </caption>
            <thead class="bg-subtle text-label-sm text-secondary">
              <tr>
                @for (column of data.columns; track $index) {
                  <th scope="col" class="px-3 py-2" [class]="$first ? 'text-left' : 'text-right'">
                    {{ column }}
                  </th>
                }
              </tr>
            </thead>
            <tbody>
              @for (row of data.rows; track $index) {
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
    }
  `,
})
export class ChartFigure {
  /** Turns the API strings into the ECharts option; only a *.chart.ts converts them to number (FE-1, D64d). */
  readonly build = input.required<(style: ChartStyle) => EChartsCoreOption>();

  protected readonly chart = inject(ChartLoad);
  protected readonly errors = inject(ErrorHandler);
  /** aria-label of the role="img" (microcopy, 13.6). */
  readonly summary = input.required<string>();
  readonly legend = input.required<LegendItem[]>();
  /** The points in a table behind "Ver tabela de dados"; null when the page has its own table (13.6, C3). */
  readonly table = input.required<DataTable | null>();
  protected readonly empty = computed(() => this.table()?.rows.length === 0);
  /** Without a data table, where the page has the same numbers, said when the chart does not draw (section 12). */
  readonly alternative = input('');

  /** "Ver tabela de dados" open; a page that lays cards side by side listens to openChange (D66d). */
  readonly open = model(false);
  protected readonly tableId = `chart-table-${nextId++}`;
  /** Bumped when the width class changes. */
  private readonly changes = signal(0);
  private readonly narrow = media('(max-width: 767px)');
  private readonly theme = inject(ThemeService).theme;
  protected readonly option = computed(() => {
    this.changes();
    this.theme(); // the header button or the system switched the tokens (D65)
    return this.build()(readStyle(this.narrow?.matches ?? false));
  });

  constructor() {
    const bump = () => this.changes.update((n) => n + 1);
    this.narrow?.addEventListener('change', bump);
    inject(DestroyRef).onDestroy(() => this.narrow?.removeEventListener('change', bump));
  }
}
