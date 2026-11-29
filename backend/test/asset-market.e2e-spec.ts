import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import request from 'supertest';
import { Decimal } from '../src/shared/domain/decimal';
import { PrismaService } from '../src/shared/infrastructure/prisma/prisma.service';
import { createIssuer, createListedAsset } from './factories/catalog.factory';
import { createApiApp } from './utils/api-app';
import { truncateAllTables } from './utils/database';
import { signUp, TestSession } from './utils/session';
import { runSqlFile } from './utils/sql-file';

// The expected numbers depend on the seed of BD-4 (database/sql/inserts.sql): PETR4 closes from 02/01/2025 to
// 12/11/2026 (466 trading days), the last trading day loaded, and IPCA published up to 10/2026. They come from a
// separate script that parses inserts.sql and shares no code with the backend; the CDI, Ibovespa and IPCA of the
// 12 months are the same as those of the 12 months of "Dividendos" in portfolio-market.e2e-spec.ts (same window).
const CLOSE_DATE = '2026-11-12';
const MARKET_DATA = { source: 'B3_COTAHIST', closeDate: CLOSE_DATE };
const PERIODS = ['P1M', 'P6M', 'P1Y', 'P2Y', 'P5Y'];

interface DerivedValueBody {
  value: string;
  formulaCode: string;
  inputs: { name: string; value: string; referenceDate: string }[];
}

interface ComparisonBody {
  from: string;
  to: string;
  value: DerivedValueBody;
  cdi: DerivedValueBody | null;
  ibov: DerivedValueBody | null;
  ipca: DerivedValueBody | null;
}

interface QuotesBody {
  lastClose: { value: string; date: string; source: string } | null;
  dayChangePercent: DerivedValueBody | null;
  unavailableReason?: string;
  period: string;
  series: { date: string; close: string }[];
  marketData: typeof MARKET_DATA;
}

interface PerformanceBody {
  periods: {
    period: string;
    comparison: ComparisonBody | null;
    unavailableReason?: string;
  }[];
  period: string;
  series: {
    date: string;
    value: string;
    cdi: string | null;
    ibov: string | null;
    ipca: string | null;
  }[];
  unavailableReason?: string;
  marketData: typeof MARKET_DATA;
}

const round = (value: string | null | undefined) =>
  value == null ? value : new Decimal(value).toFixed(6);
const inputsOf = (value: DerivedValueBody | null | undefined) =>
  value?.inputs.map((input) => [input.name, input.value, input.referenceDate]);

describe('Asset page with market data over the seed (E2E, K8: C2, C3, D64)', () => {
  let app: NestFastifyApplication;
  let ana: TestSession;
  const http = () => request(app.getHttpServer());

  async function get<T>(path: string): Promise<T> {
    const response = await http()
      .get(`/api/v1/assets/${path}`)
      .set('Authorization', ana.bearer)
      .expect(200);
    // JSON, never a file to download (D59b).
    expect(response.headers['content-type']).toBe(
      'application/json; charset=utf-8',
    );
    expect(response.headers['content-disposition']).toBeUndefined();
    return response.body as T;
  }

  beforeAll(async () => {
    app = await createApiApp();
    const prisma = app.get(PrismaService);
    await truncateAllTables(prisma);
    await runSqlFile('database/sql/inserts.sql');
    // A catalog asset outside the seed: active, never quoted.
    const issuer = await createIssuer(prisma, { name: 'Sem Pregão S.A.' });
    await createListedAsset(prisma, { ticker: 'SEMP3', issuerId: issuer.id });
    ana = await signUp(app, 'ana@example.com');
  });

  afterAll(async () => {
    await app.close();
  });

  it('gives the last close of PETR4, its day change and the closes of the year (C2)', async () => {
    const quotes = await get<QuotesBody>('petr4/quotes');

    expect(quotes.lastClose).toEqual({
      value: '44.7',
      date: CLOSE_DATE,
      source: 'B3_COTAHIST',
    });
    // (44.70 − 43.55) ÷ 43.55 × 100
    expect(quotes.dayChangePercent?.formulaCode).toBe(
      'ASSET_DAY_CHANGE_PERCENT',
    );
    expect(round(quotes.dayChangePercent?.value)).toBe('2.640643');
    expect(inputsOf(quotes.dayChangePercent)).toEqual([
      ['lastClose', '44.7', CLOSE_DATE],
      ['previousClose', '43.55', '2026-11-11'],
    ]);
    expect(quotes.unavailableReason).toBeUndefined();
    // Default window P1Y: the closes from 12/11/2025 to 12/11/2026.
    expect(quotes.period).toBe('P1Y');
    expect(quotes.series).toHaveLength(248);
    expect(quotes.series[0]).toEqual({ date: '2025-11-12', close: '32.35' });
    expect(quotes.series.at(-1)).toEqual({ date: CLOSE_DATE, close: '44.7' });
    expect(quotes.marketData).toEqual(MARKET_DATA);
  });

  it.each(['P2Y', 'MAX'])(
    'starts %s at the first close of the seed history',
    async (period) => {
      const quotes = await get<QuotesBody>(`PETR4/quotes?period=${period}`);

      expect(quotes.period).toBe(period);
      expect(quotes.series).toHaveLength(466);
      expect(quotes.series[0]).toEqual({ date: '2025-01-02', close: '36.77' });
    },
  );

  it('compares the return of PETR4 with CDI, Ibovespa and IPCA by window (C3)', async () => {
    const performance = await get<PerformanceBody>('PETR4/performance');
    const window = (period: string) =>
      performance.periods.find((entry) => entry.period === period)!;

    expect(performance.periods.map((entry) => entry.period)).toEqual(PERIODS);
    expect(performance.marketData).toEqual(MARKET_DATA);
    expect(performance.unavailableReason).toBeUndefined();

    const year = window('P1Y').comparison!;
    expect([year.from, year.to]).toEqual(['2025-11-12', CLOSE_DATE]);
    // (44.70 ÷ 32.35 − 1) × 100
    expect(year.value.formulaCode).toBe('ASSET_RETURN');
    expect(round(year.value.value)).toBe('38.176198');
    expect(inputsOf(year.value)).toEqual([
      ['startClose', '32.35', '2025-11-12'],
      ['endClose', '44.7', CLOSE_DATE],
    ]);
    expect(round(year.cdi?.value)).toBe('14.209049');
    expect(round(year.ibov?.value)).toBe('8.685630');
    expect(round(year.ipca?.value)).toBe('4.440368');

    // 12/10/2026 was a holiday: the month starts at the close of 09/10 (56.00); no whole IPCA month inside it.
    const month = window('P1M').comparison!;
    expect(round(month.value.value)).toBe('-20.178571');
    expect(inputsOf(month.value)?.[0]).toEqual([
      'startClose',
      '56',
      '2026-10-09',
    ]);
    expect(round(month.cdi?.value)).toBe('1.071982');
    expect(round(month.ibov?.value)).toBe('-18.052877');
    expect(month.ipca).toBeNull();

    expect(round(window('P6M').comparison?.value.value)).toBe('-2.145359');
    expect(round(window('P6M').comparison?.ipca?.value)).toBe('0.869653');

    for (const period of ['P2Y', 'P5Y']) {
      expect(window(period)).toEqual({
        period,
        comparison: null,
        unavailableReason: 'SHORT_HISTORY',
      });
    }
  });

  it('charts the year: every close after 12/11/2025, cumulative, ending at the numbers of the table (C3)', async () => {
    const { period, series } = await get<PerformanceBody>(
      'PETR4/performance?period=P1Y',
    );

    expect(period).toBe('P1Y');
    expect(series).toHaveLength(247);
    expect(series[0].date).toBe('2025-11-13');
    const last = series.at(-1)!;
    expect([
      last.date,
      round(last.value),
      round(last.cdi),
      round(last.ibov),
      round(last.ipca),
    ]).toEqual([CLOSE_DATE, '38.176198', '14.209049', '8.685630', '4.440368']);
  });

  it('answers NO_QUOTE with empty series for a catalog asset never quoted', async () => {
    const quotes = await get<QuotesBody>('SEMP3/quotes');
    const performance = await get<PerformanceBody>('SEMP3/performance');

    expect(quotes).toEqual({
      lastClose: null,
      dayChangePercent: null,
      unavailableReason: 'NO_QUOTE',
      period: 'P1Y',
      series: [],
      marketData: MARKET_DATA,
    });
    expect(performance).toEqual({
      periods: PERIODS.map((entry) => ({
        period: entry,
        comparison: null,
        unavailableReason: 'NO_QUOTE',
      })),
      period: 'P1Y',
      series: [],
      unavailableReason: 'NO_QUOTE',
      marketData: MARKET_DATA,
    });
  });

  it('answers NO_QUOTE for crypto, which has no closes until S11 (D55)', async () => {
    const quotes = await get<QuotesBody>('BTC/quotes');

    expect(quotes.unavailableReason).toBe('NO_QUOTE');
    expect(quotes.series).toEqual([]);
  });

  it.each(['quotes', 'performance'])(
    'answers 404 on %s for an inactive asset or a ticker outside the catalog',
    async (route) => {
      for (const ticker of ['ELET3', 'XXXX3']) {
        const response = await http()
          .get(`/api/v1/assets/${ticker}/${route}`)
          .set('Authorization', ana.bearer)
          .expect(404);
        expect(response.body).toMatchObject({ detail: 'Asset not found.' });
      }
    },
  );
});
