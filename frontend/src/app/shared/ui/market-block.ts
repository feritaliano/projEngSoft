import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ErrorHandler,
  Signal,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { Observable, Subscription } from 'rxjs';
import { Button } from './button';
import { SKELETON_DELAY_MS, expectedFailure } from './load-error';

export type RemoteStatus = 'loading' | 'error' | 'ready';

export interface Remote<T> {
  readonly status: Signal<RemoteStatus>;
  /** The answer took longer than 300 ms: the skeleton shows (U7a). */
  readonly slow: Signal<boolean>;
  readonly data: Signal<T | null>;
  /** Calls again; the previous call is dropped. */
  load(): void;
}

/**
 * One call of a screen with its own state, for the blocks of the S1+ (handoff, "Erro de um bloco de mercado"): a
 * failure shows only in its block and "Tentar de novo" redoes only that call. As every screen (U7a), an unexpected
 * failure also goes to the ErrorHandler. Call it in an injection context.
 */
export function remote<T>(source: () => Observable<T>): Remote<T> {
  const errors = inject(ErrorHandler);
  const status = signal<RemoteStatus>('loading');
  const slow = signal(false);
  const data = signal<T | null>(null);
  let request: Subscription | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = () => {
    clearTimeout(timer);
    request?.unsubscribe();
  };
  inject(DestroyRef).onDestroy(stop);
  return {
    status,
    slow,
    data,
    load() {
      stop();
      status.set('loading');
      slow.set(false);
      timer = setTimeout(() => slow.set(true), SKELETON_DELAY_MS);
      request = source().subscribe({
        next: (value) => {
          clearTimeout(timer);
          data.set(value);
          status.set('ready');
        },
        error: (error: unknown) => {
          clearTimeout(timer);
          status.set('error');
          if (!expectedFailure(error)) errors.handleError(error);
        },
      });
    },
  };
}

/**
 * Card of a market block of the Detail (Patrimônio, Rentabilidade acumulada, Alocação): the title always shows; while
 * loading, a skeleton after 300 ms with the text of the block; on error, the text and "Tentar de novo" inside the card
 * (microcopy, section 12). The content is projected and only shows when ready. The title sits in a polite live region,
 * so a switch that renames the block ("Alocação por setor") is read (handoff, "Controles de alternância").
 */
@Component({
  selector: 'app-market-block',
  imports: [Button],
  changeDetection: ChangeDetectionStrategy.OnPush,
  // min-w-0: as a grid or flex item the block would grow to the width of an open data table; it scrolls inside instead.
  host: {
    class: 'flex min-w-0 flex-col gap-4 rounded-lg border border-default bg-surface p-4 md:p-5',
  },
  template: `
    <div class="flex flex-col gap-3 md:flex-row md:items-start">
      <div class="flex flex-1 flex-col gap-1" aria-live="polite">
        <h2 class="text-heading-sm text-primary">{{ heading() }}</h2>
      </div>
      <ng-content select="[blockActions]" />
    </div>
    @switch (status()) {
      @case ('loading') {
        <div aria-busy="true" class="flex flex-col gap-3">
          @if (slow()) {
            <div class="h-50 rounded-md bg-subtle md:h-64" aria-hidden="true"></div>
            <p class="text-caption text-secondary">{{ loadingText() }}</p>
          }
        </div>
      }
      @case ('error') {
        <div role="alert" class="flex flex-col items-start gap-2">
          <p class="text-label-md text-primary">{{ errorHeading() }}</p>
          <p class="text-body-sm text-secondary">{{ errorText() }}</p>
          <button appButton variant="secondary" type="button" (click)="retry.emit()">
            Tentar de novo
          </button>
        </div>
      }
      @default {
        <ng-content />
      }
    }
  `,
})
export class MarketBlock {
  readonly heading = input.required<string>();
  readonly status = input.required<RemoteStatus>();
  readonly slow = input(false);
  readonly loadingText = input.required<string>();
  readonly errorHeading = input.required<string>();
  readonly errorText = input.required<string>();
  readonly retry = output();
}
