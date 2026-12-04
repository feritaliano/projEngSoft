import { InvalidValueError } from '../../../shared/domain/domain-error';
import type { PortfolioId } from '../../portfolios/domain/portfolio';
import type { OperationWrites } from '../domain/operation-store';

/** D72: the history of every asset of the user is in memory while the portfolios are valued. */
export const MAX_ASSETS_PER_USER = 300;

/**
 * Called after a write that put an operation in this asset, in its transaction: the error undoes it. Only the first
 * operation of an asset can exceed the limit, so the assets already held stay usable.
 */
export async function ensureAssetLimit(
  tx: OperationWrites,
  portfolioId: PortfolioId,
  assetId: string,
): Promise<void> {
  if (
    (await tx.countUserAssets(portfolioId)) > MAX_ASSETS_PER_USER &&
    (await tx.timelineOf(portfolioId, assetId)).items.length === 1
  ) {
    throw new InvalidValueError(
      'assetId',
      'TOO_LARGE',
      `exceeds the limit of ${MAX_ASSETS_PER_USER} assets per account`,
      { max: MAX_ASSETS_PER_USER },
    );
  }
}
