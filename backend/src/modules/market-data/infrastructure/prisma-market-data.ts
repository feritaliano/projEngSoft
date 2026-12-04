import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import { LocalDate } from '../../../shared/domain/local-date';
import { PrismaService } from '../../../shared/infrastructure/prisma/prisma.service';
import {
  type ClosePoint,
  type IndexPoint,
  IndexValueReader,
  IndexValueWriter,
  LatestCloseDate,
  type MarketIndexCode,
  type QuotedAsset,
  QuoteReader,
  QuoteWriter,
  type QuoteRow,
} from '../domain/market-data';

/**
 * Upsert of quotes by natural key (asset, date; arquitetura 6.3) in one statement, so one transaction. A row equal to
 * the file is not updated (IS DISTINCT FROM on numeric compares values: 60.01 = 60.01000000), so loading the same file
 * again writes nothing.
 */
@Injectable()
export class PrismaQuoteWriter extends QuoteWriter {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async quotedAssets(): Promise<ReadonlyMap<string, QuotedAsset>> {
    const rows = await this.prisma.asset.findMany({
      where: {
        type: { in: ['STOCK', 'FII', 'ETF', 'BDR'] },
        ticker: { not: null },
      },
      select: { id: true, ticker: true, isin: true },
    });
    return new Map(
      rows.map((row) => [
        row.ticker as string,
        { assetId: row.id, isin: row.isin },
      ]),
    );
  }

  upsert(rows: readonly QuoteRow[]): Promise<number> {
    return this.prisma.$executeRaw`
      INSERT INTO quotes (asset_id, quote_date, open, high, low, close, volume, trades_count)
      SELECT * FROM unnest(
        ${rows.map((r) => r.assetId)}::uuid[],
        ${rows.map((r) => r.date)}::date[],
        ${rows.map((r) => r.open)}::numeric[],
        ${rows.map((r) => r.high)}::numeric[],
        ${rows.map((r) => r.low)}::numeric[],
        ${rows.map((r) => r.close)}::numeric[],
        ${rows.map((r) => r.volume)}::numeric[],
        ${rows.map((r) => r.tradesCount)}::int[]
      )
      ON CONFLICT (asset_id, quote_date) DO UPDATE SET
        open = EXCLUDED.open, high = EXCLUDED.high, low = EXCLUDED.low, close = EXCLUDED.close,
        volume = EXCLUDED.volume, trades_count = EXCLUDED.trades_count
      WHERE (quotes.open, quotes.high, quotes.low, quotes.close, quotes.volume, quotes.trades_count)
        IS DISTINCT FROM (EXCLUDED.open, EXCLUDED.high, EXCLUDED.low, EXCLUDED.close, EXCLUDED.volume, EXCLUDED.trades_count)`;
  }
}

/** Upsert of index values by (index, date); the index must exist in economic_indexes (seed, section 1.4). */
@Injectable()
export class PrismaIndexValueWriter extends IndexValueWriter {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async upsert(
    code: MarketIndexCode,
    points: readonly IndexPoint[],
  ): Promise<number> {
    const index = await this.prisma.economicIndex.findUnique({
      where: { code },
      select: { id: true },
    });
    if (!index) {
      throw new Error(
        `Index ${code} is not in economic_indexes: load the seed first`,
      );
    }
    return this.prisma.$executeRaw`
      INSERT INTO index_values (economic_index_id, reference_date, value)
      SELECT ${index.id}::uuid, v.reference_date, v.value
      FROM unnest(${points.map((p) => p.date)}::date[], ${points.map((p) => p.value)}::numeric[])
        AS v(reference_date, value)
      ON CONFLICT (economic_index_id, reference_date) DO UPDATE SET value = EXCLUDED.value
      WHERE index_values.value IS DISTINCT FROM EXCLUDED.value`;
  }
}

const isoDate = (date: Date) => date.toISOString().slice(0, 10);
const utcMidnight = (date: LocalDate) =>
  new Date(`${date.toString()}T00:00:00.000Z`);

/** One series per row (array_agg): years of daily values as Prisma rows made the portfolio screens 3 times slower (D71). */
interface Series {
  readonly dates: string[];
  readonly values: string[];
}

/** Closes by asset, one query (K7, K8). */
@Injectable()
export class PrismaQuoteReader extends QuoteReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async closesUntil(
    assetIds: readonly string[],
    until: LocalDate,
    since?: LocalDate,
  ): Promise<ReadonlyMap<string, readonly ClosePoint[]>> {
    if (assetIds.length === 0) {
      return new Map();
    }
    const rows = await this.prisma.$queryRaw<(Series & { assetId: string })[]>`
      SELECT asset_id AS "assetId",
        array_agg(to_char(quote_date, 'YYYY-MM-DD') ORDER BY quote_date) AS dates,
        array_agg(trim_scale(close)::text ORDER BY quote_date) AS values
      FROM (SELECT DISTINCT unnest(${assetIds}::uuid[]) AS asset_id) a
      CROSS JOIN LATERAL (
        SELECT coalesce(max(quote_date), '-infinity') AS first_date FROM quotes q
        WHERE q.asset_id = a.asset_id AND q.quote_date <= ${since?.toString() ?? null}::date
      ) f
      JOIN quotes USING (asset_id)
      WHERE quote_date BETWEEN first_date AND ${until.toString()}::date
      GROUP BY asset_id`;
    return new Map(
      rows.map(({ assetId, dates, values }) => [
        assetId,
        dates.map((date, i) => ({ date, close: values[i] })),
      ]),
    );
  }
}

/** Index values by code, one query (K7, K8). */
@Injectable()
export class PrismaIndexValueReader extends IndexValueReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async valuesUntil(
    code: MarketIndexCode,
    until: LocalDate,
  ): Promise<readonly IndexPoint[]> {
    const [series] = await this.prisma.$queryRaw<[Series?]>`
      SELECT array_agg(to_char(reference_date, 'YYYY-MM-DD') ORDER BY reference_date) AS dates,
        array_agg(trim_scale(value)::text ORDER BY reference_date) AS values
      FROM index_values JOIN economic_indexes e ON e.id = economic_index_id
      WHERE e.code = ${code} AND reference_date <= ${until.toString()}::date
      GROUP BY e.id`;
    return (
      series?.dates.map((date, i) => ({ date, value: series.values[i] })) ?? []
    );
  }
}

/** The last trading day with a close in quotes (K7, K8). */
@Injectable()
export class PrismaLatestCloseDate extends LatestCloseDate {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  get(): Promise<LocalDate | null> {
    return this.latest({});
  }

  before(date: LocalDate): Promise<LocalDate | null> {
    return this.latest({ quoteDate: { lt: utcMidnight(date) } });
  }

  /** findFirst + ORDER BY desc, not aggregate _max: Prisma wraps _max in a subquery with OFFSET that defeats
   * PostgreSQL's min/max optimization, so only this form uses quotes_quote_date_idx (a backward index scan). */
  private async latest(
    where: Prisma.QuoteWhereInput,
  ): Promise<LocalDate | null> {
    const row = await this.prisma.quote.findFirst({
      where,
      select: { quoteDate: true },
      orderBy: { quoteDate: 'desc' },
    });
    return row ? LocalDate.parse(isoDate(row.quoteDate)) : null;
  }
}
