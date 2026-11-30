import { Logger } from '@nestjs/common';
import { readFileSync } from 'node:fs';
import {
  CDI_TEXT,
  COTAHIST_DAILY_TXT,
  cotahistLine,
  IBOV_TEXT,
  IPCA_TEXT,
} from '../../../../test/factories/market-files.factory';
import { cvmFiiZip } from '../../../../test/factories/cvm-fii-files.factory';
import {
  closeOn,
  cotahistOf,
  download,
  EXCERPT_CATALOG,
  FakeMarketSources,
  FakeSourceLocks,
  InMemoryFiiSectorWriter,
  InMemoryIndexValueWriter,
  InMemoryIngestionRuns,
  InMemoryLatestCloseDate,
  InMemoryQuoteWriter,
  InMemoryRawFiles,
} from '../../../../test/fakes/ingestion-fakes';
import { LocalDate } from '../../../shared/domain/local-date';
import type { QuotedAsset } from '../../market-data/domain/market-data';
import {
  DailyIngestion,
  QUOTES_CATCH_UP_MAX_DAYS,
} from './daily-ingestion.use-case';
import { weekdaysBetween } from '../domain/business-days';
import { IngestFiiSegments } from './ingest-fii-segments.use-case';
import { IngestIndexes } from './ingest-indexes.use-case';
import { IngestQuotes } from './ingest-quotes.use-case';
import { IngestionRunner, type RunOutcome } from './ingestion-runner';
import { LoadQuotes, QUOTES_BATCH_SIZE } from './load-quotes.use-case';

const day = (iso: string) => LocalDate.parse(iso);
const COTAHIST_TEXT = readFileSync(COTAHIST_DAILY_TXT, 'latin1');

describe('K6 ingestion use cases (fakes, no database)', () => {
  let sources: FakeMarketSources;
  let raw: InMemoryRawFiles;
  let runs: InMemoryIngestionRuns;
  let quoteWriter: InMemoryQuoteWriter;
  let indexWriter: InMemoryIndexValueWriter;
  let locks: FakeSourceLocks;
  let quotes: IngestQuotes;
  let indexes: IngestIndexes;
  let fiiSegments: IngestFiiSegments;
  let daily: DailyIngestion;

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation();
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    // The summary of the FII segments (D67).
    jest.spyOn(Logger.prototype, 'log').mockImplementation();
    sources = new FakeMarketSources();
    raw = new InMemoryRawFiles();
    runs = new InMemoryIngestionRuns();
    quoteWriter = new InMemoryQuoteWriter(EXCERPT_CATALOG);
    indexWriter = new InMemoryIndexValueWriter();
    locks = new FakeSourceLocks();
    const runner = new IngestionRunner(locks, runs);
    quotes = new IngestQuotes(
      runner,
      sources,
      raw,
      new LoadQuotes(quoteWriter),
    );
    indexes = new IngestIndexes(runner, sources, raw, indexWriter);
    fiiSegments = new IngestFiiSegments(
      runner,
      sources,
      raw,
      new InMemoryFiiSectorWriter(),
      runs,
    );
    daily = new DailyIngestion(
      quotes,
      indexes,
      runs,
      new InMemoryLatestCloseDate(quoteWriter),
      fiiSegments,
    );
    sources.answers.set(
      'cotahist:2026-11-25',
      download('COTAHIST_D25112026.ZIP', COTAHIST_TEXT),
    );
    sources.answers.set('ibov:2026', download('IBOV_2026.csv', IBOV_TEXT));
    sources.answers.set('sgs:CDI', download('cdi.json', CDI_TEXT, 'utf8'));
    sources.answers.set('sgs:IPCA', download('ipca.json', IPCA_TEXT, 'utf8'));
    sources.answers.set('cvm-fii:2026', {
      fileName: 'inf_mensal_fii_2026.zip',
      bytes: cvmFiiZip(2026),
    });
  });

  afterEach(() => jest.restoreAllMocks());

  describe('IngestQuotes', () => {
    it('downloads the daily COTAHIST to the bronze zone and loads it', async () => {
      const { outcome, report } = await quotes.forDay(day('2026-11-25'));

      expect(outcome).toMatchObject({
        status: 'SUCCEEDED',
        referenceDate: '2026-11-25',
        rowsWritten: 4,
      });
      expect(outcome.file).toMatch(
        /^b3-cotahist\/2026\/COTAHIST_D25112026\.ZIP_[0-9a-f]{64}$/,
      );
      expect(report?.outsideCatalog).toBe(2);
    });

    it('does not load the same daily file twice', async () => {
      await quotes.forDay(day('2026-11-25'));
      const { outcome, report } = await quotes.forDay(day('2026-11-25'));

      expect(outcome).toMatchObject({
        status: 'SUCCEEDED',
        alreadyLoaded: true,
        rowsRead: 0,
      });
      expect(report).toBeUndefined();
    });

    it('ends as NO_FILE when the file is not published (holiday or not yet)', async () => {
      const { outcome } = await quotes.forDay(day('2026-11-20'));

      expect(outcome).toMatchObject({
        status: 'NO_FILE',
        referenceDate: '2026-11-20',
      });
    });

    it('fails a daily file whose header is of another day', async () => {
      sources.answers.set(
        'cotahist:2026-11-24',
        download('COTAHIST_D24112026.ZIP', COTAHIST_TEXT),
      );

      const { outcome } = await quotes.forDay(day('2026-11-24'));

      expect(outcome.error).toBe(
        'The COTAHIST of 2026-11-24 has the header of 2026-11-25',
      );
    });

    it('reprocesses a period one weekday at a time', async () => {
      const results = await quotes.forPeriod(
        day('2026-11-20'),
        day('2026-11-25'),
      );

      expect(
        results.map((r) => [r.outcome.status, r.outcome.referenceDate]),
      ).toEqual([
        ['NO_FILE', '2026-11-20'],
        ['NO_FILE', '2026-11-23'],
        ['NO_FILE', '2026-11-24'],
        ['SUCCEEDED', '2026-11-25'],
      ]);
    });

    it('loads a local file, again on every call (reprocess), with the last quote date', async () => {
      raw.addLocal('/data/COTAHIST_A2026.TXT', COTAHIST_TEXT);

      await quotes.fromFile('/data/COTAHIST_A2026.TXT');
      const { outcome } = await quotes.fromFile('/data/COTAHIST_A2026.TXT');

      expect(outcome).toMatchObject({
        status: 'SUCCEEDED',
        alreadyLoaded: false,
        rowsRead: 6,
        rowsWritten: 0,
      });
      expect(outcome.referenceDate).toBe('2026-11-25');
    });

    it('fails a local file without catalog quotes', async () => {
      const [header, ...rest] = COTAHIST_TEXT.split('\n');
      raw.addLocal(
        '/data/empty.TXT',
        [header, rest.find((l) => l.startsWith('99'))].join('\n'),
      );

      const { outcome } = await quotes.fromFile('/data/empty.TXT');

      expect(outcome.error).toBe(
        'The COTAHIST has no quote of a catalog asset in the cash market',
      );
    });

    it('a failure in the second batch is FAILED with the first batch kept; the next run writes only the rest', async () => {
      // QUOTES_BATCH_SIZE + 1 quotes of 25/11 for as many catalog assets.
      const [header, ...rest] = COTAHIST_TEXT.split('\n');
      const trailer = rest.find((l) => l.startsWith('99'))!;
      const petr4 = cotahistLine('PETR4');
      const catalog: Record<string, QuotedAsset> = {};
      const lines = Array.from({ length: QUOTES_BATCH_SIZE + 1 }, (_, i) => {
        const ticker = `T${String(i).padStart(4, '0')}3`;
        catalog[ticker] = { assetId: ticker, isin: 'BRPETRACNPR6' };
        return `${petr4.slice(0, 12)}${ticker.padEnd(12)}${petr4.slice(24)}`;
      });
      const writer = new InMemoryQuoteWriter(catalog);
      const upsert = writer.upsert.bind(writer);
      jest
        .spyOn(writer, 'upsert')
        .mockImplementationOnce(upsert)
        .mockRejectedValueOnce(new Error('connection lost'));
      const big = new IngestQuotes(
        new IngestionRunner(new FakeSourceLocks(), runs),
        sources,
        raw,
        new LoadQuotes(writer),
      );
      sources.answers.set(
        'cotahist:2026-11-25',
        download(
          'COTAHIST_D25112026.ZIP',
          [header, ...lines, trailer].join('\n'),
        ),
      );

      const failed = await big.forDay(day('2026-11-25'));

      expect(failed.outcome).toMatchObject({
        status: 'FAILED',
        error: 'connection lost',
      });
      expect(writer.rows.size).toBe(QUOTES_BATCH_SIZE);

      const retried = await big.forDay(day('2026-11-25'));

      expect(retried.outcome).toMatchObject({
        status: 'SUCCEEDED',
        alreadyLoaded: false,
        rowsWritten: 1,
      });
    });
  });

  describe('IngestIndexes', () => {
    it('loads the SGS values of the period, with the last date of the data', async () => {
      const cdi = await indexes.sgs(
        'CDI',
        day('2026-11-01'),
        day('2026-11-27'),
      );
      const ipca = await indexes.sgs(
        'IPCA',
        day('2026-01-01'),
        day('2026-11-27'),
      );

      expect(cdi).toMatchObject({
        status: 'SUCCEEDED',
        rowsWritten: 4,
        referenceDate: '2026-11-26',
      });
      expect(cdi.file).toMatch(/^bcb-sgs\/2026\//);
      expect(ipca).toMatchObject({
        status: 'SUCCEEDED',
        rowsWritten: 3,
        referenceDate: '2026-10-01',
      });
      expect(indexWriter.values.get('IPCA|2026-08-01')).toBe('-0.32');
      expect(sources.calls).toContain('sgs:CDI:2026-11-01:2026-11-27');
    });

    it('ends as NO_FILE when the SGS has no value in the period (404)', async () => {
      sources.answers.delete('sgs:CDI');

      expect(
        await indexes.sgs('CDI', day('2026-11-21'), day('2026-11-22')),
      ).toMatchObject({
        status: 'NO_FILE',
        referenceDate: '2026-11-22',
      });
    });

    it('ends as NO_FILE when the answer has no value inside the period', async () => {
      expect(
        await indexes.sgs('CDI', day('2026-11-01'), day('2026-11-20')),
      ).toMatchObject({
        status: 'NO_FILE',
        referenceDate: '2026-11-20',
      });
    });

    it('loads the Ibovespa of the period from the yearly file', async () => {
      const outcome = await indexes.ibov(day('2026-11-01'), day('2026-11-30'));

      expect(outcome).toMatchObject({
        status: 'SUCCEEDED',
        rowsWritten: 4,
        referenceDate: '2026-11-26',
      });
      expect(indexWriter.values.get('IBOV|2026-11-26')).toBe('176799.84');
    });

    it('loads the Ibovespa from a local CSV', async () => {
      raw.addLocal('/data/IBOV_2026.csv', IBOV_TEXT);

      const outcome = await indexes.ibov(day('2026-01-01'), day('2026-12-31'), {
        localFile: '/data/IBOV_2026.csv',
      });

      expect(outcome).toMatchObject({ status: 'SUCCEEDED', rowsWritten: 32 });
    });

    it('in a daily run, a file still without the day ends as NO_FILE (tried again later)', async () => {
      expect(await indexes.daily('B3_IBOV', day('2026-11-27'))).toEqual([
        expect.objectContaining({
          status: 'NO_FILE',
          referenceDate: '2026-11-27',
        }),
      ]);
      expect(indexWriter.values.size).toBe(0);
    });

    it('fails a file of another year', async () => {
      const outcome = await indexes.ibov(
        day('2025-01-01'),
        day('2025-12-31'),
        {},
      );
      sources.answers.set('ibov:2025', download('IBOV_2025.csv', IBOV_TEXT));
      const wrongYear = await indexes.ibov(
        day('2025-01-01'),
        day('2025-12-31'),
      );

      expect(outcome.status).toBe('NO_FILE');
      expect(wrongYear.error).toBe('The IBOV file is of 2026, not of 2025');
    });

    it('refuses a period across two years', () => {
      expect(() => indexes.ibov(day('2025-12-01'), day('2026-01-31'))).toThrow(
        'The Ibovespa is loaded one year at a time',
      );
    });

    it('asks the SGS for the last 90 days of CDI and 150 of IPCA when no quote is missing', async () => {
      await indexes.daily('BCB_SGS_CDI', day('2026-11-26'));
      await indexes.daily('BCB_SGS_IPCA', day('2026-11-26'));

      expect(sources.calls).toEqual([
        'sgs:CDI:2026-08-28:2026-11-26',
        'sgs:CDI',
        'sgs:IPCA:2026-06-29:2026-11-26',
        'sgs:IPCA',
      ]);
    });

    it('reaches back to the first day the quotes miss when it is earlier than the windows (IPCA 40 days before it)', async () => {
      await indexes.daily('BCB_SGS_CDI', day('2026-11-26'), day('2026-01-05'));
      await indexes.daily('BCB_SGS_IPCA', day('2026-11-26'), day('2026-01-05'));

      expect(sources.calls).toEqual(
        expect.arrayContaining([
          'sgs:CDI:2026-01-05:2026-11-26',
          'sgs:IPCA:2025-11-26:2026-11-26',
        ]),
      );
    });

    it('asks the SGS for at most 10 years of CDI', async () => {
      await indexes.daily('BCB_SGS_CDI', day('2026-11-26'), day('2010-01-04'));

      expect(sources.calls).toContain('sgs:CDI:2016-11-28:2026-11-26');
    });

    it('in the daily IBOV run of a day inside a year, asks only for the file of that year', async () => {
      await indexes.daily('B3_IBOV', day('2026-11-26'));

      expect(sources.calls).toEqual(['ibov:2026']);
    });

    it('asks for the previous IBOV file only when the 90-day window starts in that year', async () => {
      await indexes.daily('B3_IBOV', day('2027-04-01')); // window from 01/01/2027
      expect(sources.calls).toEqual(['ibov:2027']);

      await indexes.daily('B3_IBOV', day('2027-03-31')); // window from 31/12/2026
      expect(sources.calls).toEqual(['ibov:2027', 'ibov:2026', 'ibov:2027']);
    });

    it('loads one IBOV file per year from the first day the quotes miss, the year of the day last', async () => {
      const ibov = await indexes.daily(
        'B3_IBOV',
        day('2026-11-26'),
        day('2024-12-02'),
      );

      expect(sources.calls).toEqual(['ibov:2024', 'ibov:2025', 'ibov:2026']);
      expect(ibov.map((o) => [o.status, o.referenceDate])).toEqual([
        ['NO_FILE', '2024-12-31'],
        ['NO_FILE', '2025-12-31'],
        ['SUCCEEDED', '2026-11-26'],
      ]);
    });

    it('on the first trading day of a year, loads the end of the previous IBOV file, asks for the new one and the SGS window across the years', async () => {
      sources.answers.set('sgs:CDI', download('cdi.json', CDI_TEXT, 'utf8'));

      const ibov = await indexes.daily('B3_IBOV', day('2027-01-04'));
      const [cdi] = await indexes.daily('BCB_SGS_CDI', day('2027-01-04'));

      expect(sources.calls).toEqual(
        expect.arrayContaining(['ibov:2026', 'ibov:2027']),
      );
      expect(ibov).toEqual([
        expect.objectContaining({
          status: 'SUCCEEDED',
          referenceDate: '2026-11-26',
        }),
        expect.objectContaining({
          status: 'NO_FILE',
          referenceDate: '2027-01-04',
        }),
      ]);
      expect(indexWriter.values.get('IBOV|2026-11-26')).toBe('176799.84');
      expect(sources.calls).toContain('sgs:CDI:2026-10-06:2027-01-04');
      expect(cdi.file).toMatch(/^bcb-sgs\/2027\//);
    });

    it('loads the same IBOV file again (no skip by hash): the upsert keeps it idempotent', async () => {
      await indexes.ibov(day('2026-11-01'), day('2026-11-30'));
      const again = await indexes.ibov(day('2026-11-01'), day('2026-11-30'));

      expect(again).toMatchObject({
        status: 'SUCCEEDED',
        alreadyLoaded: false,
        rowsRead: 4,
        rowsWritten: 0,
      });
    });
  });

  describe('DailyIngestion', () => {
    it('runs every source of the trading day and purges old unsuccessful runs', async () => {
      const { outcomes, pending, failed } = await daily.run(day('2026-11-25'));

      expect(outcomes.map((o) => [o.source, o.status])).toEqual([
        ['B3_COTAHIST', 'SUCCEEDED'],
        ['B3_IBOV', 'SUCCEEDED'],
        ['BCB_SGS_CDI', 'SUCCEEDED'],
        ['BCB_SGS_IPCA', 'SUCCEEDED'],
        ['CVM_FII_MONTHLY', 'SUCCEEDED'],
      ]);
      expect(pending).toEqual([]);
      expect(failed).toBe(false);
      expect(runs.purgedBefore).toEqual([new Date('2026-08-27T00:00:00Z')]);
    });

    it('runs only the given sources', async () => {
      const { outcomes } = await daily.run(day('2026-11-25'), ['B3_IBOV']);

      expect(outcomes.map((o) => o.source)).toEqual(['B3_IBOV']);
    });

    it('keeps going when a run cannot be recorded, reporting it as FAILED with the day', async () => {
      jest
        .spyOn(runs, 'start')
        .mockRejectedValueOnce(new Error('database down'));

      const { outcomes, pending, failed } = await daily.run(day('2026-11-25'));

      expect(outcomes[0]).toMatchObject({
        source: 'B3_COTAHIST',
        status: 'FAILED',
        referenceDate: '2026-11-25',
        error: 'database down',
      });
      expect(outcomes.slice(1).every((o) => o.status === 'SUCCEEDED')).toBe(
        true,
      );
      expect(pending).toEqual(['B3_COTAHIST']);
      expect(failed).toBe(true);
      expect(Logger.prototype.error).toHaveBeenCalledWith(
        expect.objectContaining({
          source: 'B3_COTAHIST',
          day: day('2026-11-25'),
        }),
        'Ingestion run not recorded',
      );
    });

    it('reports a thrown non-Error as text and survives a failed purge', async () => {
      jest.spyOn(runs, 'start').mockRejectedValueOnce('boom');
      jest
        .spyOn(runs, 'purgeUnsuccessfulBefore')
        .mockRejectedValue(new Error('purge failed'));

      const { outcomes } = await daily.run(day('2026-11-25'), ['B3_COTAHIST']);

      expect(outcomes[0].error).toBe('boom');
    });

    it('an index run that cannot be recorded is FAILED with the day in the log, and pending', async () => {
      jest.spyOn(indexes, 'daily').mockRejectedValueOnce(new Error('db down'));

      const { outcomes, pending } = await daily.run(day('2026-11-25'), [
        'BCB_SGS_CDI',
      ]);

      expect(outcomes).toEqual([
        expect.objectContaining({ status: 'FAILED', error: 'db down' }),
      ]);
      expect(pending).toEqual(['BCB_SGS_CDI']);
      expect(Logger.prototype.error).toHaveBeenCalledWith(
        expect.objectContaining({
          source: 'BCB_SGS_CDI',
          day: day('2026-11-25'),
        }),
        'Ingestion run not recorded',
      );
    });

    it('keeps the Ibovespa pending when any of its runs failed, even if the year of the day succeeded', async () => {
      const ibovRun = (status: RunOutcome['status']): RunOutcome => ({
        source: 'B3_IBOV',
        status,
        rowsRead: 0,
        rowsWritten: 0,
        rowsRejected: 0,
        alreadyLoaded: false,
        elapsedMs: 0,
      });
      jest
        .spyOn(indexes, 'daily')
        .mockResolvedValueOnce([ibovRun('FAILED'), ibovRun('SUCCEEDED')]);

      const { pending, failed } = await daily.run(day('2027-01-04'), [
        'B3_IBOV',
      ]);

      expect(pending).toEqual(['B3_IBOV']);
      expect(failed).toBe(true);
    });

    describe('catch-up of the quotes (D64c)', () => {
      const quoteRuns = (outcomes: readonly RunOutcome[]) =>
        outcomes
          .filter((o) => o.source === 'B3_COTAHIST')
          .map((o) => [o.referenceDate, o.status]);
      const answerWeekdays = (from: string, to: string, except = '') => {
        for (const d of weekdaysBetween(day(from), day(to)).map(String)) {
          if (d !== except) sources.answers.set(`cotahist:${d}`, cotahistOf(d));
        }
      };

      it('loads every weekday since the last close up to the trading day; a past day without file is a holiday, with a warning', async () => {
        await closeOn(quoteWriter, '2026-11-19');
        answerWeekdays('2026-11-23', '2026-11-24');

        const { outcomes, pending } = await daily.run(day('2026-11-25'));

        expect(quoteRuns(outcomes)).toEqual([
          ['2026-11-20', 'NO_FILE'],
          ['2026-11-23', 'SUCCEEDED'],
          ['2026-11-24', 'SUCCEEDED'],
          ['2026-11-25', 'SUCCEEDED'],
        ]);
        expect(quoteWriter.rows.has('petr4|2026-11-23')).toBe(true);
        expect(pending).toEqual([]);
        expect(Logger.prototype.warn).toHaveBeenCalledWith(
          { day: day('2026-11-20') },
          'No COTAHIST for a past weekday: taken as a holiday',
        );
      });

      it('takes two weekdays in a row without file as holidays (Carnival)', async () => {
        await closeOn(quoteWriter, '2026-02-13');
        answerWeekdays('2026-02-18', '2026-02-18');

        const { outcomes, pending } = await daily.run(day('2026-02-18'), [
          'B3_COTAHIST',
        ]);

        expect(quoteRuns(outcomes)).toEqual([
          ['2026-02-16', 'NO_FILE'],
          ['2026-02-17', 'NO_FILE'],
          ['2026-02-18', 'SUCCEEDED'],
        ]);
        expect(pending).toEqual([]);
      });

      it('stops at the third weekday in a row without file: the B3 never closes three, so a trading day is missing', async () => {
        await closeOn(quoteWriter, '2026-11-17');
        answerWeekdays('2026-11-23', '2026-11-24');

        const { outcomes, pending, failed, blocked } = await daily.run(
          day('2026-11-25'),
          ['B3_COTAHIST'],
        );

        expect(quoteRuns(outcomes)).toEqual([
          ['2026-11-18', 'NO_FILE'],
          ['2026-11-19', 'NO_FILE'],
          ['2026-11-20', 'NO_FILE'],
        ]);
        expect(sources.calls).not.toContain('cotahist:2026-11-23');
        expect(pending).toEqual(['B3_COTAHIST']);
        expect(failed).toBe(true);
        expect(blocked).toEqual({ blockedAt: day('2026-11-18'), behind: 6 });
        expect(Logger.prototype.error).toHaveBeenCalledWith(
          expect.objectContaining({
            from: day('2026-11-18'),
            to: day('2026-11-20'),
          }),
          expect.stringContaining('ingest:quotes -- --file'),
        );
      });

      it('stops at a day that fails, so the next run starts again from it', async () => {
        await closeOn(quoteWriter, '2026-11-20');
        sources.answers.set(
          'cotahist:2026-11-23',
          new TypeError('fetch failed'),
        );

        const failed = await daily.run(day('2026-11-25'), ['B3_COTAHIST']);

        expect(quoteRuns(failed.outcomes)).toEqual([['2026-11-23', 'FAILED']]);
        expect(sources.calls).not.toContain('cotahist:2026-11-24');
        expect(failed.blocked).toEqual({
          blockedAt: day('2026-11-23'),
          behind: 3,
        });

        sources.answers.set('cotahist:2026-11-23', cotahistOf('2026-11-23'));
        const retried = await daily.run(day('2026-11-25'), ['B3_COTAHIST']);

        expect(quoteRuns(retried.outcomes)).toEqual([
          ['2026-11-23', 'SUCCEEDED'],
          ['2026-11-24', 'NO_FILE'],
          ['2026-11-25', 'SUCCEEDED'],
        ]);
        expect(retried.pending).toEqual([]);
      });

      it('stops at a day another process holds (BUSY) in the middle of the gap', async () => {
        await closeOn(quoteWriter, '2026-11-20');
        answerWeekdays('2026-11-23', '2026-11-24');
        const acquire = locks.tryAcquire.bind(locks);
        jest
          .spyOn(locks, 'tryAcquire')
          .mockImplementationOnce(acquire)
          .mockResolvedValueOnce(null);

        const { outcomes, pending, blocked } = await daily.run(
          day('2026-11-25'),
          ['B3_COTAHIST'],
        );

        expect(quoteRuns(outcomes)).toEqual([
          ['2026-11-23', 'SUCCEEDED'],
          ['2026-11-24', 'BUSY'],
        ]);
        expect(pending).toEqual(['B3_COTAHIST']);
        expect(blocked).toEqual({ blockedAt: day('2026-11-24'), behind: 2 });
      });

      it('the trading day not published yet is pending but not blocked', async () => {
        await closeOn(quoteWriter, '2026-11-24');

        const { outcomes, pending, failed, blocked } = await daily.run(
          day('2026-11-26'),
          ['B3_COTAHIST'],
        );

        expect(quoteRuns(outcomes)).toEqual([
          ['2026-11-25', 'SUCCEEDED'],
          ['2026-11-26', 'NO_FILE'],
        ]);
        expect(pending).toEqual(['B3_COTAHIST']);
        expect(failed).toBe(false);
        expect(blocked).toBeUndefined();
      });

      it(`recovers at most ${QUOTES_CATCH_UP_MAX_DAYS} weekdays per run, the oldest first, with a warning; the next run goes on from the 61st`, async () => {
        await closeOn(quoteWriter, '2026-01-02');
        answerWeekdays('2026-01-05', '2026-11-25');

        const first = await daily.run(day('2026-11-25'), ['B3_COTAHIST']);

        const days = quoteRuns(first.outcomes).map(([date]) => date);
        expect(days).toHaveLength(QUOTES_CATCH_UP_MAX_DAYS);
        expect(days[0]).toBe('2026-01-05');
        expect(days.at(-1)).toBe('2026-03-27');
        // Capped without a block: done for today, the next daily run goes on.
        expect(first.pending).toEqual([]);
        expect(Logger.prototype.warn).toHaveBeenCalledWith(
          expect.objectContaining({
            from: day('2026-01-05'),
            to: day('2026-11-25'),
            missing: 233,
          }),
          expect.stringMatching(
            /ingest:quotes -- --from 2026-03-30 --to 2026-11-25.*ingest:indexes -- --from 2026-03-30 --to 2026-11-25/,
          ),
        );

        const next = await daily.run(day('2026-11-26'), ['B3_COTAHIST']);

        expect(quoteRuns(next.outcomes)[0]).toEqual([
          '2026-03-30',
          'SUCCEEDED',
        ]);
      });

      it('capped on a weekday without file (holiday) is done for today too', async () => {
        await closeOn(quoteWriter, '2026-01-02');
        answerWeekdays('2026-01-05', '2026-11-25', '2026-03-27');

        const { outcomes, pending } = await daily.run(day('2026-11-25'), [
          'B3_COTAHIST',
        ]);

        expect(quoteRuns(outcomes).at(-1)).toEqual(['2026-03-27', 'NO_FILE']);
        expect(pending).toEqual([]);
      });

      it('when the oldest days of a long gap are all missing, stops at the third instead of retrying the same downloads', async () => {
        await closeOn(quoteWriter, '2026-01-02');

        const { outcomes, blocked } = await daily.run(day('2026-11-25'), [
          'B3_COTAHIST',
        ]);

        expect(quoteRuns(outcomes)).toHaveLength(3);
        expect(blocked).toEqual({ blockedAt: day('2026-01-05'), behind: 233 });
      });

      it('the indexes reach back to the first day the quotes miss, also when the catch-up stops (12/11/2026 → 01/03/2027)', async () => {
        await closeOn(quoteWriter, '2026-11-12');

        await daily.run(day('2027-03-01'));

        expect(sources.calls).toEqual(
          expect.arrayContaining([
            'sgs:CDI:2026-11-13:2027-03-01',
            'sgs:IPCA:2026-10-02:2027-03-01',
            'ibov:2026',
            'ibov:2027',
          ]),
        );
        expect(indexWriter.values.get('IBOV|2026-11-23')).toBeDefined();
      });

      it('nothing to recover: only the trading day, not loaded again when it already was', async () => {
        await daily.run(day('2026-11-25'), ['B3_COTAHIST']);

        const again = await daily.run(day('2026-11-25'), ['B3_COTAHIST']);

        expect(again.outcomes).toEqual([
          expect.objectContaining({
            referenceDate: '2026-11-25',
            status: 'SUCCEEDED',
            alreadyLoaded: true,
          }),
        ]);
      });

      it('a failure to read the last close skips the catch-up as FAILED and the other sources still run', async () => {
        const latest = new InMemoryLatestCloseDate(quoteWriter);
        jest.spyOn(latest, 'get').mockRejectedValue(new Error('database down'));
        const broken = new DailyIngestion(
          quotes,
          indexes,
          runs,
          latest,
          fiiSegments,
        );

        const { outcomes, pending } = await broken.run(day('2026-11-25'));

        expect(outcomes.map((o) => [o.source, o.status, o.error])).toEqual([
          ['B3_COTAHIST', 'FAILED', 'database down'],
          ['B3_IBOV', 'SUCCEEDED', undefined],
          ['BCB_SGS_CDI', 'SUCCEEDED', undefined],
          ['BCB_SGS_IPCA', 'SUCCEEDED', undefined],
          ['CVM_FII_MONTHLY', 'SUCCEEDED', undefined],
        ]);
        expect(pending).toEqual(['B3_COTAHIST']);
        expect(Logger.prototype.error).toHaveBeenCalledWith(
          expect.objectContaining({ day: day('2026-11-25') }),
          'Last close not read; quotes catch-up skipped',
        );
      });

      it('checkBehind: the last close, and behind only when the quotes stop before the day (none at all is not behind)', async () => {
        expect(await daily.checkBehind(day('2026-11-25'))).toEqual({
          latestClose: null,
          behind: false,
        });

        await closeOn(quoteWriter, '2026-11-24');

        expect(await daily.checkBehind(day('2026-11-25'))).toEqual({
          latestClose: day('2026-11-24'),
          behind: true,
        });
        expect((await daily.checkBehind(day('2026-11-24'))).behind).toBe(false);
      });
    });
  });
});
