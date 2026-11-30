import type { INestApplicationContext } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Logger as PinoLogger } from 'nestjs-pino';
import { validatedConfigModule } from '../src/config/config.module';
import { workerEnvSchema } from '../src/config/env';
import { DailyIngestion } from '../src/modules/ingestion/application/daily-ingestion.use-case';
import { IngestFiiSegments } from '../src/modules/ingestion/application/ingest-fii-segments.use-case';
import { LoadCatalog } from '../src/modules/ingestion/application/load-catalog.use-case';
import { MarketSources } from '../src/modules/ingestion/domain/ingestion-run';
import { IngestionModule } from '../src/modules/ingestion/ingestion.module';
import { LocalDate } from '../src/shared/domain/local-date';
import { LoggingModule } from '../src/shared/infrastructure/logging/logging.module';
import { PrismaModule } from '../src/shared/infrastructure/prisma/prisma.module';
import { PrismaService } from '../src/shared/infrastructure/prisma/prisma.service';
import { SystemClock } from '../src/shared/infrastructure/system-clock';
import {
  COTAHIST_SAMPLE,
  INSTRUMENTS_SAMPLE,
} from './factories/catalog-files.factory';
import {
  CVM_BALANCE_2026,
  CVM_GENERAL_2026,
  cvmCsv,
  cvmFiiZip,
  cvmLine,
} from './factories/cvm-fii-files.factory';
import { FakeMarketSources } from './fakes/ingestion-fakes';
import { truncateAllTables } from './utils/database';
import { runSqlFile } from './utils/sql-file';

const SEED = 'database/sql/inserts.sql';
const DAY = LocalDate.parse('2026-11-30');
const HGBS = '08.431.747/0001-06';
/** Saúde, a B3 sector of the seed. */
const B3_SECTOR_ID = '00000000-0000-0000-0000-000000000333';
const SEED_FII_SEGMENTS = [
  ['BTLG11', 'Logística'],
  ['HGLG11', 'Logística'],
  ['HGRU11', 'Varejo'],
  ['KNCR11', 'Papel'],
  ['KNRI11', 'Híbrido'],
  ['MXRF11', 'Papel'],
  ['VISC11', 'Shoppings'],
  ['XPML11', 'Shoppings'],
];

/** The excerpt plus a report of 10/2026 of HGBS11's fund with more than half in quotas of other FIIs. */
function withFofReport(): Buffer {
  const header = CVM_BALANCE_2026.split('\r\n')[0].split(';');
  const values = cvmLine(CVM_BALANCE_2026, HGBS, '2026-09-01').split(';');
  const set = (column: string, value: string) =>
    (values[header.indexOf(column)] = value);
  set('Data_Referencia', '2026-10-01');
  set('Total_Necessidades_Liquidez', '0');
  set('Valores_Receber', '0');
  set('Total_Investido', '1000');
  for (const credit of [
    'CRI',
    'CRI_CRA',
    'Letras_Hipotecarias',
    'LCI',
    'LCI_LCA',
    'LIG',
  ]) {
    set(credit, '');
  }
  set('FII', '600');
  const general = cvmLine(CVM_GENERAL_2026, HGBS, '2026-09-01').replace(
    '2026-09-01',
    '2026-10-01',
  );
  const lines = (text: string) => text.split('\r\n').slice(1, -1);
  return cvmFiiZip(
    2026,
    cvmCsv(CVM_GENERAL_2026, [...lines(CVM_GENERAL_2026), general]),
    cvmCsv(CVM_BALANCE_2026, [...lines(CVM_BALANCE_2026), values.join(';')]),
  );
}

/**
 * D67 against PostgreSQL (Testcontainers): the real IngestionModule (FiiSectorWriter, ops.ingestion_runs, locks,
 * bronze on disk) with the CVM download replaced by a ZIP of the real excerpt. Seed, then the B3 catalog excerpt, which
 * adds HGBS11 (a FII outside the seed, issuer without sector nor CNPJ).
 */
describe('FII segments from the CVM monthly report (integration, D67)', () => {
  let app: INestApplicationContext;
  let prisma: PrismaService;
  let sources: FakeMarketSources;
  let ingest: IngestFiiSegments;
  let raw: string;

  const issuerOf = async (ticker: string) => {
    const [row] = await prisma.$queryRaw<
      {
        segment: string | null;
        parent: string | null;
        sectorId: string | null;
        cnpj: string | null;
      }[]
    >`
      SELECT s.name AS segment, p.name AS parent, s.id::text AS "sectorId", i.cnpj
      FROM assets a JOIN issuers i ON i.id = a.issuer_id
      LEFT JOIN sectors s ON s.id = i.sector_id LEFT JOIN sectors p ON p.id = s.parent_id
      WHERE a.ticker = ${ticker}`;
    return row;
  };
  const issuersSnapshot = () =>
    prisma.$queryRaw<unknown[]>`
      SELECT id::text, xmin::text, sector_id::text, cnpj FROM issuers ORDER BY id`;
  const fofSectors = () =>
    prisma.$queryRaw<{ count: number }[]>`
      SELECT count(*)::int AS count FROM sectors s JOIN sectors p ON p.id = s.parent_id
      WHERE p.parent_id IS NULL AND p.name = 'Fundos Imobiliários' AND s.name = 'FOF'`;

  beforeAll(async () => {
    raw = mkdtempSync(join(tmpdir(), 'd67-bronze-'));
    process.env.RAW_DATA_DIR = raw;
    sources = new FakeMarketSources();
    const moduleRef = await Test.createTestingModule({
      imports: [
        validatedConfigModule(workerEnvSchema),
        LoggingModule,
        PrismaModule,
        IngestionModule,
      ],
    })
      .overrideProvider(MarketSources)
      .useValue(sources)
      .compile();
    moduleRef.useLogger(moduleRef.get(PinoLogger));
    app = await moduleRef.init();
    prisma = app.get(PrismaService);
    ingest = app.get(IngestFiiSegments);
  });

  beforeEach(async () => {
    await truncateAllTables(prisma);
    sources.answers.clear();
    sources.answers.set('cvm-fii:2026', {
      fileName: 'inf_mensal_fii_2026.zip',
      bytes: cvmFiiZip(2026),
    });
  });

  afterAll(async () => {
    await app.close();
    rmSync(raw, { recursive: true, force: true });
    delete process.env.RAW_DATA_DIR;
  });

  describe('over the seed and the catalog load', () => {
    beforeEach(async () => {
      await runSqlFile(SEED);
      await app.get(LoadCatalog).execute(INSTRUMENTS_SAMPLE, COTAHIST_SAMPLE);
    });

    it('gives the FII the catalog created its segment and CNPJ, agrees with the seed on its FIIs and records the run', async () => {
      expect(await issuerOf('HGBS11')).toEqual({
        segment: null,
        parent: null,
        sectorId: null,
        cnpj: null,
      });

      const outcome = await ingest.daily(DAY);

      expect(outcome).toMatchObject({
        source: 'CVM_FII_MONTHLY',
        status: 'SUCCEEDED',
        referenceDate: '2026-09-01',
        // Only HGBS11 changes: the seed already has the segments of its FIIs.
        rowsWritten: 1,
      });
      expect(await issuerOf('HGBS11')).toMatchObject({
        segment: 'Shoppings',
        parent: 'Fundos Imobiliários',
        cnpj: '08431747000106',
      });
      for (const [ticker, segment] of SEED_FII_SEGMENTS) {
        expect([ticker, (await issuerOf(ticker)).segment]).toEqual([
          ticker,
          segment,
        ]);
      }
      const runs = await prisma.$queryRaw<{ status: string; file: string }[]>`
        SELECT status::text, file_name AS file FROM ops.ingestion_runs WHERE source = 'CVM_FII_MONTHLY'`;
      expect(runs).toEqual([
        {
          status: 'SUCCEEDED',
          file: expect.stringMatching(/^cvm-fii\/2026\/inf_mensal_fii_2026_/),
        },
      ]);
    });

    it('runs from the daily ingestion, after the other sources', async () => {
      const { outcomes } = await app
        .get(DailyIngestion)
        .run(DAY, ['B3_IBOV', 'CVM_FII_MONTHLY']);

      expect(outcomes.map((o) => [o.source, o.status])).toEqual([
        ['B3_IBOV', 'NO_FILE'],
        ['CVM_FII_MONTHLY', 'SUCCEEDED'],
      ]);
      expect((await issuerOf('HGBS11')).segment).toBe('Shoppings');
    });

    it('is idempotent: the same file again writes no row', async () => {
      await ingest.daily(DAY);
      const before = await issuersSnapshot();

      const again = await ingest.daily(DAY);

      expect(again).toMatchObject({ status: 'SUCCEEDED', rowsWritten: 0 });
      expect(await issuersSnapshot()).toEqual(before);
    });

    it('never replaces a B3 sector', async () => {
      await prisma.$executeRaw`
        UPDATE issuers SET sector_id = ${B3_SECTOR_ID}::uuid
        WHERE id = (SELECT issuer_id FROM assets WHERE ticker = 'HGBS11')`;

      const outcome = await ingest.daily(DAY);

      expect(outcome.rowsWritten).toBe(0);
      expect((await issuerOf('HGBS11')).sectorId).toBe(B3_SECTOR_ID);
    });

    it('reclassifies when a newer report comes out, creating the segment it needs once', async () => {
      await ingest.daily(DAY);
      expect(await fofSectors()).toEqual([{ count: 0 }]);
      sources.answers.set('cvm-fii:2026', {
        fileName: 'inf_mensal_fii_2026.zip',
        bytes: withFofReport(),
      });

      const outcome = await ingest.daily(DAY);
      await ingest.daily(DAY);

      expect(outcome).toMatchObject({
        referenceDate: '2026-10-01',
        rowsWritten: 1,
      });
      expect(await issuerOf('HGBS11')).toMatchObject({
        segment: 'FOF',
        parent: 'Fundos Imobiliários',
      });
      expect(await fofSectors()).toEqual([{ count: 1 }]);
    });
  });

  describe('after a catalog load (ingest:catalog)', () => {
    const today = new SystemClock().today();
    const load = () =>
      app.get(LoadCatalog).execute(INSTRUMENTS_SAMPLE, COTAHIST_SAMPLE);

    beforeEach(() => runSqlFile(SEED));

    it('classifies the new FII from the file a run of today left in the bronze zone, without downloading', async () => {
      await ingest.daily(today);
      sources.calls.length = 0;
      await load();

      const outcome = await ingest.afterCatalogLoad(today);

      // In January the run needs the previous year too, so it downloads (afterCatalogLoad).
      expect(sources.calls.length === 0).toBe(
        today.toString().slice(5, 7) !== '01',
      );
      expect(outcome).toMatchObject({ status: 'SUCCEEDED', rowsWritten: 1 });
      expect((await issuerOf('HGBS11')).segment).toBe('Shoppings');
    });

    it('downloads when no run of today has a file', async () => {
      await load();

      const outcome = await ingest.afterCatalogLoad(today);

      expect(sources.calls.length).toBeGreaterThan(0);
      expect(outcome.status).toBe('SUCCEEDED');
      expect((await issuerOf('HGBS11')).segment).toBe('Shoppings');
    });

    it('a failure of the CVM leaves the catalog load as it is', async () => {
      await load();
      sources.answers.set('cvm-fii:2026', new TypeError('fetch failed'));
      sources.answers.set('cvm-fii:2027', new TypeError('fetch failed'));

      const outcome = await ingest.afterCatalogLoad(today);

      expect(outcome.status).toBe('FAILED');
      expect(await issuerOf('HGBS11')).toMatchObject({
        segment: null,
        cnpj: null,
      });
    });
  });

  it('without the seed, creates "Fundos Imobiliários" and the segment', async () => {
    await app.get(LoadCatalog).execute(INSTRUMENTS_SAMPLE, COTAHIST_SAMPLE);

    await ingest.daily(DAY);
    await ingest.daily(DAY);

    expect(await issuerOf('HGBS11')).toMatchObject({
      segment: 'Shoppings',
      parent: 'Fundos Imobiliários',
    });
    expect((await issuerOf('KNRI11')).segment).toBe('Híbrido');
    const parents = await prisma.$queryRaw<{ count: number }[]>`
      SELECT count(*)::int AS count FROM sectors WHERE parent_id IS NULL AND name = 'Fundos Imobiliários'`;
    expect(parents).toEqual([{ count: 1 }]);
  });
});
