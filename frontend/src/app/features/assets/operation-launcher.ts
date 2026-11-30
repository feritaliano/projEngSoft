import { DestroyRef, ErrorHandler, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { finalize } from 'rxjs';
import { AssetDto, PortfolioDto } from '../../api/models';
import { expectedFailure } from '../../shared/ui/load-error';
import { FormState } from '../operations/operation-form-page';
import { PortfoliosService } from '../portfolios/portfolios.service';

/**
 * Shown next to "Lançar operação" when the portfolios could not be read. shortcut: section 12 of claude/microcopy.md
 * has no text for it; made of the title of the List and the text of the asset page there; ask the UX for one.
 */
export const LAUNCH_FAILED = 'Não conseguimos carregar suas carteiras. Tente de novo em instantes.';

/**
 * "Lançar operação" of an asset (C1), in the catalog and on the asset page: straight to the form with the asset chosen
 * when there is one portfolio; with more, `picking` holds what the PortfolioPicker asks ("Em qual carteira lançar
 * {ativo}?"). shortcut: without portfolios the list opens, where the empty state creates the first one; ask in the
 * dialog when a frame has that state. Call it in an injection context.
 */
export function operationLauncher() {
  const portfolios = inject(PortfoliosService);
  const router = inject(Router);
  const errors = inject(ErrorHandler);
  const destroyRef = inject(DestroyRef);
  const picking = signal<{ asset: AssetDto; portfolios: PortfolioDto[] } | null>(null);
  /** The portfolios could not be read: the screen shows LAUNCH_FAILED until the next click. */
  const failed = signal(false);
  let pending = false;

  const open = (asset: AssetDto, portfolioId: string) => {
    picking.set(null);
    const state: FormState = { asset };
    router.navigate(['/carteiras', portfolioId, 'operacoes', 'nova'], { state });
  };

  return {
    picking,
    failed,
    open,
    launch(asset: AssetDto): void {
      // A double click asks once.
      if (pending) return;
      pending = true;
      failed.set(false);
      portfolios
        .list()
        .pipe(
          // An answer that comes after leaving the screen does not navigate.
          takeUntilDestroyed(destroyRef),
          finalize(() => (pending = false)),
        )
        .subscribe({
          next: (list) => {
            if (list.length > 1) picking.set({ asset, portfolios: list });
            else if (list.length) open(asset, list[0].id);
            else router.navigate(['/carteiras']);
          },
          error: (error: unknown) => {
            failed.set(true);
            if (!expectedFailure(error)) errors.handleError(error);
          },
        });
    },
  };
}
