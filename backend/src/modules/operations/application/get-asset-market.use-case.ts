import { Injectable } from '@nestjs/common';
import { Clock } from '../../../shared/domain/clock';
import {
  IndexValueReader,
  LatestCloseDate,
  MarketDataRef,
  MarketPeriod,
  QuoteReader,
} from '../../market-data/domain/market-data';
import { GetAsset } from '../../reference-data/application/get-asset.use-case';
import {
  AssetPerformance,
  assetPerformance,
  AssetQuotes,
  assetQuotes,
} from '../domain/asset-returns';
import { indexesUntil } from './portfolio-valuation';

/**
 * C2 and C3 of an active asset by ticker (D64), from its closes up to the last close date of the market and the indexes,
 * read through the market-data ports. Market data, not user data, but only for authenticated users (D59); never a file
 * (D59b). An unknown or inactive ticker, or fixed income (no ticker), is AssetNotFoundError; crypto has no closes until
 * S11.
 */
@Injectable()
export class GetAssetMarket {
  constructor(
    private readonly assets: GetAsset,
    private readonly quotes: QuoteReader,
    private readonly indexes: IndexValueReader,
    private readonly latestClose: LatestCloseDate,
    private readonly clock: Clock,
  ) {}

  async quotesOf(
    ticker: string,
    period: MarketPeriod,
  ): Promise<AssetQuotes & { marketData: MarketDataRef }> {
    const { closes, closeDate } = await this.closesOf(ticker);
    return {
      ...assetQuotes(closes, closeDate, period, this.clock.today()),
      marketData: { source: 'B3_COTAHIST', closeDate },
    };
  }

  async performanceOf(
    ticker: string,
    period: MarketPeriod,
  ): Promise<AssetPerformance & { marketData: MarketDataRef }> {
    const { closes, closeDate, until } = await this.closesOf(ticker);
    const indexes =
      until && closes.length > 0
        ? await indexesUntil(this.indexes, until)
        : { cdi: [], ipca: [], ibov: [] };
    return {
      ...assetPerformance(
        closes,
        indexes,
        closeDate,
        period,
        this.clock.today(),
      ),
      marketData: { source: 'B3_COTAHIST', closeDate },
    };
  }

  private async closesOf(ticker: string) {
    const [asset, until] = await Promise.all([
      this.assets.execute(ticker),
      this.latestClose.get(),
    ]);
    const closes = until
      ? ((await this.quotes.closesUntil([asset.id], until)).get(asset.id) ?? [])
      : [];
    return { closes, closeDate: until?.toString() ?? null, until };
  }
}
