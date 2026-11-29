import { Clock } from '../../../shared/domain/clock';
import { LocalDate } from '../../../shared/domain/local-date';
import type { MarketIndexCode } from '../../market-data/domain/market-data';
import type { GetAsset } from '../../reference-data/application/get-asset.use-case';
import {
  AssetNotFoundError,
  type AssetSummary,
} from '../../reference-data/domain/catalog';
import { GetAssetMarket } from './get-asset-market.use-case';

const PETR4: AssetSummary = {
  id: '6b0d3a52-1f5e-4f0a-9d7c-3e2b8a1c4d91',
  ticker: 'PETR4',
  assetType: 'STOCK',
  displayName: 'PETR4',
  issuer: 'Petrobras',
  sector: null,
};
const BITCOIN: AssetSummary = {
  ...PETR4,
  id: '6b0d3a52-1f5e-4f0a-9d7c-3e2b8a1c4d92',
  ticker: 'BTC',
  assetType: 'CRYPTO',
  displayName: 'Bitcoin',
};

class FixedClock extends Clock {
  now(): Date {
    return new Date('2026-11-29T15:00:00Z');
  }
}

function setup(closeDate: string | null) {
  const assets = {
    execute: jest.fn((ticker: string) => {
      const asset = [PETR4, BITCOIN].find((a) => a.ticker === ticker);
      return asset
        ? Promise.resolve(asset)
        : Promise.reject(new AssetNotFoundError());
    }),
  };
  const quotes = {
    closesUntil: jest.fn((ids: readonly string[], until: LocalDate) =>
      Promise.resolve(
        new Map(
          ids
            .filter((id) => id === PETR4.id)
            .map((id) => [
              id,
              [
                { date: '2026-11-11', close: '32.00' },
                { date: '2026-11-12', close: '32.80' },
              ].filter((close) => close.date <= until.toString()),
            ]),
        ),
      ),
    ),
  };
  const indexes = {
    valuesUntil: jest.fn((code: MarketIndexCode, _until: LocalDate) =>
      Promise.resolve(
        code === 'IBOV'
          ? [
              { date: '2026-11-11', value: '100000' },
              { date: '2026-11-12', value: '101000' },
            ]
          : [],
      ),
    ),
  };
  const latestClose = {
    get: () =>
      Promise.resolve(closeDate === null ? null : LocalDate.parse(closeDate)),
    before: () => Promise.resolve(null),
  };
  const useCase = new GetAssetMarket(
    assets as unknown as GetAsset,
    quotes,
    indexes,
    latestClose,
    new FixedClock(),
  );
  return { useCase, quotes, indexes };
}

describe('GetAssetMarket (C2, C3, D64)', () => {
  it('reads the closes of the asset up to the last close date of the market, dated by it (D27)', async () => {
    const { useCase, quotes } = setup('2026-11-12');

    const result = await useCase.quotesOf('PETR4', 'P1M');

    expect(quotes.closesUntil).toHaveBeenCalledWith(
      [PETR4.id],
      LocalDate.parse('2026-11-12'),
    );
    expect(result.lastClose?.value).toBe('32.80');
    expect(result.dayChangePercent?.value).toBe('2.5');
    // asOf: today in São Paulo (D54).
    expect(result.dayChangePercent?.asOf).toBe('2026-11-29');
    expect(result.marketData).toEqual({
      source: 'B3_COTAHIST',
      closeDate: '2026-11-12',
    });
  });

  it('compares with the indexes read up to the last close date', async () => {
    const { useCase, indexes } = setup('2026-11-12');

    const result = await useCase.performanceOf('PETR4', 'P1M');

    const until = LocalDate.parse('2026-11-12');
    expect(indexes.valuesUntil).toHaveBeenCalledTimes(3);
    for (const code of ['CDI', 'IPCA', 'IBOV']) {
      expect(indexes.valuesUntil).toHaveBeenCalledWith(code, until);
    }
    expect(result.series.map((point) => [point.date, point.ibov])).toEqual([
      ['2026-11-12', '1'],
    ]);
  });

  it('answers NO_QUOTE for crypto (no closes until S11, D55) without reading the indexes', async () => {
    const { useCase, indexes } = setup('2026-11-12');

    const quotes = await useCase.quotesOf('BTC', 'P1Y');
    const performance = await useCase.performanceOf('BTC', 'P1Y');

    expect(quotes).toMatchObject({
      lastClose: null,
      unavailableReason: 'NO_QUOTE',
      series: [],
    });
    expect(performance).toMatchObject({
      unavailableReason: 'NO_QUOTE',
      series: [],
    });
    expect(indexes.valuesUntil).not.toHaveBeenCalled();
  });

  it('answers NO_QUOTE with a null close date before any quote is loaded', async () => {
    const { useCase, quotes } = setup(null);

    const result = await useCase.performanceOf('PETR4', 'P1Y');

    expect(result.unavailableReason).toBe('NO_QUOTE');
    expect(result.marketData).toEqual({
      source: 'B3_COTAHIST',
      closeDate: null,
    });
    expect(quotes.closesUntil).not.toHaveBeenCalled();
  });

  it('propagates AssetNotFoundError for a ticker outside the catalog without reading quotes', async () => {
    const { useCase, quotes } = setup('2026-11-12');

    await expect(useCase.quotesOf('XXXX3', 'P1Y')).rejects.toBeInstanceOf(
      AssetNotFoundError,
    );
    expect(quotes.closesUntil).not.toHaveBeenCalled();
  });
});
