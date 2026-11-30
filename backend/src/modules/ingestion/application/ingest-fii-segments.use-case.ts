import { Injectable, Logger } from '@nestjs/common';
import { LocalDate } from '../../../shared/domain/local-date';
import { FiiSectorWriter } from '../../reference-data/domain/fii-sector';
import {
  type CvmRejectedLine,
  type FiiBalanceRow,
  type FiiGeneralRow,
  parseFiiBalance,
  parseFiiGeneral,
} from '../domain/cvm-fii-file';
import { classifyFiis } from '../domain/fii-segment';
import {
  type Download,
  IngestionRuns,
  MarketSources,
  RawFiles,
  type SourceFile,
} from '../domain/ingestion-run';
import { SourceFileError } from '../domain/instruments-file';
import {
  type Acquired,
  IngestionRunner,
  type Loaded,
  type RunOutcome,
} from './ingestion-runner';

/** Bronze folder (data/raw/<folder>/<year>/). */
export const CVM_FII_FOLDER = 'cvm-fii';
/** Tickers of each skip reason in the log, at most. */
const EXAMPLES_PER_REASON = 10;

const yearOf = (date: LocalDate) => Number(date.toString().slice(0, 4));
const isJanuary = (date: LocalDate) => date.toString().slice(5, 7) === '01';
/** Year in the bronze name of a downloaded file (cvm-fii/<year>/inf_mensal_fii_<year>_<sha256>.zip). */
const BRONZE_YEAR = /\/inf_mensal_fii_(\d{4})[^/]*$/;

interface YearFile {
  readonly year: number;
  readonly file: SourceFile;
}

/**
 * D67: the segment of every FII of the catalog, from the CVM monthly report of FIIs, as the sector of its issuer. One
 * run of CVM_FII_MONTHLY per execution, recorded with the file of the latest year; in January, or while the year of the
 * day has no file yet, the previous year is read too, so a fund whose latest report is from December keeps it. Never
 * skipped by hash: a FII the catalog load added since the last run must get its segment even if the CVM file is the
 * same; the writer leaves equal sectors alone.
 */
@Injectable()
export class IngestFiiSegments {
  private readonly logger = new Logger(IngestFiiSegments.name);

  constructor(
    private readonly runner: IngestionRunner,
    private readonly sources: MarketSources,
    private readonly raw: RawFiles,
    private readonly writer: FiiSectorWriter,
    private readonly runs: IngestionRuns,
  ) {}

  /**
   * After a catalog load (ingest:catalog), so the FIIs it added get their segment at once: from the file a run of the
   * same day already downloaded, still in the bronze zone; otherwise (none, gone, or January, which needs two years) as
   * the daily run, downloading.
   */
  async afterCatalogLoad(day: LocalDate): Promise<RunOutcome> {
    const name = isJanuary(day)
      ? null
      : await this.runs.fileLoadedOn('CVM_FII_MONTHLY', day);
    const year = name && BRONZE_YEAR.exec(name)?.[1];
    const file = name && year ? await this.raw.openBronze(name) : null;
    if (!year || !file) return this.daily(day);
    return this.runner.run('CVM_FII_MONTHLY', {
      acquire: () => Promise.resolve({ kind: 'FILE', file }),
      load: () => this.load([{ year: Number(year), file }]),
    });
  }

  daily(day: LocalDate): Promise<RunOutcome> {
    const year = yearOf(day);
    const files: YearFile[] = [];
    const keep = async (y: number, download: Download | null) => {
      if (download) {
        files.push({
          year: y,
          file: await this.raw.save(CVM_FII_FOLDER, y, download),
        });
      }
    };
    return this.runner.run('CVM_FII_MONTHLY', {
      acquire: async (): Promise<Acquired> => {
        const current = await this.sources.cvmFiiMonthly(year);
        if (!current || isJanuary(day)) {
          await keep(year - 1, await this.sources.cvmFiiMonthly(year - 1));
        }
        await keep(year, current);
        // The latest year names the run (file and hash); the earlier one is in the bronze zone too.
        const latest = files.at(-1);
        return latest
          ? { kind: 'FILE', file: latest.file }
          : { kind: 'NO_FILE', referenceDate: day };
      },
      load: () => this.load(files),
    });
  }

  private async load(files: readonly YearFile[]): Promise<Loaded> {
    const general: FiiGeneralRow[] = [];
    const balances: FiiBalanceRow[] = [];
    const rejected: CvmRejectedLine[] = [];
    for (const { year, file } of files) {
      const g = parseFiiGeneral(
        await this.raw.zipEntryText(file, `inf_mensal_fii_geral_${year}.csv`),
      );
      const b = parseFiiBalance(
        await this.raw.zipEntryText(
          file,
          `inf_mensal_fii_ativo_passivo_${year}.csv`,
        ),
      );
      general.push(...g.rows);
      balances.push(...b.rows);
      rejected.push(...g.rejected, ...b.rejected);
    }
    if (general.length === 0) {
      // A renamed column of values would otherwise end as a successful load of nothing.
      throw new SourceFileError(
        'The CVM monthly report of FIIs has no valid line: check the CVM layout',
      );
    }
    const { assignments, skipped, linkedByRoot } = classifyFiis(
      await this.writer.catalogFiis(),
      general,
      balances,
    );
    const { sectorsWritten, cnpjsWritten } =
      await this.writer.assign(assignments);

    const byReason = new Map<string, string[]>();
    for (const { ticker, reason } of skipped) {
      byReason.set(reason, [...(byReason.get(reason) ?? []), ticker]);
    }
    this.logger.log(
      {
        classified: assignments.length,
        // Linked by the root of the ISIN: worth a look, the report carries another ISIN of the fund.
        linkedByRoot: {
          count: linkedByRoot.length,
          examples: linkedByRoot.slice(0, EXAMPLES_PER_REASON),
        },
        sectorsWritten,
        cnpjsWritten,
        rejectedLines: rejected.length,
        skipped: Object.fromEntries(
          [...byReason].map(([reason, tickers]) => [
            reason,
            {
              count: tickers.length,
              examples: tickers.slice(0, EXAMPLES_PER_REASON),
            },
          ]),
        ),
      },
      'FII segments',
    );
    const last = general.reduce(
      (max, row) => (row.referenceDate > max ? row.referenceDate : max),
      general[0].referenceDate,
    );
    return {
      kind: 'LOADED',
      referenceDate: LocalDate.parse(last),
      rowsRead: general.length + balances.length + rejected.length,
      rowsWritten: sectorsWritten,
      rowsRejected: rejected.length,
    };
  }
}
