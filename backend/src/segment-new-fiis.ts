import type { Logger } from '@nestjs/common';
import type { IngestFiiSegments } from './modules/ingestion/application/ingest-fii-segments.use-case';
import {
  errorText,
  type RunOutcome,
} from './modules/ingestion/application/ingestion-runner';
import type { IngestionRuns } from './modules/ingestion/domain/ingestion-run';
import type { LocalDate } from './shared/domain/local-date';

/**
 * D67, end of ingest:catalog: the FIIs the load added get their segment now, not at the next daily run. The catalog is
 * already committed: a failure here is only logged (the command does not fail), and the worker tries again.
 */
export async function segmentNewFiis(
  segments: Pick<IngestFiiSegments, 'afterCatalogLoad'>,
  runs: Pick<IngestionRuns, 'fileLoadedOn'>,
  day: LocalDate,
  logger: Logger,
): Promise<void> {
  let outcome: RunOutcome;
  try {
    outcome = await segments.afterCatalogLoad(day);
  } catch (err) {
    logger.error({ err }, await notUpdated(runs, day));
    return;
  }
  if (outcome.status === 'SUCCEEDED') {
    logger.log(outcome, 'FII segments updated');
  } else if (outcome.status === 'BUSY') {
    // Another run of the source (the worker's) holds the lock: not an error of this command.
    logger.warn(outcome, await notUpdated(runs, day));
  } else {
    logger.error(outcome, await notUpdated(runs, day));
  }
}

/** A run of the day that succeeded ends the worker's tries for the day: then the next one is the next trading day's. */
async function notUpdated(
  runs: Pick<IngestionRuns, 'fileLoadedOn'>,
  day: LocalDate,
): Promise<string> {
  const notUpdated = 'FII segments not updated: the catalog load stands';
  try {
    return (await runs.fileLoadedOn('CVM_FII_MONTHLY', day))
      ? `${notUpdated}; a run of today already succeeded, so the daily run of the next trading day tries again`
      : `${notUpdated}; the daily run of the worker tries again`;
  } catch (err) {
    return `${notUpdated}; the daily run of the worker tries again (runs of today not read: ${errorText(err)})`;
  }
}
