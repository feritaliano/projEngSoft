import { Logger } from '@nestjs/common';
import type { RunOutcome } from './modules/ingestion/application/ingestion-runner';
import { segmentNewFiis } from './segment-new-fiis';
import { LocalDate } from './shared/domain/local-date';

const DAY = LocalDate.parse('2026-11-30');
const outcome = (status: RunOutcome['status']): RunOutcome => ({
  source: 'CVM_FII_MONTHLY',
  status,
  rowsRead: 0,
  rowsWritten: 0,
  rowsRejected: 0,
  alreadyLoaded: false,
  elapsedMs: 0,
});

describe('segmentNewFiis (ingest:catalog, D67)', () => {
  let logger: Logger;
  let fileLoadedOn: jest.Mock<Promise<string | null>>;

  beforeEach(() => {
    logger = new Logger('test');
    for (const level of ['log', 'warn', 'error'] as const) {
      jest.spyOn(logger, level).mockImplementation();
    }
    fileLoadedOn = jest.fn().mockResolvedValue(null);
    process.exitCode = undefined;
  });

  const run = (afterCatalogLoad: () => Promise<RunOutcome>) =>
    segmentNewFiis({ afterCatalogLoad }, { fileLoadedOn }, DAY, logger);

  it('logs the updated segments', async () => {
    await run(() => Promise.resolve(outcome('SUCCEEDED')));

    expect(logger.log).toHaveBeenCalledWith(
      outcome('SUCCEEDED'),
      'FII segments updated',
    );
    expect(logger.error).not.toHaveBeenCalled();
  });

  it('only logs when afterCatalogLoad throws: the catalog load stands and the command does not fail', async () => {
    const err = new Error('lock not taken');

    await expect(run(() => Promise.reject(err))).resolves.toBeUndefined();

    expect(logger.error).toHaveBeenCalledWith(
      { err },
      'FII segments not updated: the catalog load stands; the daily run of the worker tries again',
    );
    expect(process.exitCode).toBeUndefined();
  });

  it('logs BUSY as a warning: another run of the source is classifying', async () => {
    await run(() => Promise.resolve(outcome('BUSY')));

    expect(logger.warn).toHaveBeenCalledWith(
      outcome('BUSY'),
      expect.stringContaining('FII segments not updated'),
    );
    expect(logger.error).not.toHaveBeenCalled();
  });

  it('after a run of the day that succeeded, says the next try is the next trading day', async () => {
    fileLoadedOn.mockResolvedValue('cvm-fii/2026/inf_mensal_fii_2026_x.zip');

    await run(() => Promise.resolve(outcome('FAILED')));

    expect(fileLoadedOn).toHaveBeenCalledWith('CVM_FII_MONTHLY', DAY);
    expect(logger.error).toHaveBeenCalledWith(
      outcome('FAILED'),
      'FII segments not updated: the catalog load stands; a run of today already succeeded, so the daily run of the next trading day tries again',
    );
  });

  it('still logs the failure when the runs of the day cannot be read', async () => {
    fileLoadedOn.mockRejectedValue(new Error('connection lost'));

    await run(() => Promise.resolve(outcome('FAILED')));

    expect(logger.error).toHaveBeenCalledWith(
      outcome('FAILED'),
      expect.stringContaining('runs of today not read: connection lost'),
    );
  });
});
