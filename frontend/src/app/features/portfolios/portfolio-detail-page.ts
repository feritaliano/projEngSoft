import { HttpErrorResponse } from '@angular/common/http';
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
import { NgTemplateOutlet } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Subscription, forkJoin } from 'rxjs';
import {
  AssetType,
  PortfolioDto,
  PortfolioSummary,
  Position,
  ReturnComparison,
} from '../../api/models';
import { NotFoundPage } from '../../core/layout/not-found-page';
import { ASSET_TYPE, assetName, hasAssetPage } from '../../shared/assets/asset-type';
import { ChartFigure } from '../../shared/charts/chart-figure';
import {
  TONE_CLASS,
  closeLine,
  formatDate,
  formatMoney,
  formatPercent,
  formatQuantity,
  formatSignedMoney,
  formatSignedPercent,
  plural,
} from '../../shared/format/pt-br';
import { DerivedValueExplainer } from '../../shared/derived-value/derived-value-explainer';
import { AssetAvatar } from '../../shared/ui/asset-avatar';
import { Badge } from '../../shared/ui/badge';
import { Icon } from '../../shared/ui/icon';
import { LoadError, SKELETON_DELAY_MS, expectedFailure } from '../../shared/ui/load-error';
import { MarketBlock, remote } from '../../shared/ui/market-block';
import { INDEXES, evolutionFigure, missingIndexes, performanceFigure } from './portfolio-charts';
import { PortfolioHeader } from './portfolio-header';
import { PortfoliosService } from './portfolios.service';

/** Line below the name in the Detail (microcopy, section 11), with the close of the market numbers (S1+, D64c). */
export function detailSubtitle(
  { operationCount, assetCount }: PortfolioDto,
  summary?: PortfolioSummary,
): string {
  if (operationCount === 0) return 'Nenhuma operação ainda';
  const operations = plural(operationCount, 'operação', 'operações');
  const line =
    assetCount === 0
      ? `${operations} · nenhuma posição aberta`
      : `${operations} · ${plural(assetCount, 'ativo', 'ativos')}`;
  return summary?.marketData ? `${line} · ${closeLine(summary.marketData.closeDate, true)}` : line;
}

/**
 * Caption of a return indicator: "Desde 05/01/2026 · CDI no período + 11,52%", or "{from} a {to} · …" for the 12
 * months (handoff, S1+).
 */
export function returnCaption(comparison: ReturnComparison, total: boolean): string {
  const period = total
    ? `Desde ${formatDate(comparison.from)}`
    : `${formatDate(comparison.from)} a ${formatDate(comparison.to)}`;
  const cdi = comparison.cdi ? formatSignedPercent(comparison.cdi.value).text : '—';
  return `${period} · CDI no período ${cdi}`;
}

interface Detail {
  portfolio: PortfolioDto;
  summary: PortfolioSummary;
  positions: Position[];
}

/**
 * Frame 4, tab Resumo, single version (D48) with the S1+ (B8, B9, B10, B11; D64): indicators with the returns,
 * Patrimônio with its evolution, Rentabilidade acumulada against CDI, Ibovespa and IPCA, Alocação by class or by
 * sector and the market columns of the positions. Market numbers come from the close of the last trading day; fixed
 * income and crypto go by their cost ("sem cotação", D55). Each block of market data has its own call, loading and
 * error (handoff, "Estados do S1+"). Every number comes formatted from the API strings (RN11); "Carteira ideal",
 * Proventos and Metas stay out of the DOM (S6, S10).
 */
@Component({
  selector: 'app-portfolio-detail-page',
  imports: [
    NgTemplateOutlet,
    NotFoundPage,
    PortfolioHeader,
    AssetAvatar,
    Badge,
    ChartFigure,
    DerivedValueExplainer,
    Icon,
    LoadError,
    MarketBlock,
    RouterLink,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (status() === 'not-found') {
      <app-not-found-page />
    } @else {
      <div class="flex flex-col gap-6 pb-12 pt-4 md:pt-8">
        <app-portfolio-header [portfolio]="detail()?.portfolio ?? null" [subtitle]="subtitle()" />

        @switch (status()) {
          @case ('loading') {
            <div id="detail-loading" tabindex="-1" aria-busy="true" class="flex flex-col gap-4">
              @if (slow()) {
                <div class="grid gap-4 md:grid-cols-3 xl:grid-cols-5" aria-hidden="true">
                  @for (kpi of [1, 2, 3, 4, 5]; track kpi) {
                    <div
                      class="flex flex-col gap-2 rounded-lg border border-default bg-surface p-5"
                    >
                      <div class="h-3 w-20 rounded-sm bg-subtle"></div>
                      <div class="h-6 w-32 max-w-full rounded-sm bg-subtle"></div>
                    </div>
                  }
                </div>
                <div class="grid gap-4 lg:grid-cols-2" aria-hidden="true">
                  @for (block of ['Patrimônio', 'Rentabilidade acumulada']; track block) {
                    <div
                      class="flex flex-col gap-3 rounded-lg border border-default bg-surface p-5"
                    >
                      <p class="text-heading-sm text-primary">{{ block }}</p>
                      <div class="h-50 rounded-md bg-subtle md:h-64"></div>
                    </div>
                  }
                </div>
                <div
                  class="flex h-60 flex-col gap-3 rounded-lg border border-default bg-surface p-5"
                  aria-hidden="true"
                >
                  <p class="text-heading-sm text-primary">Alocação por classe</p>
                  <div class="h-4 w-100 max-w-full rounded-sm bg-subtle"></div>
                </div>
                <p class="text-caption text-secondary">
                  Calculando posições a partir das suas operações…
                </p>
              }
            </div>
          }
          @case ('error') {
            <app-load-error
              heading="Não conseguimos carregar esta carteira"
              text="O servidor teve um problema. Suas operações continuam salvas."
              (retry)="retry()"
            />
          }
          @default {
            @if (detail(); as d) {
              @let returns = d.portfolio.returns;
              <!-- D68: five columns only from xl; at 1024 px a card had no room for a value such as "+ R$ 1.286,10". -->
              <dl class="grid gap-4 md:grid-cols-3 xl:grid-cols-5">
                <!-- D68b: Patrimônio total and Lucro total with their parts below; the sums come from the API, and a
                     value it does not send shows "—", as the 12-month return does. -->
                <div class="flex flex-col gap-1 rounded-lg border border-default bg-surface p-5">
                  <dt class="text-label-md text-secondary">Patrimônio total</dt>
                  <dd class="text-numeric-lg tabular-nums text-primary">
                    {{ d.summary.equity ? money(d.summary.equity.value) : '—' }}
                  </dd>
                  <dd>
                    <dl [class]="parts">
                      <div class="flex flex-col">
                        <dt class="text-caption text-secondary">Valor investido</dt>
                        <dd class="text-body-sm tabular-nums text-primary">
                          {{ money(d.summary.totalCost.value) }}
                        </dd>
                      </div>
                    </dl>
                  </dd>
                </div>
                <div class="flex flex-col gap-1 rounded-lg border border-default bg-surface p-5">
                  <dt class="text-label-md text-secondary">Lucro total</dt>
                  @if (d.summary.totalProfit; as total) {
                    @let profit = signedMoney(total.value);
                    <dd class="text-numeric-lg tabular-nums" [class]="tone[profit.tone]">
                      {{ profit.text }}
                    </dd>
                  } @else {
                    <dd class="text-numeric-lg tabular-nums text-primary">—</dd>
                  }
                  <dd>
                    <dl [class]="parts">
                      <div class="flex flex-col">
                        <dt class="text-caption text-secondary">Variação</dt>
                        @if (d.summary.unrealizedProfit; as gain) {
                          @let unrealized = signedMoney(gain.value);
                          <dd class="text-body-sm tabular-nums" [class]="tone[unrealized.tone]">
                            {{ unrealized.text }}
                          </dd>
                        } @else {
                          <dd class="text-body-sm tabular-nums text-primary">—</dd>
                        }
                      </div>
                      <div class="flex flex-col">
                        <dt class="text-caption text-secondary">Lucro realizado</dt>
                        @let realized = signedMoney(d.summary.realizedProfit.value);
                        <dd class="text-body-sm tabular-nums" [class]="tone[realized.tone]">
                          {{ realized.text }}
                        </dd>
                      </div>
                    </dl>
                  </dd>
                </div>
                @if (returns?.total; as total) {
                  <div class="flex flex-col gap-1 rounded-lg border border-default bg-surface p-5">
                    <dt class="text-label-md text-secondary">Rentabilidade total</dt>
                    @let twr = signedPercent(total.value.value);
                    <dd class="text-numeric-lg tabular-nums" [class]="tone[twr.tone]">
                      {{ twr.text }}
                    </dd>
                    <dd class="text-caption text-secondary">{{ returnCaption(total, true) }}</dd>
                  </div>
                  <div class="flex flex-col gap-1 rounded-lg border border-default bg-surface p-5">
                    <dt class="text-label-md text-secondary">Rentabilidade 12 meses</dt>
                    @if (returns?.last12Months; as year) {
                      @let yearly = signedPercent(year.value.value);
                      <dd class="text-numeric-lg tabular-nums" [class]="tone[yearly.tone]">
                        {{ yearly.text }}
                      </dd>
                      <dd class="text-caption text-secondary">
                        {{ returnCaption(year, false) }}
                      </dd>
                    } @else {
                      <dd class="text-numeric-lg tabular-nums text-primary">—</dd>
                      @if (returns?.last12MonthsAvailableFrom; as from) {
                        <dd class="text-caption text-secondary">
                          A carteira começou em {{ date(total.from) }}; o valor aparece a partir de
                          {{ date(from) }}.
                        </dd>
                      }
                    }
                  </div>
                }
                <div class="flex flex-col gap-1 rounded-lg border border-default bg-surface p-5">
                  <dt class="text-label-md text-secondary">Ativos em carteira</dt>
                  <dd class="flex flex-col gap-1">
                    <span class="text-numeric-lg tabular-nums text-primary">{{
                      d.summary.assetCount
                    }}</span>
                    @if (closedCaption(); as caption) {
                      <span class="text-caption text-secondary">{{ caption }}</span>
                    }
                  </dd>
                </div>
              </dl>

              @if (d.portfolio.operationCount === 0) {
                <section
                  class="flex flex-col items-center gap-4 rounded-lg border border-default bg-surface px-4 py-8 text-center md:p-12"
                >
                  <h2 class="text-heading-lg text-primary">
                    Esta carteira ainda não tem operações
                  </h2>
                  <p class="max-w-130 text-body-md text-secondary">
                    Lance sua primeira compra para ver posição, preço médio e custo total. Tudo aqui
                    é calculado a partir das operações que você lançar, e cada número mostra a conta
                    feita.
                  </p>
                </section>
              } @else {
                <!-- D66d: with both tables closed or both open, the grid stretches the two cards to one height. With
                     exactly one open they align to the top and keep the closed height as their minimum, so only the
                     card with the table grows. -->
                <div
                  #charts
                  class="grid gap-4 lg:grid-cols-2"
                  [class.lg:items-start]="openTables() === 1"
                  [style.--closed-height.px]="openTables() === 1 ? closedHeight : null"
                >
                  <app-market-block
                    class="lg:min-h-(--closed-height)"
                    heading="Patrimônio"
                    [status]="evolution.status()"
                    [slow]="evolution.slow()"
                    loadingText="Carregando a evolução do patrimônio…"
                    errorHeading="Não conseguimos carregar a evolução"
                    errorText="O resto da carteira continua disponível."
                    (retry)="evolution.load()"
                  >
                    @if (evolutionChart(); as figure) {
                      @if (d.summary.equity; as equity) {
                        <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                          <p class="flex items-center gap-1">
                            <span class="text-numeric-lg tabular-nums text-primary">{{
                              money(equity.value)
                            }}</span>
                            <app-derived-value-explainer [value]="equity" />
                          </p>
                          @if (d.summary.unrealizedProfit; as gain) {
                            @let unrealized = signedMoney(gain.value);
                            <p class="flex flex-wrap items-center gap-1 text-caption">
                              <span class="tabular-nums" [class]="tone[unrealized.tone]">{{
                                unrealized.text
                              }}</span>
                              <app-derived-value-explainer [value]="gain" />
                              @if (d.summary.unrealizedProfitPercent; as percent) {
                                @let rate = signedPercent(percent.value);
                                <span class="tabular-nums" [class]="tone[rate.tone]"
                                  >({{ rate.text }})</span
                                >
                                <app-derived-value-explainer [value]="percent" />
                              }
                              <span class="text-secondary">não realizado</span>
                            </p>
                          }
                        </div>
                      }
                      <app-chart-figure
                        [build]="figure.build"
                        [summary]="figure.summary"
                        [legend]="figure.legend"
                        [table]="figure.table"
                        (openChange)="tableToggled($event, charts)"
                      >
                        <p class="text-caption text-secondary">
                          Fonte: B3 (fechamento do último pregão de cada mês). Renda fixa e cripto
                          pelo custo, sem cotação.
                        </p>
                      </app-chart-figure>
                    }
                  </app-market-block>

                  <app-market-block
                    class="lg:min-h-(--closed-height)"
                    heading="Rentabilidade acumulada"
                    [status]="performance.status()"
                    [slow]="performance.slow()"
                    loadingText="Calculando a rentabilidade…"
                    errorHeading="Não conseguimos calcular a rentabilidade"
                    errorText="O resto da página continua disponível."
                    (retry)="performance.load()"
                  >
                    @if (performanceChart(); as figure) {
                      @if (performance.data()?.total; as total) {
                        @let twr = signedPercent(total.value.value);
                        <p class="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span class="text-numeric-lg tabular-nums" [class]="tone[twr.tone]">{{
                            twr.text
                          }}</span>
                          <app-derived-value-explainer [value]="total.value" />
                          <span class="text-caption text-secondary"
                            >desde {{ date(total.from) }} (TWR)</span
                          >
                        </p>
                      }
                      <app-chart-figure
                        [build]="figure.build"
                        [summary]="figure.summary"
                        [legend]="figure.legend"
                        [table]="figure.table"
                        (openChange)="tableToggled($event, charts)"
                      >
                        @if (performance.data()?.total; as total) {
                          <ul class="flex flex-col gap-1 text-caption text-secondary">
                            @for (index of indexes; track index.key) {
                              <li class="flex flex-wrap items-center gap-1">
                                {{ index.name }} no período
                                @if (total[index.key]; as value) {
                                  <span class="tabular-nums text-primary">{{
                                    signedPercent(value.value).text
                                  }}</span>
                                  <app-derived-value-explainer [value]="value" />
                                } @else {
                                  <span>—</span>
                                }
                              </li>
                            }
                            @for (note of missingIndexes(total); track note) {
                              <li>{{ note }}</li>
                            }
                          </ul>
                        }
                        <p class="text-caption text-secondary">
                          Fontes: B3 (fechamentos e Ibovespa), Banco Central (CDI e IPCA, SGS). Não
                          inclui proventos.
                        </p>
                      </app-chart-figure>
                    }
                  </app-market-block>
                </div>

                <app-market-block
                  [heading]="byClass() ? 'Alocação por classe' : 'Alocação por setor'"
                  [status]="allocation.status()"
                  [slow]="allocation.slow()"
                  loadingText="Carregando a alocação…"
                  errorHeading="Não conseguimos carregar a alocação"
                  errorText="O resto da carteira continua disponível."
                  (retry)="allocation.load()"
                >
                  <div blockActions role="group" aria-label="Agrupar alocação" class="flex gap-2">
                    @for (option of groupings; track option.byClass) {
                      <button
                        type="button"
                        class="min-h-11 rounded-full border px-4 text-label-md md:min-h-8"
                        [class]="
                          byClass() === option.byClass
                            ? 'border-primary bg-primary-subtle text-link'
                            : 'border-strong bg-surface text-primary hover:bg-subtle'
                        "
                        [attr.aria-pressed]="byClass() === option.byClass"
                        (click)="byClass.set(option.byClass)"
                      >
                        {{ option.label }}
                      </button>
                    }
                  </div>
                  <p class="text-body-sm text-secondary">
                    Valor de mercado de cada {{ byClass() ? 'classe' : 'setor' }}; renda fixa e
                    cripto pelo custo. Não é recomendação de compra ou venda.
                  </p>
                  <ul class="flex flex-col gap-3">
                    @for (item of allocationItems(); track item.name) {
                      <li class="grid grid-cols-2 items-center gap-x-4 gap-y-1 md:grid-cols-12">
                        <span
                          class="flex items-center gap-2 text-label-md text-primary md:col-span-2"
                        >
                          <span class="size-2.5 shrink-0 rounded-full" [class]="item.dot"></span>
                          {{ item.name }}
                        </span>
                        <span
                          class="flex items-center justify-end gap-1 text-numeric-md tabular-nums text-primary max-md:order-2 md:order-3 md:col-span-3 md:justify-start"
                        >
                          {{ percent(item.percent.value, 1) }}
                          <app-derived-value-explainer [value]="item.percent" [group]="item.name" />
                          <span class="text-secondary">{{ money(item.value.value) }}</span>
                          <app-derived-value-explainer [value]="item.value" [group]="item.name" />
                        </span>
                        <span
                          class="col-span-2 h-2.5 rounded-full bg-subtle max-md:order-3 md:order-2 md:col-span-7"
                          aria-hidden="true"
                        >
                          <span
                            class="block h-full rounded-full"
                            [class]="item.dot"
                            [style.width.%]="item.percent.value"
                          ></span>
                        </span>
                      </li>
                    }
                  </ul>
                </app-market-block>
              }

              @if (groups().length) {
                <section
                  aria-labelledby="positions-title"
                  class="flex flex-col rounded-lg border border-default bg-surface"
                >
                  <h2 id="positions-title" class="px-4 py-4 text-heading-md text-primary md:px-5">
                    Posições por classe
                  </h2>
                  <div class="hidden overflow-x-auto md:block">
                    <table class="w-full tabular-nums">
                      <caption class="sr-only">
                        Posições abertas, agrupadas por classe
                      </caption>
                      <ng-container [ngTemplateOutlet]="columns" />
                      @for (group of groups(); track group.type) {
                        <tbody>
                          <tr class="border-t border-default bg-canvas">
                            <th
                              scope="rowgroup"
                              colspan="8"
                              class="px-5 py-2 text-left text-label-sm text-secondary"
                            >
                              <span class="flex items-center gap-2">
                                <span
                                  class="size-2.5 rounded-full"
                                  [class]="classOf(group.type).dot"
                                ></span>
                                {{ groupTitle(group.type) }}
                              </span>
                            </th>
                          </tr>
                          @for (row of group.rows; track row.asset.id) {
                            <ng-container
                              [ngTemplateOutlet]="tableRow"
                              [ngTemplateOutletContext]="{ $implicit: row }"
                            />
                          }
                        </tbody>
                      }
                    </table>
                  </div>
                  <div class="flex flex-col gap-4 px-4 pb-4 md:hidden">
                    @for (group of groups(); track group.type) {
                      <section
                        class="flex flex-col gap-3"
                        [attr.aria-label]="classOf(group.type).many"
                      >
                        <p class="flex items-center gap-2 text-label-sm text-secondary">
                          <span
                            class="size-2.5 rounded-full"
                            [class]="classOf(group.type).dot"
                          ></span>
                          {{ classOf(group.type).many }} ·
                          {{ plural(group.rows.length, 'ativo', 'ativos') }}
                        </p>
                        <ul class="flex flex-col gap-3">
                          @for (row of group.rows; track row.asset.id) {
                            <ng-container
                              [ngTemplateOutlet]="card"
                              [ngTemplateOutletContext]="{ $implicit: row }"
                            />
                          }
                        </ul>
                      </section>
                    }
                  </div>
                </section>
              }

              @if (closed().length) {
                <section class="flex flex-col rounded-lg border border-default bg-surface">
                  <!-- The header opens and closes the section (D69a): the arrow points down closed, up open. -->
                  <div class="flex flex-col gap-1 p-4 md:px-5">
                    <h2 id="closed-title" class="text-heading-sm text-primary">
                      <button
                        type="button"
                        aria-controls="closed-positions"
                        [attr.aria-expanded]="showClosed()"
                        class="inline-flex min-h-11 items-center gap-3 rounded-sm text-left md:min-h-6"
                        (click)="showClosed.set(!showClosed())"
                      >
                        <app-icon
                          name="open"
                          class="text-secondary transition-transform duration-150 ease-out motion-reduce:transition-none"
                          [class]="showClosed() ? '-rotate-90' : 'rotate-90'"
                        />
                        Posições encerradas ({{ closed().length }})
                      </button>
                    </h2>
                    <p class="text-body-sm text-secondary">
                      Ativos que você vendeu por completo. O lucro realizado deles entra no total da
                      carteira.
                    </p>
                  </div>
                  <div id="closed-positions" [hidden]="!showClosed()">
                    <div class="hidden overflow-x-auto md:block">
                      <table class="w-full tabular-nums">
                        <caption class="sr-only">
                          Posições encerradas
                        </caption>
                        <!-- Columns of the sales (D69b), titles centered (D66c), no ⓘ. -->
                        <thead class="bg-subtle text-label-sm text-secondary">
                          <tr class="border-y border-default">
                            <th scope="col" class="sticky left-0 bg-subtle px-5 py-3 text-center">
                              Ativo
                            </th>
                            @for (column of closedColumns; track column) {
                              <th scope="col" class="px-3 py-3 text-center last:pr-5">
                                {{ column }}
                              </th>
                            }
                          </tr>
                        </thead>
                        <tbody>
                          @for (row of closedRows(); track row.position.asset.id) {
                            <tr class="border-t border-default text-numeric-md text-primary">
                              <th
                                scope="row"
                                class="sticky left-0 bg-surface px-5 py-3 text-center font-normal *:justify-center"
                              >
                                <ng-container
                                  [ngTemplateOutlet]="asset"
                                  [ngTemplateOutletContext]="{ $implicit: row.position }"
                                />
                              </th>
                              @for (cell of row.cells; track $index) {
                                <td
                                  class="whitespace-nowrap px-3 py-3 text-center last:pr-5"
                                  [class]="cell.tone"
                                >
                                  {{ cell.text }}
                                </td>
                              }
                            </tr>
                          }
                        </tbody>
                      </table>
                    </div>
                    <ul class="flex flex-col gap-3 px-4 pb-4 md:hidden">
                      @for (row of closedRows(); track row.position.asset.id) {
                        <li class="flex flex-col gap-3 rounded-lg border border-default p-4">
                          <ng-container
                            [ngTemplateOutlet]="asset"
                            [ngTemplateOutletContext]="{ $implicit: row.position }"
                          />
                          <dl class="grid grid-cols-2 gap-x-4 gap-y-2 tabular-nums">
                            @for (cell of row.cells; track $index) {
                              <div>
                                <dt class="text-caption text-secondary">
                                  {{ closedColumns[$index] }}
                                </dt>
                                <dd class="text-numeric-md" [class]="cell.tone">{{ cell.text }}</dd>
                              </div>
                            }
                          </dl>
                        </li>
                      }
                    </ul>
                  </div>
                </section>
              }
            }
          }
        }
      </div>
    }

    <!-- Titles and cells centered, each value under its title (D66c); the Ativo cell centers its block. -->
    <ng-template #columns>
      <thead class="bg-subtle text-label-sm text-secondary">
        <tr class="border-y border-default">
          <th scope="col" class="sticky left-0 bg-subtle px-5 py-3 text-center">Ativo</th>
          <th scope="col" class="px-3 py-3 text-center">Quantidade</th>
          <th scope="col" class="px-3 py-3 text-center">Preço médio</th>
          <th scope="col" class="px-3 py-3 text-center">Custo total</th>
          <th scope="col" class="px-3 py-3 text-center">Lucro realizado</th>
          <th scope="col" class="px-3 py-3 text-center">Valor de mercado</th>
          <th scope="col" class="px-3 py-3 text-center">Variação s/ PM</th>
          <th scope="col" class="px-5 py-3 text-center">% da carteira</th>
        </tr>
      </thead>
    </ng-template>

    <ng-template #tableRow let-row>
      @let position = asPosition(row);
      @let profit = signedMoney(position.realizedProfit.value);
      <!-- Top borders only: the table collapses them, and the last row meets the border of the card. -->
      <tr class="border-t border-default text-numeric-md text-primary">
        <!-- Handoff U5, 768–1023 px: the table scrolls inside the card with the Ativo column fixed. -->
        <th
          scope="row"
          class="sticky left-0 bg-surface px-5 py-3 text-center font-normal *:justify-center"
        >
          <ng-container
            [ngTemplateOutlet]="asset"
            [ngTemplateOutletContext]="{ $implicit: position }"
          />
        </th>
        <td class="px-3 py-3 text-center">{{ quantity(position) }}</td>
        <td class="whitespace-nowrap px-3 py-3 text-center">
          {{ moneyOrDash(position.averagePrice?.value) }}
        </td>
        <td class="whitespace-nowrap px-3 py-3 text-center">
          {{ moneyOrDash(position.totalCost?.value) }}
        </td>
        <td class="whitespace-nowrap px-3 py-3 text-center" [class]="tone[profit.tone]">
          {{ profit.text }}
        </td>
        <td class="whitespace-nowrap px-3 py-3 text-center">
          <ng-container
            [ngTemplateOutlet]="marketValue"
            [ngTemplateOutletContext]="{ $implicit: position }"
          />
        </td>
        <td class="whitespace-nowrap px-3 py-3 text-center">
          <ng-container
            [ngTemplateOutlet]="change"
            [ngTemplateOutletContext]="{ $implicit: position }"
          />
        </td>
        <td class="whitespace-nowrap px-5 py-3 text-center">
          @if (position.portfolioWeight; as weight) {
            {{ percent(weight.value, 1) }}
            <app-derived-value-explainer [value]="weight" [asset]="position.asset" />
          } @else {
            —
          }
        </td>
      </tr>
    </ng-template>

    <ng-template #card let-row>
      @let position = asPosition(row);
      @let profit = signedMoney(position.realizedProfit.value);
      <li class="flex flex-col gap-3 rounded-lg border border-default p-4">
        <ng-container
          [ngTemplateOutlet]="asset"
          [ngTemplateOutletContext]="{ $implicit: position }"
        />
        <dl class="grid grid-cols-2 gap-x-4 gap-y-2 tabular-nums">
          <div>
            <dt class="text-caption text-secondary">Quantidade</dt>
            <dd class="text-numeric-md text-primary">{{ quantity(position) }}</dd>
          </div>
          <div>
            <dt class="text-caption text-secondary">Preço médio</dt>
            <dd class="text-numeric-md text-primary">
              {{ moneyOrDash(position.averagePrice?.value) }}
            </dd>
          </div>
          <div>
            <dt class="text-caption text-secondary">Custo total</dt>
            <dd class="text-numeric-md text-primary">
              {{ moneyOrDash(position.totalCost?.value) }}
            </dd>
          </div>
          <div>
            <dt class="text-caption text-secondary">Lucro realizado</dt>
            <dd class="text-numeric-md" [class]="tone[profit.tone]">
              {{ profit.text }}
            </dd>
          </div>
          <div>
            <dt class="text-caption text-secondary">
              {{ noQuote(position) ? 'Valor de mercado (pelo custo)' : 'Valor de mercado' }}
            </dt>
            <dd class="text-numeric-md text-primary">
              <ng-container
                [ngTemplateOutlet]="marketValue"
                [ngTemplateOutletContext]="{ $implicit: position, compact: true }"
              />
            </dd>
          </div>
          <div>
            <dt class="text-caption text-secondary">Variação s/ PM</dt>
            <dd class="text-numeric-md">
              <ng-container
                [ngTemplateOutlet]="change"
                [ngTemplateOutletContext]="{ $implicit: position }"
              />
            </dd>
          </div>
        </dl>
      </li>
    </ng-template>

    <!-- Valor de mercado (B8): at cost without quote, with the small label "pelo custo" (D55; the card says it in its
         label instead); "—" without a value. Like Preço médio, Custo total and Lucro realizado, no ⓘ (D66b). -->
    <ng-template #marketValue let-row let-compact="compact">
      @let position = asPosition(row);
      @if (position.marketValue; as value) {
        {{ money(value.value) }}
        @if (noQuote(position) && !compact) {
          <span class="block text-caption text-secondary">pelo custo</span>
        }
      } @else {
        —
      }
    </ng-template>

    <!-- Variação s/ PM (B8): "sem cotação" for fixed income and crypto, without ⓘ (microcopy, 13.5). -->
    <ng-template #change let-row>
      @let position = asPosition(row);
      @if (position.unrealizedProfitPercent; as value) {
        @let change = signedPercent(value.value, 1);
        <span [class]="tone[change.tone]">{{ change.text }}</span>
        <app-derived-value-explainer [value]="value" [asset]="position.asset" />
      } @else if (noQuote(position)) {
        <span class="text-body-sm text-secondary">sem cotação</span>
      } @else {
        <span class="text-primary">—</span>
      }
    </ng-template>

    <ng-template #asset let-row>
      @let position = asPosition(row);
      <span class="flex items-center gap-3">
        <app-asset-avatar [asset]="position.asset" />
        <!-- With the 8 columns of the S1+, the badge goes below the name when the column is narrow. -->
        <span class="flex flex-wrap items-center gap-x-2 gap-y-1">
          <!-- Stocks, FIIs, ETFs and BDRs open their page (C2, C3); fixed income and crypto wait for S11. -->
          @if (hasPage(position)) {
            <a
              [routerLink]="['/ativos', position.asset.ticker]"
              class="inline-flex min-h-11 items-center text-label-md text-link hover:underline md:min-h-6"
              >{{ name(position) }}</a
            >
          } @else {
            <span class="text-label-md text-primary">{{ name(position) }}</span>
          }
          <app-badge>{{ classOf(position.asset.assetType).one }}</app-badge>
        </span>
      </span>
    </ng-template>
  `,
})
export class PortfolioDetailPage {
  private readonly service = inject(PortfoliosService);
  private readonly id = inject(ActivatedRoute).snapshot.paramMap.get('id') ?? '';
  private readonly host: HTMLElement = inject(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly errors = inject(ErrorHandler);
  private request?: Subscription;
  private timer?: ReturnType<typeof setTimeout>;
  /** No h1 while the name is unknown (U7a): after a retry, the title gets the focus when it comes. */
  private focusTitleOnLoad = false;

  protected readonly detail = signal<Detail | null>(null);
  protected readonly status = signal<'loading' | 'error' | 'not-found' | 'ready'>('loading');
  protected readonly slow = signal(false);
  protected readonly showClosed = signal(false);
  protected readonly byClass = signal(true);
  /** Open data tables of the Patrimônio and Rentabilidade cards, and their height measured with both closed (D66d). */
  protected readonly openTables = signal(0);
  protected closedHeight = 0;

  /** The market blocks (S1+), each with its own call, loading and error; loaded after the screen's calls, only with operations. */
  protected readonly evolution = remote(() => this.service.evolution(this.id));
  protected readonly performance = remote(() => this.service.performance(this.id));
  protected readonly allocation = remote(() => this.service.allocation(this.id));

  protected readonly evolutionChart = computed(() => {
    const data = this.evolution.data();
    return data ? evolutionFigure(data) : null;
  });
  protected readonly performanceChart = computed(() => {
    const data = this.performance.data();
    return data ? performanceFigure(data) : null;
  });
  /** By class (color of the class, D63 order from the API) or by sector (one color for all, "Sem setor" for null). */
  protected readonly allocationItems = computed(() => {
    const data = this.allocation.data();
    if (!data) return [];
    return this.byClass()
      ? data.byClass.map((c) => ({
          ...c,
          name: ASSET_TYPE[c.assetType].many,
          dot: ASSET_TYPE[c.assetType].dot,
        }))
      : data.bySector.map((s) => ({ ...s, name: s.sector ?? 'Sem setor', dot: 'bg-chart-1' }));
  });

  protected readonly subtitle = computed(() => {
    const detail = this.detail();
    return detail ? detailSubtitle(detail.portfolio, detail.summary) : '';
  });
  /** Open positions by class, in the order of the API: the highest market value first (D63, D64a; no sum here). */
  protected readonly groups = computed(() => {
    const open = this.detail()?.positions.filter((p) => p.status === 'OPEN') ?? [];
    return [...new Set(open.map((p) => p.asset.assetType))].map((type) => ({
      type,
      rows: open.filter((p) => p.asset.assetType === type),
    }));
  });
  protected readonly closed = computed(
    () => this.detail()?.positions.filter((p) => p.status === 'CLOSED') ?? [],
  );
  /** The closed positions by their sales (D69b): the numbers come from the API, the row only formats them. */
  protected readonly closedColumns = [
    'Qtd. vendida',
    'Preço médio',
    'Preço médio de venda',
    'Custos',
    'Lucro realizado',
  ];
  protected readonly closedRows = computed(() =>
    this.closed().map((position) => {
      const { sales } = position;
      const profit = formatSignedMoney(position.realizedProfit.value);
      const plain = (text: string) => ({ text, tone: TONE_CLASS.neutral });
      return {
        position,
        cells: [
          plain(sales ? formatQuantity(sales.quantity, position.asset.assetType) : '—'),
          plain(this.moneyOrDash(sales?.averageCost)),
          plain(this.moneyOrDash(sales?.averagePrice)),
          plain(this.moneyOrDash(sales?.costs)),
          { text: profit.text, tone: TONE_CLASS[profit.tone] },
        ],
      };
    }),
  );
  protected readonly closedCaption = computed(() => {
    const count = this.closed().length;
    if (count) return plural(count, 'posição encerrada', 'posições encerradas');
    return this.detail()?.summary.assetCount === 0 ? 'Nenhuma posição' : '';
  });

  protected readonly groupings = [
    { byClass: true, label: 'Por classe' },
    { byClass: false, label: 'Por setor' },
  ];
  protected readonly tone = TONE_CLASS;
  /** The parts under Patrimônio total and Lucro total (D68b): stacked on mobile, side by side when they fit. */
  protected readonly parts = 'flex flex-col gap-1 md:flex-row md:flex-wrap md:gap-x-4';
  protected readonly money = formatMoney;
  protected readonly percent = formatPercent;
  protected readonly date = formatDate;
  protected readonly signedMoney = formatSignedMoney;
  protected readonly signedPercent = formatSignedPercent;
  protected readonly returnCaption = returnCaption;
  protected readonly missingIndexes = missingIndexes;
  /** CDI, Ibovespa and IPCA over the same window, each with its ⓘ (B10). */
  protected readonly indexes = INDEXES;
  protected readonly plural = plural;
  protected readonly classOf = (type: AssetType) => ASSET_TYPE[type];
  protected readonly asPosition = (row: Position) => row;
  protected readonly name = (row: Position) => assetName(row.asset);
  protected readonly hasPage = (row: Position) => hasAssetPage(row.asset.assetType);
  protected readonly quantity = (row: Position) =>
    formatQuantity(row.quantity, row.asset.assetType);
  protected readonly noQuote = (row: Position) => row.unavailableReason === 'NO_QUOTE';
  /** "—" for a number the API leaves null. */
  protected readonly moneyOrDash = (value?: string) => (value ? formatMoney(value) : '—');
  /** "Ações · 39,7% da carteira" once the allocation came (B9); the class name alone until then. */
  protected readonly groupTitle = (type: AssetType) => {
    const share = this.allocation.data()?.byClass.find((c) => c.assetType === type);
    const many = ASSET_TYPE[type].many;
    return share ? `${many} · ${formatPercent(share.percent.value, 1)} da carteira` : many;
  };

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.timer);
      this.request?.unsubscribe();
    });
    this.load();
  }

  /**
   * Measured whenever a table opens with both closed, before it renders, while the stretched row still has the closed
   * height.
   */
  protected tableToggled(open: boolean, charts: HTMLElement): void {
    if (open && this.openTables() === 0) {
      this.closedHeight = (charts.firstElementChild as HTMLElement).offsetHeight;
    }
    this.openTables.update((count) => count + (open ? 1 : -1));
  }

  protected retry(): void {
    this.load();
    this.focus('#detail-loading');
    this.focusTitleOnLoad = true;
  }

  /** The three calls together: any failure shows the whole error, without the name (U7a). */
  private load(): void {
    this.status.set('loading');
    this.slow.set(false);
    this.timer = setTimeout(() => this.slow.set(true), SKELETON_DELAY_MS);
    this.request = forkJoin({
      portfolio: this.service.get(this.id),
      summary: this.service.summary(this.id),
      positions: this.service.positions(this.id),
    }).subscribe({
      next: (detail) => {
        clearTimeout(this.timer);
        this.detail.set(detail);
        this.status.set('ready');
        // The market blocks only exist with operations (frame "vazio": no market blocks).
        if (detail.portfolio.operationCount > 0) {
          for (const block of [this.evolution, this.performance, this.allocation]) block.load();
        }
        if (this.focusTitleOnLoad) this.focus('h1');
        this.focusTitleOnLoad = false;
      },
      error: (error: unknown) => {
        clearTimeout(this.timer);
        this.focusTitleOnLoad = false;
        // 404 also for another user's portfolio or a malformed id (RN02).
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
