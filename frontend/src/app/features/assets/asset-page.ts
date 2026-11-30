import { HttpErrorResponse } from '@angular/common/http';
import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  ErrorHandler,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
} from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { AssetDto, AssetPerformance, DerivedValue, MarketPeriod } from '../../api/models';
import { NotFoundPage } from '../../core/layout/not-found-page';
import { ASSET_TYPE, assetName, hasAssetPage } from '../../shared/assets/asset-type';
import { ChartFigure } from '../../shared/charts/chart-figure';
import { DerivedValueExplainer } from '../../shared/derived-value/derived-value-explainer';
import {
  TONE_CLASS,
  closeLine,
  formatDate,
  formatMoney,
  formatSignedPercent,
} from '../../shared/format/pt-br';
import { AssetAvatar } from '../../shared/ui/asset-avatar';
import { Badge } from '../../shared/ui/badge';
import { Button } from '../../shared/ui/button';
import { Icon } from '../../shared/ui/icon';
import { LoadError, SKELETON_DELAY_MS, expectedFailure } from '../../shared/ui/load-error';
import { MarketBlock, remote } from '../../shared/ui/market-block';
import { missingIndexes } from '../portfolios/portfolio-charts';
import { BENCHMARKS, PERIOD_NAME, quotesFigure, returnFigure } from './asset-charts';
import { AssetsService } from './assets.service';
import { LAUNCH_FAILED, operationLauncher } from './operation-launcher';
import { PortfolioPicker } from './portfolio-picker';

/** Periods of the Cotação (C2), default 1A (handoff, frame 8). */
const QUOTE_PERIODS: { period: MarketPeriod; label: string }[] = [
  { period: 'P1M', label: '1M' },
  { period: 'P6M', label: '6M' },
  { period: 'P1Y', label: '1A' },
  { period: 'P2Y', label: '2A' },
  { period: 'P5Y', label: '5A' },
  { period: 'MAX', label: 'Máx' },
];
/** Chips of the Rentabilidade (C3), default 12 meses: every window but MAX, as in `periods` (handoff, frame 8). */
const RETURN_PERIODS: MarketPeriod[] = ['P1M', 'P6M', 'P1Y', 'P2Y', 'P5Y'];
/** Source line of each benchmark card (frame 8). */
const BENCHMARK_SOURCE = {
  ibov: 'Para comparação. Fonte: B3',
  cdi: 'Banco Central (SGS)',
  ipca: 'Banco Central (SGS)',
};

/** "24 meses e 5 anos" (microcopy, 13.5: joined by comma and "e"). */
const AND = new Intl.ListFormat('pt-BR', { type: 'conjunction' });

/**
 * An asset of the catalog without any close, in the Cotação and the Rentabilidade. shortcut: not in
 * claude/microcopy.md; ask the UX for one.
 */
const NO_CLOSES = 'Sem fechamentos deste ativo no sistema.';
/** Windows longer than the history of the asset (microcopy, 13.5). */
const shortHistory = (windows: string) =>
  `Sem fechamentos suficientes para ${windows}: o histórico do ativo no sistema é menor que a janela.`;

/** Notes below "Rentabilidade por período": windows longer than the history, then benchmarks without data (13.5). */
export function periodNotes({ periods }: AssetPerformance): string[] {
  const short = periods
    .filter((p) => p.unavailableReason === 'SHORT_HISTORY')
    .map((p) => PERIOD_NAME[p.period]);
  return [
    ...(short.length ? [shortHistory(AND.format(short))] : []),
    ...new Set(periods.flatMap((p) => (p.comparison ? missingIndexes(p.comparison) : []))),
  ];
}

/**
 * Frame 8, asset page only with C2 and C3 (D64): header with the last close, the change of the day and the date and
 * source of the close; Cotação with its periods; Rentabilidade against Ibovespa, CDI and IPCA by window. Stocks, FIIs,
 * ETFs and BDRs only: fixed income and crypto show the 404 page until S11. Each market block has its own call,
 * loading and error (handoff, "Estados do S1+"); both failing before any data is the error of the screen. No C4, C8,
 * dividends nor download of the series (D59b).
 */
@Component({
  selector: 'app-asset-page',
  imports: [
    AssetAvatar,
    Badge,
    Button,
    ChartFigure,
    DerivedValueExplainer,
    Icon,
    LoadError,
    MarketBlock,
    NgTemplateOutlet,
    NotFoundPage,
    PortfolioPicker,
    RouterLink,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (screen() === 'not-found') {
      <app-not-found-page />
    } @else {
      <div class="flex flex-col gap-6 pb-12 pt-4 md:pt-8">
        <nav aria-label="Trilha de navegação">
          <ol class="flex items-center gap-2 text-body-sm text-secondary">
            <li>
              <a
                routerLink="/ativos"
                class="inline-flex min-h-11 items-center text-label-md text-link hover:underline md:min-h-6"
                >Ativos</a
              >
            </li>
            <li aria-hidden="true">/</li>
            <li aria-current="page" class="truncate">{{ name() }}</li>
          </ol>
        </nav>

        @switch (screen()) {
          @case ('loading') {
            <div id="asset-loading" tabindex="-1" aria-busy="true">
              @if (slow()) {
                <p class="text-caption text-secondary">Carregando {{ name() }}…</p>
              }
            </div>
          }
          @case ('error') {
            <app-load-error
              [heading]="'Não conseguimos carregar ' + name()"
              text="O servidor teve um problema. Tente de novo em instantes."
              (retry)="retry()"
            />
          }
          @default {
            @if (asset(); as a) {
              <div class="flex flex-col gap-4 md:flex-row md:items-start">
                <div class="flex min-w-0 flex-1 items-start gap-3">
                  <app-asset-avatar [asset]="a" />
                  <div class="flex min-w-0 flex-col gap-1">
                    <div class="flex flex-wrap items-center gap-2">
                      <h1 tabindex="-1" class="text-heading-lg text-primary md:text-heading-xl">
                        {{ name() }}
                      </h1>
                      <app-badge>{{ type(a) }}</app-badge>
                    </div>
                    @if (about(a); as line) {
                      <p class="text-body-sm text-secondary">{{ line }}</p>
                    }
                  </div>
                </div>
                <div class="flex flex-col gap-3 md:flex-row md:items-start md:gap-4">
                  <div class="flex flex-col gap-0.5 md:items-end">
                    @if (quotes.data(); as q) {
                      @if (q.lastClose; as close) {
                        <p class="text-heading-lg tabular-nums text-primary">
                          {{ money(close.value) }}
                        </p>
                        <p class="flex items-center gap-1 text-body-sm">
                          @if (q.dayChangePercent; as change) {
                            @let day = signedPercent(change.value);
                            <span class="tabular-nums" [class]="tone[day.tone]"
                              >{{ day.text }} no dia</span
                            >
                            <app-derived-value-explainer [value]="change" [asset]="a" />
                          } @else {
                            <span class="text-primary">— no dia</span>
                          }
                        </p>
                        <p class="text-caption text-secondary">{{ closeLine(close.date) }}</p>
                      } @else {
                        <p class="text-body-sm text-secondary">
                          {{ q.marketData.closeDate ? 'sem cotação' : closeLine(null) }}
                        </p>
                      }
                    } @else if (quotes.status() === 'loading' && quotes.slow()) {
                      <div class="flex flex-col gap-2 md:items-end" aria-hidden="true">
                        <div class="h-6 w-28 rounded-sm bg-subtle"></div>
                        <div class="h-3 w-36 rounded-sm bg-subtle"></div>
                      </div>
                    }
                  </div>
                  <div class="flex flex-col gap-2 md:items-end">
                    <button
                      appButton
                      type="button"
                      class="w-full md:w-auto"
                      (click)="launcher.launch(a)"
                    >
                      <app-icon name="plus" />
                      Lançar operação
                    </button>
                    @if (launcher.failed()) {
                      <p role="alert" class="text-body-sm text-negative">{{ launchFailed }}</p>
                    }
                  </div>
                </div>
              </div>

              <app-market-block
                heading="Cotação"
                [status]="quotes.status()"
                [slow]="quotes.slow()"
                loadingText="Carregando a cotação…"
                errorHeading="Não conseguimos carregar a cotação"
                errorText="O resto da página continua disponível."
                (retry)="quotes.load()"
              >
                <div
                  blockActions
                  role="group"
                  aria-label="Período da cotação"
                  class="flex gap-2 overflow-x-auto"
                >
                  @for (option of quotePeriods; track option.period) {
                    <button
                      type="button"
                      [class]="chip(quotePeriod() === option.period)"
                      [attr.aria-pressed]="quotePeriod() === option.period"
                      (click)="showQuotes(option.period)"
                    >
                      {{ option.label }}
                    </button>
                  }
                </div>
                @if (quotesChart(); as figure) {
                  <app-chart-figure
                    [build]="figure.build"
                    [summary]="figure.summary"
                    [legend]="figure.legend"
                    [table]="figure.table"
                  >
                    <p class="text-caption text-secondary">
                      Preço de fechamento sem ajuste por proventos, desdobramento ou grupamento.
                      Fonte: B3, séries históricas (COTAHIST).
                    </p>
                  </app-chart-figure>
                } @else {
                  <p class="text-body-sm text-secondary">
                    {{ quotes.data()?.marketData?.closeDate ? noCloses : closeLine(null) }}
                  </p>
                }
              </app-market-block>

              <section aria-labelledby="returns-title" class="flex flex-col gap-4">
                <h2 id="returns-title" class="text-heading-md text-primary">Rentabilidade</h2>
                <div
                  role="group"
                  aria-label="Período da rentabilidade"
                  class="flex gap-2 overflow-x-auto"
                >
                  @for (period of returnPeriods; track period) {
                    <button
                      type="button"
                      [class]="chip(returnPeriod() === period)"
                      [attr.aria-pressed]="returnPeriod() === period"
                      (click)="showReturns(period)"
                    >
                      {{ periodName[period] }}
                    </button>
                  }
                </div>

                @if (performance.data()) {
                  @let chosen = chosenComparison();
                  <dl class="grid grid-cols-2 gap-4 lg:grid-cols-4">
                    <div
                      class="flex flex-col gap-1 rounded-lg border border-default bg-surface p-4 md:p-5"
                    >
                      <dt class="text-label-md text-secondary">
                        {{ name() }} em {{ periodName[returnPeriod()] }}
                      </dt>
                      @if (chosen; as c) {
                        @let gain = signedPercent(c.value.value, 1);
                        <dd class="text-numeric-lg tabular-nums" [class]="tone[gain.tone]">
                          {{ gain.text }}
                        </dd>
                        <dd>
                          <app-derived-value-explainer
                            [value]="c.value"
                            [asset]="a"
                            link="Como foi calculado"
                          />
                        </dd>
                      } @else {
                        <dd class="text-numeric-lg tabular-nums text-primary">—</dd>
                      }
                    </div>
                    @for (index of benchmarks; track index.key) {
                      <div
                        class="flex flex-col gap-1 rounded-lg border border-default bg-surface p-4 md:p-5"
                      >
                        <dt class="text-label-md text-secondary">
                          {{ index.name }} em {{ periodName[returnPeriod()] }}
                        </dt>
                        @if (chosen?.[index.key]; as value) {
                          @let change = signedPercent(value.value, 1);
                          <dd class="text-numeric-lg tabular-nums" [class]="tone[change.tone]">
                            {{ change.text }}
                          </dd>
                        } @else {
                          <dd class="text-numeric-lg tabular-nums text-primary">—</dd>
                        }
                        <dd class="text-caption text-secondary">{{ source[index.key] }}</dd>
                      </div>
                    }
                  </dl>
                } @else if (performance.status() === 'loading' && performance.slow()) {
                  <div class="grid grid-cols-2 gap-4 lg:grid-cols-4" aria-hidden="true">
                    @for (card of [1, 2, 3, 4]; track card) {
                      <div
                        class="flex flex-col gap-2 rounded-lg border border-default bg-surface p-5"
                      >
                        <div class="h-3 w-20 rounded-sm bg-subtle"></div>
                        <div class="h-6 w-24 max-w-full rounded-sm bg-subtle"></div>
                      </div>
                    }
                  </div>
                }

                <app-market-block
                  [heading]="'Rentabilidade acumulada em ' + periodName[returnPeriod()]"
                  [status]="performance.status()"
                  [slow]="performance.slow()"
                  loadingText="Calculando a rentabilidade…"
                  errorHeading="Não conseguimos calcular a rentabilidade"
                  errorText="O resto da página continua disponível."
                  (retry)="performance.load()"
                >
                  @if (chosenComparison(); as c) {
                    <p blockActions class="text-caption text-secondary">
                      de {{ date(c.from) }} a {{ date(c.to) }}
                    </p>
                  }
                  @if (returnChart(); as figure) {
                    <app-chart-figure
                      [build]="figure.build"
                      [summary]="figure.summary"
                      [legend]="figure.legend"
                      [table]="figure.table"
                      alternative="Os mesmos números estão na tabela “Rentabilidade por período”, abaixo."
                    >
                      @for (note of chartNotes(); track note) {
                        <p class="text-caption text-secondary">{{ note }}</p>
                      }
                      <p class="text-caption text-secondary">
                        Variação do preço de fechamento (B3, COTAHIST), sem proventos e sem ajuste
                        por desdobramento; Ibovespa da B3; CDI e IPCA do Banco Central (SGS). Ver
                        tabela abaixo.
                      </p>
                    </app-chart-figure>
                  } @else {
                    <p class="text-body-sm text-secondary">{{ noChart() }}</p>
                  }
                </app-market-block>

                @if (performance.data(); as perf) {
                  <section
                    aria-labelledby="periods-title"
                    class="flex min-w-0 flex-col rounded-lg border border-default bg-surface"
                  >
                    <div class="flex flex-col gap-1 p-4 md:p-5">
                      <h2 id="periods-title" class="text-heading-md text-primary">
                        Rentabilidade por período
                      </h2>
                      <p class="text-body-sm text-secondary">
                        @if (perf.marketData.closeDate; as until) {
                          Até {{ date(until) }}.
                        }
                        Comparação com o Ibovespa, o CDI e o IPCA no mesmo período.
                      </p>
                    </div>
                    <!-- Scrolls sideways inside the card on a phone, the Período column fixed (handoff, mobile); the
                         region takes the focus so the keyboard can scroll it. -->
                    <div
                      role="region"
                      aria-labelledby="periods-title"
                      tabindex="0"
                      class="overflow-x-auto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                    >
                      <table class="w-full tabular-nums">
                        <caption class="sr-only">
                          Rentabilidade por período
                        </caption>
                        <thead class="bg-subtle text-label-sm text-secondary">
                          <tr class="border-y border-default">
                            <th scope="col" class="sticky left-0 bg-subtle px-5 py-3 text-left">
                              Período
                            </th>
                            <th scope="col" class="px-3 py-3 text-right">{{ name() }}</th>
                            @for (index of benchmarks; track index.key) {
                              <th scope="col" class="px-3 py-3 text-right last:pr-5">
                                {{ index.name }}
                              </th>
                            }
                          </tr>
                        </thead>
                        <tbody>
                          @for (row of perf.periods; track row.period) {
                            <tr class="border-t border-default text-numeric-md text-primary">
                              <th
                                scope="row"
                                class="sticky left-0 whitespace-nowrap bg-surface px-5 py-3 text-left font-normal"
                              >
                                {{ periodName[row.period] }}
                              </th>
                              <td class="whitespace-nowrap px-3 py-3 text-right">
                                <ng-container
                                  [ngTemplateOutlet]="cell"
                                  [ngTemplateOutletContext]="{
                                    $implicit: row.comparison?.value ?? null,
                                    asset: a,
                                  }"
                                />
                              </td>
                              @for (index of benchmarks; track index.key) {
                                <td class="whitespace-nowrap px-3 py-3 text-right last:pr-5">
                                  <ng-container
                                    [ngTemplateOutlet]="cell"
                                    [ngTemplateOutletContext]="{
                                      $implicit: row.comparison?.[index.key] ?? null,
                                      asset: null,
                                    }"
                                  />
                                </td>
                              }
                            </tr>
                          }
                        </tbody>
                      </table>
                    </div>
                    @let notes = periodNotes(perf);
                    @if (notes.length) {
                      <div class="flex flex-col gap-1 border-t border-default p-4 md:px-5">
                        @for (note of notes; track note) {
                          <p class="text-caption text-secondary">{{ note }}</p>
                        }
                      </div>
                    }
                  </section>
                } @else if (performance.status() === 'loading' && performance.slow()) {
                  <div
                    class="h-60 rounded-lg border border-default bg-surface p-5"
                    aria-hidden="true"
                  >
                    <div class="h-4 w-60 max-w-full rounded-sm bg-subtle"></div>
                  </div>
                }
              </section>

              <p class="text-caption text-secondary">
                Não inclui proventos (dividendos, JCP e rendimentos): mede só a variação de preço.
                Rentabilidade passada não garante resultado futuro.
              </p>
            }
          }
        }
      </div>
    }

    @if (launcher.picking(); as p) {
      <app-portfolio-picker
        [asset]="name()"
        [portfolios]="p.portfolios"
        (chosen)="launcher.open(p.asset, $event)"
        (cancelled)="launcher.picking.set(null)"
      />
    }

    <!-- A return of the table, 1 place with sign, and its ⓘ; "—" without value (microcopy, 13.5). -->
    <ng-template #cell let-value let-of="asset">
      @if (asDerived(value); as v) {
        @let change = signedPercent(v.value, 1);
        <span [class]="tone[change.tone]">{{ change.text }}</span>
        <app-derived-value-explainer [value]="v" [asset]="of" />
      } @else {
        —
      }
    </ng-template>
  `,
})
export class AssetPage {
  private readonly service = inject(AssetsService);
  private readonly ticker = inject(ActivatedRoute).snapshot.paramMap.get('ticker') ?? '';
  private readonly host: HTMLElement = inject(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly errors = inject(ErrorHandler);
  private request?: Subscription;
  private timer?: ReturnType<typeof setTimeout>;
  /** No h1 while the asset is unknown: after a retry, the title gets the focus when it comes (U7a). */
  private focusTitleOnLoad = false;

  protected readonly asset = signal<AssetDto | null>(null);
  private readonly status = signal<'loading' | 'error' | 'not-found' | 'ready'>('loading');
  protected readonly slow = signal(false);
  protected readonly quotePeriod = signal<MarketPeriod>('P1Y');
  protected readonly returnPeriod = signal<MarketPeriod>('P1Y');

  /** The two market blocks, each with its own call, loading and error; loaded once the asset is known. */
  protected readonly quotes = remote(() => this.service.quotes(this.ticker, this.quotePeriod()));
  protected readonly performance = remote(() =>
    this.service.performance(this.ticker, this.returnPeriod()),
  );
  protected readonly launcher = operationLauncher();
  protected readonly launchFailed = LAUNCH_FAILED;

  /**
   * Both market calls failing on the first load is the error of the screen (handoff, "Estados do S1+"); once a block
   * has data, a period that fails later is the error of that block only.
   */
  protected readonly screen = computed(() =>
    this.status() === 'ready' &&
    this.quotes.status() === 'error' &&
    this.performance.status() === 'error' &&
    !this.quotes.data() &&
    !this.performance.data()
      ? 'error'
      : this.status(),
  );
  protected readonly name = computed(() => {
    const asset = this.asset();
    return asset ? assetName(asset) : this.ticker;
  });
  protected readonly quotesChart = computed(() => {
    const data = this.quotes.data();
    return data?.series.length ? quotesFigure(this.name(), data) : null;
  });
  /** The window of the chips in "periods", which every answer brings whole: the cards follow a chip at once. */
  private readonly chosenPeriod = computed(() =>
    this.performance.data()?.periods.find((p) => p.period === this.returnPeriod()),
  );
  protected readonly chosenComparison = computed(() => this.chosenPeriod()?.comparison ?? null);
  /** The chart of the window that came; none without its comparison (SHORT_HISTORY, NO_QUOTE). */
  protected readonly returnChart = computed(() => {
    const data = this.performance.data();
    const comparison = data?.periods.find((p) => p.period === data.period)?.comparison;
    return data && comparison && data.series.length
      ? returnFigure(this.name(), data.period, data.series, comparison)
      : null;
  });
  protected readonly chartNotes = computed(() => {
    const comparison = this.chosenComparison();
    return comparison ? missingIndexes(comparison) : [];
  });
  /** In place of the chart: the window longer than the history (13.5), else no close at all (NO_CLOSES). */
  protected readonly noChart = computed(() =>
    this.chosenPeriod()?.unavailableReason === 'SHORT_HISTORY'
      ? shortHistory(PERIOD_NAME[this.returnPeriod()])
      : NO_CLOSES,
  );

  protected readonly noCloses = NO_CLOSES;
  protected readonly quotePeriods = QUOTE_PERIODS;
  protected readonly returnPeriods = RETURN_PERIODS;
  protected readonly periodName = PERIOD_NAME;
  protected readonly benchmarks = BENCHMARKS;
  protected readonly source = BENCHMARK_SOURCE;
  protected readonly periodNotes = periodNotes;
  protected readonly tone = TONE_CLASS;
  protected readonly money = formatMoney;
  protected readonly date = formatDate;
  protected readonly signedPercent = formatSignedPercent;
  protected readonly closeLine = closeLine;
  protected readonly asDerived = (value: DerivedValue | null) => value;
  protected readonly type = (asset: AssetDto) => ASSET_TYPE[asset.assetType].one;
  /** "Petróleo Brasileiro S.A. · Petróleo, Gás e Biocombustíveis" (frame 8), what the catalog has of it. */
  protected readonly about = (asset: AssetDto) =>
    [asset.issuer, asset.sector].filter(Boolean).join(' · ');
  /** Chips of the periods: 32 px high on desktop, 44 px on mobile (handoff, "Alvos"), the chosen one filled. */
  protected readonly chip = (pressed: boolean) =>
    'min-h-11 shrink-0 rounded-full border px-4 text-label-md md:min-h-8 ' +
    (pressed
      ? 'border-primary bg-primary-subtle text-link'
      : 'border-strong bg-surface text-primary hover:bg-subtle');

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.timer);
      this.request?.unsubscribe();
    });
    this.load();
  }

  protected showQuotes(period: MarketPeriod): void {
    if (period === this.quotePeriod()) return;
    this.quotePeriod.set(period);
    this.quotes.load();
  }

  protected showReturns(period: MarketPeriod): void {
    if (period === this.returnPeriod()) return;
    this.returnPeriod.set(period);
    this.performance.load();
  }

  protected retry(): void {
    this.focusTitleOnLoad = true;
    this.load();
    this.focus('#asset-loading');
  }

  /** The asset first (name and class for the header; 404 for an unknown ticker), then the two market blocks. */
  private load(): void {
    this.request?.unsubscribe();
    clearTimeout(this.timer);
    this.status.set('loading');
    this.slow.set(false);
    this.timer = setTimeout(() => this.slow.set(true), SKELETON_DELAY_MS);
    this.request = this.service.get(this.ticker).subscribe({
      next: (asset) => {
        clearTimeout(this.timer);
        // Fixed income and crypto have no page until S11 (D55): the same 404 as an unknown ticker.
        if (!hasAssetPage(asset.assetType)) {
          this.focusTitleOnLoad = false;
          this.status.set('not-found');
          return;
        }
        this.asset.set(asset);
        this.status.set('ready');
        this.quotes.load();
        this.performance.load();
        if (this.focusTitleOnLoad) this.focus('h1');
        this.focusTitleOnLoad = false;
      },
      error: (error: unknown) => {
        clearTimeout(this.timer);
        this.focusTitleOnLoad = false;
        const notFound = error instanceof HttpErrorResponse && error.status === 404;
        this.status.set(notFound ? 'not-found' : 'error');
        if (!notFound && !expectedFailure(error)) this.errors.handleError(error);
      },
    });
  }

  private focus(selector: string): void {
    afterNextRender(() => this.host.querySelector<HTMLElement>(selector)?.focus(), {
      injector: this.injector,
    });
  }
}
