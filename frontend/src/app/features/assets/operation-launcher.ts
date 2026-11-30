import { ErrorHandler, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AssetDto, PortfolioDto } from '../../api/models';
import { expectedFailure } from '../../shared/ui/load-error';
import { FormState } from '../operations/operation-form-page';
import { PortfoliosService } from '../portfolios/portfolios.service';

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
  const picking = signal<{ asset: AssetDto; portfolios: PortfolioDto[] } | null>(null);

  const open = (asset: AssetDto, portfolioId: string) => {
    picking.set(null);
    const state: FormState = { asset };
    router.navigate(['/carteiras', portfolioId, 'operacoes', 'nova'], { state });
  };

  return {
    picking,
    open,
    launch(asset: AssetDto): void {
      portfolios.list().subscribe({
        next: (list) => {
          if (list.length > 1) picking.set({ asset, portfolios: list });
          else if (list.length) open(asset, list[0].id);
          else router.navigate(['/carteiras']);
        },
        // shortcut: a 5xx or no network shows nothing here but the shell banner; add a notice when the microcopy has
        // one (as in the catalog since W4b).
        error: (error: unknown) => {
          if (!expectedFailure(error)) errors.handleError(error);
        },
      });
    },
  };
}
