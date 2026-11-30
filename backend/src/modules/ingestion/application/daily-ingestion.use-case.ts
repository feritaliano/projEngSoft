import { Injectable, Logger } from '@nestjs/common';
import type { LocalDate } from '../../../shared/domain/local-date';
import { LatestCloseDate } from '../../market-data/domain/market-data';
import { addDays, utcMidnight, weekdaysBetween } from '../domain/business-days';
import {
  DAILY_SOURCES,
  type IngestionSource,
  IngestionRuns,
} from '../domain/ingestion-run';
import { IngestFiiSegments } from './ingest-fii-segments.use-case';
import { IngestIndexes } from './ingest-indexes.use-case';
import { errorText, type RunOutcome } from './ingestion-runner';
import { IngestQuotes } from './ingest-quotes.use-case';

/** NO_FILE and FAILED runs older than this are deleted by the daily ingestion (ops tables are cleaned, revisão 12/11). */
export const UNSUCCESSFUL_RUNS_RETENTION_DAYS = 90;
/** Weekdays of COTAHIST one daily run recovers at most (about 3 months); the rest by the next runs or the commands. */
export const QUOTES_CATCH_UP_MAX_DAYS = 60;
/** The B3 never closes more than 2 weekdays in a row (Carnival; 24–25/12; 31/12–01/01): a third without file is a gap. */
export const MAX_WEEKDAYS_WITHOUT_TRADING = 2;
/** What loads the days the daily COTAHIST no longer has. */
export const QUOTES_FILE_COMMAND =
  'npm --prefix backend run ingest:quotes -- --file <annual COTAHIST>';

/** Where the quotes catch-up stopped before the trading day; the next run starts again from `blockedAt`. */
export interface CatchUpBlock {
  /** First weekday still missing. */
  readonly blockedAt: LocalDate;
  /** Weekdays from it up to the trading day. */
  readonly behind: number;
}

export interface DailyRun {
  /** The runs in order, several per source when it catches up. */
  readonly outcomes: RunOutcome[];
  /**
   * Sources to try again. Quotes: the catch-up stopped (FAILED, BUSY or more weekdays without file in a row than the
   * B3 closes) or the trading day is not published yet; reaching the trading day, or the cap without a stop, is done.
   * Indexes: any run FAILED, or the last one is not SUCCEEDED.
   */
  readonly pending: IngestionSource[];
  /** A pending source failed, or the quotes are stuck before the trading day: stale data. */
  readonly failed: boolean;
  readonly blocked?: CatchUpBlock;
}

interface QuotesCatchUp {
  readonly pending: boolean;
  readonly blocked?: CatchUpBlock;
}

function failedRun(source: IngestionSource, error: unknown): RunOutcome {
  return {
    source,
    status: 'FAILED',
    rowsRead: 0,
    rowsWritten: 0,
    rowsRejected: 0,
    alreadyLoaded: false,
    error: errorText(error),
    elapsedMs: 0,
  };
}

/**
 * K6 (D64): the daily update of a trading day, by the same use cases as the commands, one source after the other. The
 * quotes catch up: every weekday after the last close in quotes, up to the trading day (D64c), and the indexes reach
 * back to the same first missing day. The FII segments (D67) come last, over the catalog as it stands. A source that
 * fails never stops the others; the caller (the worker scheduler) tries the pending ones again.
 */
@Injectable()
export class DailyIngestion {
  private readonly logger = new Logger(DailyIngestion.name);

  constructor(
    private readonly quotes: IngestQuotes,
    private readonly indexes: IngestIndexes,
    private readonly runs: IngestionRuns,
    private readonly latestClose: LatestCloseDate,
    private readonly fiiSegments: IngestFiiSegments,
  ) {}

  async run(
    day: LocalDate,
    sources: readonly IngestionSource[] = DAILY_SOURCES,
  ): Promise<DailyRun> {
    const outcomes: RunOutcome[] = [];
    const latest = await this.latestClose.get().then(
      (value) => ({ value }),
      (error: unknown) => {
        this.logger.error(
          { err: error, day },
          'Last close not read; quotes catch-up skipped',
        );
        return { error };
      },
    );
    // First day the quotes miss, read once: the indexes reach back to it too.
    // shortcut: a retry reads it again after the quotes caught up; an index that failed then loses the days before its
    // window. Upgrade with the last date of index_values per index if that shows up.
    const since =
      'value' in latest && latest.value && day.isAfter(latest.value)
        ? addDays(latest.value, 1)
        : day;
    let quotes: QuotesCatchUp = { pending: false };
    for (const source of sources) {
      if (source === 'CVM_FII_MONTHLY') {
        outcomes.push(
          ...(await this.recorded(source, day, async () => [
            await this.fiiSegments.daily(day),
          ])),
        );
      } else if (source !== 'B3_COTAHIST') {
        outcomes.push(
          ...(await this.recorded(source, day, () =>
            this.indexes.daily(source, day, since),
          )),
        );
      } else if ('error' in latest) {
        outcomes.push(failedRun(source, latest.error));
        quotes = { pending: true };
      } else {
        quotes = await this.catchUpQuotes(day, since, outcomes);
      }
    }
    const cutoff = addDays(day, -UNSUCCESSFUL_RUNS_RETENTION_DAYS);
    try {
      await this.runs.purgeUnsuccessfulBefore(utcMidnight(cutoff));
    } catch (error) {
      this.logger.error({ err: error }, 'Old ingestion runs not purged');
    }
    const pending = sources.filter((source) => {
      if (source === 'B3_COTAHIST') return quotes.pending;
      const own = outcomes.filter((o) => o.source === source);
      // Any FAILED counts: a failed earlier year of the Ibovespa is not hidden by the year of the day.
      return (
        own.some((o) => o.status === 'FAILED') ||
        own.at(-1)?.status !== 'SUCCEEDED'
      );
    });
    const failed =
      quotes.blocked !== undefined ||
      outcomes.some((o) => o.status === 'FAILED' && pending.includes(o.source));
    return { outcomes, pending, failed, blocked: quotes.blocked };
  }

  /** The last close, and whether the quotes stop before the day. Without any quote nothing is behind (seed or file). */
  async checkBehind(
    day: LocalDate,
  ): Promise<{ latestClose: LocalDate | null; behind: boolean }> {
    const latestClose = await this.latestClose.get();
    return {
      latestClose,
      behind: latestClose !== null && day.isAfter(latestClose),
    };
  }

  private async recorded(
    source: IngestionSource,
    day: LocalDate,
    runs: () => Promise<RunOutcome[]>,
  ): Promise<RunOutcome[]> {
    try {
      return await runs();
    } catch (error) {
      // The run could not even be recorded (e.g. the database is down): reported as FAILED, tried again later.
      this.logger.error(
        { err: error, source, day },
        'Ingestion run not recorded',
      );
      return [failedRun(source, error)];
    }
  }

  /**
   * The weekdays from `since` up to the target, oldest first, at most QUOTES_CATCH_UP_MAX_DAYS; the target alone when
   * nothing is missing. Up to MAX_WEEKDAYS_WITHOUT_TRADING past days in a row without file are holidays; one more, or
   * a FAILED or BUSY day, stops here, so the last close stays before it and the next run starts again from it. A daily
   * file is one transaction (fewer quotes than QUOTES_BATCH_SIZE), so a day in quotes is a day loaded whole.
   */
  private async catchUpQuotes(
    target: LocalDate,
    since: LocalDate,
    outcomes: RunOutcome[],
  ): Promise<QuotesCatchUp> {
    const days = weekdaysBetween(since, target);
    if (days.length > QUOTES_CATCH_UP_MAX_DAYS) {
      const rest = days[QUOTES_CATCH_UP_MAX_DAYS].toString();
      const period = `--from ${rest} --to ${target.toString()}`;
      this.logger.warn(
        {
          from: days[0],
          to: target,
          missing: days.length,
          max: QUOTES_CATCH_UP_MAX_DAYS,
        },
        `Quotes catch-up capped; the next daily runs go on from ${rest}, or now: ` +
          `npm --prefix backend run ingest:quotes -- ${period} and ` +
          `npm --prefix backend run ingest:indexes -- ${period}`,
      );
    }
    let firstMissing: LocalDate | undefined;
    let withoutFile = 0;
    for (const day of days.slice(0, QUOTES_CATCH_UP_MAX_DAYS)) {
      const outcome = await this.quotesRun(day);
      outcomes.push(outcome);
      if (outcome.status === 'SUCCEEDED') {
        firstMissing = undefined;
        withoutFile = 0;
        continue;
      }
      firstMissing ??= day;
      if (outcome.status === 'NO_FILE') {
        // The trading day not published yet: tried again, nothing is stuck.
        if (day.equals(target)) return { pending: true };
        withoutFile++;
        if (withoutFile <= MAX_WEEKDAYS_WITHOUT_TRADING) {
          this.logger.warn(
            { day },
            'No COTAHIST for a past weekday: taken as a holiday',
          );
          continue;
        }
        this.logger.error(
          { from: firstMissing, to: day },
          `No COTAHIST for ${withoutFile} weekdays in a row, more than the B3 closes: load them with ${QUOTES_FILE_COMMAND}`,
        );
      }
      return {
        pending: true,
        blocked: {
          blockedAt: firstMissing,
          behind: weekdaysBetween(firstMissing, target).length,
        },
      };
    }
    return { pending: false };
  }

  private async quotesRun(day: LocalDate): Promise<RunOutcome> {
    // A FAILED or BUSY run has no date of its own; the log needs the day.
    const referenceDate = day.toString();
    try {
      const { outcome } = await this.quotes.forDay(day);
      return { referenceDate, ...outcome };
    } catch (error) {
      this.logger.error(
        { err: error, source: 'B3_COTAHIST', day },
        'Ingestion run not recorded',
      );
      return { ...failedRun('B3_COTAHIST', error), referenceDate };
    }
  }
}
