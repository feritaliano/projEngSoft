import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { SchedulerRegistry } from '@nestjs/schedule';
import { readFileSync } from 'node:fs';
import {
  CDI_TEXT,
  COTAHIST_DAILY_TXT,
  IBOV_TEXT,
  IPCA_TEXT,
} from '../../test/factories/market-files.factory';
import { cvmFiiZip } from '../../test/factories/cvm-fii-files.factory';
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
} from '../../test/fakes/ingestion-fakes';
import type { WorkerEnv } from '../config/env';
import { DailyIngestion } from '../modules/ingestion/application/daily-ingestion.use-case';
import { IngestFiiSegments } from '../modules/ingestion/application/ingest-fii-segments.use-case';
import { IngestIndexes } from '../modules/ingestion/application/ingest-indexes.use-case';
import { IngestQuotes } from '../modules/ingestion/application/ingest-quotes.use-case';
import { IngestionRunner } from '../modules/ingestion/application/ingestion-runner';
import { LoadQuotes } from '../modules/ingestion/application/load-quotes.use-case';
import { weekdaysBetween } from '../modules/ingestion/domain/business-days';
import { LocalDate } from '../shared/domain/local-date';
import { SystemClock } from '../shared/infrastructure/system-clock';
import {
  DAILY_TIMEOUT,
  DailyIngestionScheduler,
  RETRY_TIMEOUT,
  STARTUP_TIMEOUT,
} from './daily-ingestion.scheduler';

const MINUTE = 60_000;
const COTAHIST_TEXT = readFileSync(COTAHIST_DAILY_TXT, 'latin1');
const day = (iso: string) => LocalDate.parse(iso);
const ENV = {
  INGESTION_DAILY_TIME: '21:30',
  INGESTION_RETRY_INTERVAL_MINUTES: 30,
  INGESTION_MAX_ATTEMPTS: 3,
};

/** Real use cases over fakes of the sources, the bronze zone and the database; the clock is Jest's fake one. */
describe('DailyIngestionScheduler (K6, fake clock)', () => {
  let registry: SchedulerRegistry;
  let sources: FakeMarketSources;
  let runs: InMemoryIngestionRuns;
  let quotes: InMemoryQuoteWriter;
  let daily: DailyIngestion;
  let runSpy: jest.SpyInstance<
    ReturnType<DailyIngestion['run']>,
    Parameters<DailyIngestion['run']>
  >;

  const start = (now: string) => {
    jest.setSystemTime(new Date(now));
    const config = {
      get: (key: keyof typeof ENV) => ENV[key],
    } as unknown as ConfigService<WorkerEnv, true>;
    new DailyIngestionScheduler(
      registry,
      daily,
      new SystemClock(),
      config,
    ).onApplicationBootstrap();
  };
  const advanceTo = (iso: string) =>
    jest.advanceTimersByTimeAsync(new Date(iso).getTime() - Date.now());
  const ranDays = () =>
    runSpy.mock.calls.map(([day, sources]) => [String(day), sources ?? 'all']);

  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(Logger.prototype, 'log').mockImplementation();
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    jest.spyOn(Logger.prototype, 'error').mockImplementation();
    registry = new SchedulerRegistry();
    sources = new FakeMarketSources();
    runs = new InMemoryIngestionRuns();
    const raw = new InMemoryRawFiles();
    const runner = new IngestionRunner(new FakeSourceLocks(), runs);
    quotes = new InMemoryQuoteWriter(EXCERPT_CATALOG);
    daily = new DailyIngestion(
      new IngestQuotes(runner, sources, raw, new LoadQuotes(quotes)),
      new IngestIndexes(runner, sources, raw, new InMemoryIndexValueWriter()),
      runs,
      new InMemoryLatestCloseDate(quotes),
      new IngestFiiSegments(
        runner,
        sources,
        raw,
        new InMemoryFiiSectorWriter(),
        runs,
      ),
    );
    runSpy = jest.spyOn(daily, 'run');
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

  afterEach(() => {
    for (const name of registry.getTimeouts()) registry.deleteTimeout(name);
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('runs every source on a weekday at the configured São Paulo time, then schedules the next weekday', async () => {
    start('2026-11-25T12:00:00-03:00');

    await advanceTo('2026-11-25T21:29:59-03:00');
    expect(runSpy).not.toHaveBeenCalled();

    await advanceTo('2026-11-25T21:30:00-03:00');
    expect(ranDays()).toEqual([['2026-11-25', 'all']]);
    expect(runs.runs.map((r) => [r.source, r.status])).toEqual([
      ['B3_COTAHIST', 'SUCCEEDED'],
      ['B3_IBOV', 'SUCCEEDED'],
      ['BCB_SGS_CDI', 'SUCCEEDED'],
      ['BCB_SGS_IPCA', 'SUCCEEDED'],
      ['CVM_FII_MONTHLY', 'SUCCEEDED'],
    ]);
    expect(registry.doesExist('timeout', RETRY_TIMEOUT)).toBe(false);
    expect(registry.doesExist('timeout', DAILY_TIMEOUT)).toBe(true);
  });

  it('does nothing on the weekend and runs on Monday', async () => {
    start('2026-11-28T10:00:00-03:00'); // Saturday

    await advanceTo('2026-11-30T21:00:00-03:00');
    expect(runSpy).not.toHaveBeenCalled();

    await advanceTo('2026-11-30T21:30:00-03:00');
    expect(ranDays()).toEqual([['2026-11-30', 'all']]);
  });

  it('tries again the sources without the file of the day (NO_FILE), for the same day, up to the attempt limit', async () => {
    start('2026-11-27T20:00:00-03:00'); // Friday: no COTAHIST nor IBOV of 27/11 in the fakes

    await advanceTo('2026-11-27T21:30:00-03:00');
    await advanceTo('2026-11-27T22:00:00-03:00');
    expect(ranDays()).toEqual([
      ['2026-11-27', 'all'],
      ['2026-11-27', ['B3_COTAHIST', 'B3_IBOV']],
    ]);

    // Published before the third and last attempt: the COTAHIST arrives; the IBOV still not.
    sources.answers.set(
      'cotahist:2026-11-27',
      download(
        'COTAHIST_D27112026.ZIP',
        COTAHIST_TEXT.replaceAll('20261125', '20261127'),
      ),
    );
    await advanceTo('2026-11-27T22:30:00-03:00');
    await advanceTo('2026-11-28T03:00:00-03:00');

    expect(ranDays()).toHaveLength(3);
    const cotahist = runs.runs
      .filter((r) => r.source === 'B3_COTAHIST')
      .map((r) => r.status);
    expect(cotahist).toEqual(['NO_FILE', 'NO_FILE', 'SUCCEEDED']);
    expect(registry.doesExist('timeout', RETRY_TIMEOUT)).toBe(false);
    expect(Logger.prototype.warn).toHaveBeenCalledWith(
      expect.objectContaining({ sources: ['B3_IBOV'], attempt: 3 }),
      'Daily ingestion gave up for the day',
    );
  });

  it('survives a network failure of a source and tries it again, without stopping the worker', async () => {
    sources.answers.set('cotahist:2026-11-25', new TypeError('fetch failed'));
    start('2026-11-25T21:00:00-03:00');

    await advanceTo('2026-11-25T21:30:00-03:00');
    expect(runs.runs[0]).toMatchObject({
      source: 'B3_COTAHIST',
      status: 'FAILED',
    });

    sources.answers.set(
      'cotahist:2026-11-25',
      download('COTAHIST_D25112026.ZIP', COTAHIST_TEXT),
    );
    await advanceTo('2026-11-25T22:00:00-03:00');
    expect(ranDays()[1]).toEqual(['2026-11-25', ['B3_COTAHIST']]);
    expect(runs.runs.at(-1)).toMatchObject({
      source: 'B3_COTAHIST',
      status: 'SUCCEEDED',
    });
  });

  it('tries every source again when the whole run crashes', async () => {
    runSpy.mockRejectedValueOnce(new Error('crash'));
    start('2026-11-25T21:00:00-03:00');

    await advanceTo('2026-11-25T22:00:00-03:00');

    expect(ranDays()).toEqual([
      ['2026-11-25', 'all'],
      [
        '2026-11-25',
        [
          'B3_COTAHIST',
          'B3_IBOV',
          'BCB_SGS_CDI',
          'BCB_SGS_IPCA',
          'CVM_FII_MONTHLY',
        ],
      ],
    ]);
  });

  it('the COTAHIST of yesterday served again today never ends SUCCEEDED with the old date', async () => {
    start('2026-11-25T21:00:00-03:00');
    await advanceTo('2026-11-25T21:30:00-03:00');
    // The next weekday the B3 still serves the file of 25/11 under the name of 26/11: same hash.
    sources.answers.set(
      'cotahist:2026-11-26',
      sources.answers.get('cotahist:2026-11-25')!,
    );

    await advanceTo('2026-11-26T22:00:00-03:00');

    const cotahist = runs.runs.filter((r) => r.source === 'B3_COTAHIST');
    expect(cotahist.map((r) => r.status)).toEqual([
      'SUCCEEDED',
      'FAILED',
      'FAILED',
    ]);
    expect(cotahist[1].end).toMatchObject({
      error: 'The COTAHIST of 2026-11-26 has the header of 2026-11-25',
    });
    expect(ranDays().filter(([d]) => d === '2026-11-26')).toEqual([
      ['2026-11-26', 'all'],
      ['2026-11-26', ['B3_COTAHIST']],
    ]);
  });

  it('the IBOV file of yesterday, the same bytes today, ends NO_FILE and is tried again', async () => {
    start('2026-11-26T21:00:00-03:00');
    await advanceTo('2026-11-26T21:30:00-03:00');

    await advanceTo('2026-11-27T22:00:00-03:00');

    const ibov = runs.runs.filter((r) => r.source === 'B3_IBOV');
    expect(
      ibov.map((r) => [
        r.status,
        r.end && 'referenceDate' in r.end && String(r.end.referenceDate),
      ]),
    ).toEqual([
      ['SUCCEEDED', '2026-11-26'],
      ['NO_FILE', '2026-11-27'],
      ['NO_FILE', '2026-11-27'],
    ]);
    expect(ranDays().filter(([d]) => d === '2026-11-27')[1]).toEqual([
      '2026-11-27',
      ['B3_COTAHIST', 'B3_IBOV'],
    ]);
  });

  describe('catch-up (D64c)', () => {
    const quoteRuns = () =>
      runs.runs
        .filter((r) => r.source === 'B3_COTAHIST')
        .map((r) => [
          r.end && 'referenceDate' in r.end && String(r.end.referenceDate),
          r.status,
        ]);
    const answerWeekdays = (from: string, to: string, except = '') => {
      for (const d of weekdaysBetween(day(from), day(to)).map(String)) {
        if (d !== except) sources.answers.set(`cotahist:${d}`, cotahistOf(d));
      }
    };
    /** A worker that was already up (e.g. the B3 was out for days), so nothing runs at start. */
    const noStartupRun = () =>
      jest
        .spyOn(daily, 'checkBehind')
        .mockResolvedValue({ latestClose: null, behind: false });

    it('the daily run recovers the days missed since the last close; a holiday in the middle is not tried again', async () => {
      await closeOn(quotes, '2026-11-19');
      answerWeekdays('2026-11-23', '2026-11-24');
      noStartupRun();
      start('2026-11-25T21:00:00-03:00');

      await advanceTo('2026-11-25T23:00:00-03:00');

      expect(quoteRuns()).toEqual([
        ['2026-11-20', 'NO_FILE'],
        ['2026-11-23', 'SUCCEEDED'],
        ['2026-11-24', 'SUCCEEDED'],
        ['2026-11-25', 'SUCCEEDED'],
      ]);
      expect(ranDays()).toEqual([['2026-11-25', 'all']]);
      expect(registry.doesExist('timeout', RETRY_TIMEOUT)).toBe(false);
    });

    describe('termination with the cap: done for today unless blocked', () => {
      beforeEach(async () => {
        await closeOn(quotes, '2026-01-02');
        noStartupRun();
      });

      it('capped on a loaded day: not tried again', async () => {
        answerWeekdays('2026-01-05', '2026-11-25');
        start('2026-11-25T21:00:00-03:00');

        await advanceTo('2026-11-25T23:00:00-03:00');

        expect(ranDays()).toEqual([['2026-11-25', 'all']]);
        expect(quoteRuns().at(-1)).toEqual(['2026-03-27', 'SUCCEEDED']);
      });

      it('capped on a weekday without file (holiday): not tried again either', async () => {
        answerWeekdays('2026-01-05', '2026-11-25', '2026-03-27');
        start('2026-11-25T21:00:00-03:00');

        await advanceTo('2026-11-25T23:00:00-03:00');

        expect(ranDays()).toEqual([['2026-11-25', 'all']]);
        expect(quoteRuns().at(-1)).toEqual(['2026-03-27', 'NO_FILE']);
      });

      it('blocked by three weekdays without file: tried again, then gives up with where it stopped and the command', async () => {
        start('2026-11-25T21:00:00-03:00');

        await advanceTo('2026-11-26T03:00:00-03:00');

        expect(ranDays()).toEqual([
          ['2026-11-25', 'all'],
          ['2026-11-25', ['B3_COTAHIST']],
          ['2026-11-25', ['B3_COTAHIST']],
        ]);
        expect(Logger.prototype.error).toHaveBeenCalledWith(
          expect.objectContaining({
            sources: ['B3_COTAHIST'],
            attempt: 3,
            blockedAt: day('2026-01-05'),
            behind: 233,
            hint: expect.stringContaining('ingest:quotes -- --file'),
          }),
          'Daily ingestion gave up for the day',
        );
      });
    });

    it('a worker started on the weekend catches up the missed Friday once, without retries', async () => {
      await closeOn(quotes, '2026-11-24');
      start('2026-11-28T10:00:00-03:00');

      await jest.advanceTimersByTimeAsync(0);

      expect(ranDays()).toEqual([['2026-11-27', 'all']]);
      expect(quoteRuns()).toEqual([
        ['2026-11-25', 'SUCCEEDED'],
        ['2026-11-26', 'NO_FILE'],
        ['2026-11-27', 'NO_FILE'],
      ]);
      expect(Logger.prototype.log).toHaveBeenCalledWith(
        {
          latestClose: day('2026-11-24'),
          missed: day('2026-11-27'),
          behind: true,
        },
        'Startup catch-up check',
      );
      expect(Logger.prototype.warn).toHaveBeenCalledWith(
        expect.objectContaining({
          day: day('2026-11-27'),
          sources: ['B3_COTAHIST', 'B3_IBOV'],
        }),
        'Startup catch-up left sources for the next daily run',
      );

      await advanceTo('2026-11-28T20:00:00-03:00');
      expect(ranDays()).toHaveLength(1);
      expect(registry.doesExist('timeout', RETRY_TIMEOUT)).toBe(false);
      expect(registry.doesExist('timeout', STARTUP_TIMEOUT)).toBe(false);
    });

    it('a worker started after the time on a weekday runs that day at once; the daily schedule points to the next one', async () => {
      await closeOn(quotes, '2026-11-24');
      start('2026-11-25T22:00:00-03:00');

      await jest.advanceTimersByTimeAsync(0);
      expect(ranDays()).toEqual([['2026-11-25', 'all']]);
      expect(Logger.prototype.log).toHaveBeenCalledWith(
        expect.objectContaining({ day: day('2026-11-26') }),
        'Next daily ingestion',
      );

      await advanceTo('2026-11-26T21:30:00-03:00');
      expect(ranDays()).toEqual([
        ['2026-11-25', 'all'],
        ['2026-11-26', 'all'],
      ]);
    });

    it('a worker started at the daily time exactly runs that day once', async () => {
      await closeOn(quotes, '2026-11-24');
      start('2026-11-25T21:30:00-03:00');

      await advanceTo('2026-11-26T21:29:00-03:00');

      expect(ranDays()).toEqual([['2026-11-25', 'all']]);
    });

    it('a worker started before the time of the day catches up only to the previous weekday', async () => {
      await closeOn(quotes, '2026-11-23');
      answerWeekdays('2026-11-24', '2026-11-24');
      start('2026-11-25T12:00:00-03:00');

      await jest.advanceTimersByTimeAsync(0);

      expect(ranDays()).toEqual([['2026-11-24', 'all']]);
      expect(quoteRuns()).toEqual([['2026-11-24', 'SUCCEEDED']]);
    });

    it('a worker started with the quotes up to date waits for the next daily run', async () => {
      await closeOn(quotes, '2026-11-27');
      start('2026-11-28T10:00:00-03:00');

      await advanceTo('2026-11-30T21:00:00-03:00');

      expect(runSpy).not.toHaveBeenCalled();
      expect(Logger.prototype.log).toHaveBeenCalledWith(
        {
          latestClose: day('2026-11-27'),
          missed: day('2026-11-27'),
          behind: false,
        },
        'Startup catch-up check',
      );
    });

    it('with no quote at all, nothing runs at start and the daily run loads only its day', async () => {
      start('2026-11-25T12:00:00-03:00');

      await advanceTo('2026-11-25T21:30:00-03:00');

      expect(Logger.prototype.log).toHaveBeenCalledWith(
        { latestClose: null, missed: day('2026-11-24'), behind: false },
        'Startup catch-up check',
      );
      expect(ranDays()).toEqual([['2026-11-25', 'all']]);
      expect(quoteRuns()).toEqual([['2026-11-25', 'SUCCEEDED']]);
    });

    it('a failure to check the last close at start is logged and checked once more after the retry interval', async () => {
      const check = jest
        .spyOn(daily, 'checkBehind')
        .mockRejectedValue(new Error('db down'));
      start('2026-11-28T10:00:00-03:00');

      await jest.advanceTimersByTimeAsync(0);
      expect(Logger.prototype.error).toHaveBeenCalledWith(
        expect.objectContaining({ missed: day('2026-11-27') }),
        'Startup catch-up check failed',
      );
      expect(registry.doesExist('timeout', DAILY_TIMEOUT)).toBe(true);

      await jest.advanceTimersByTimeAsync(30 * MINUTE);
      expect(check).toHaveBeenCalledTimes(2);

      await jest.advanceTimersByTimeAsync(3 * 30 * MINUTE);
      expect(check).toHaveBeenCalledTimes(2);
    });

    it('a crash of the startup catch-up run is logged and the daily schedule goes on', async () => {
      await closeOn(quotes, '2026-11-24');
      runSpy.mockRejectedValueOnce(new Error('crash'));
      start('2026-11-28T10:00:00-03:00');

      await jest.advanceTimersByTimeAsync(0);

      expect(Logger.prototype.error).toHaveBeenCalledWith(
        expect.objectContaining({ timeout: STARTUP_TIMEOUT }),
        'Scheduled ingestion task failed',
      );
      expect(registry.doesExist('timeout', DAILY_TIMEOUT)).toBe(true);
    });

    it('a startup catch-up that ends after the daily run does not replace the retry of the day', async () => {
      await closeOn(quotes, '2026-11-25');
      // The check answers 5 minutes late, after the daily run of 27/11 has scheduled its retry.
      jest
        .spyOn(daily, 'checkBehind')
        .mockImplementationOnce(
          () =>
            new Promise((resolve) =>
              setTimeout(
                () => resolve({ latestClose: day('2026-11-25'), behind: true }),
                5 * MINUTE,
              ),
            ),
        );
      start('2026-11-27T21:29:59-03:00');

      await advanceTo('2026-11-27T22:00:00-03:00');

      expect(ranDays()).toEqual([
        ['2026-11-27', 'all'],
        ['2026-11-26', 'all'],
        ['2026-11-27', ['B3_COTAHIST', 'B3_IBOV']],
      ]);
    });
  });

  it('a new trading day replaces the retries of the previous one', async () => {
    ENV.INGESTION_MAX_ATTEMPTS = 12;
    ENV.INGESTION_RETRY_INTERVAL_MINUTES = 180;
    try {
      start('2026-11-30T21:00:00-03:00'); // no file of 30/11 in the fakes: retried every 3 h
      await advanceTo('2026-12-01T21:30:00-03:00');
      expect(ranDays().at(-1)).toEqual(['2026-12-01', 'all']);
      const before = ranDays().length;

      await jest.advanceTimersByTimeAsync(12 * 180 * MINUTE);

      expect(
        ranDays()
          .slice(before)
          .map(([d]) => d),
      ).not.toContain('2026-11-30');
    } finally {
      ENV.INGESTION_MAX_ATTEMPTS = 3;
      ENV.INGESTION_RETRY_INTERVAL_MINUTES = 30;
    }
  });
});
