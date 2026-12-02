import { Logger } from '@nestjs/common';
import {
  CVM_BALANCE_2026,
  CVM_GENERAL_2026,
  cvmCsv,
  cvmFiiZip,
  cvmLine,
  zipOf,
} from '../../../../test/factories/cvm-fii-files.factory';
import {
  FakeMarketSources,
  FakeSourceLocks,
  InMemoryFiiSectorWriter,
  InMemoryIngestionRuns,
  InMemoryRawFiles,
} from '../../../../test/fakes/ingestion-fakes';
import { LocalDate } from '../../../shared/domain/local-date';
import { IngestFiiSegments } from './ingest-fii-segments.use-case';
import { IngestionRunner } from './ingestion-runner';

const day = (iso: string) => LocalDate.parse(iso);
const HGBS = '08.431.747/0001-06';
const zipDownload = (year: number, bytes = cvmFiiZip(year)) => ({
  fileName: `inf_mensal_fii_${year}.zip`,
  bytes,
});
/** The 2026 excerpt moved to another year (file names and Data_Referencia). */
const excerptOf = (year: number) =>
  cvmFiiZip(
    year,
    CVM_GENERAL_2026.replaceAll(';2026-', `;${year}-`),
    CVM_BALANCE_2026.replaceAll(';2026-', `;${year}-`),
  );

describe('IngestFiiSegments (D67, fakes)', () => {
  let sources: FakeMarketSources;
  let raw: InMemoryRawFiles;
  let runs: InMemoryIngestionRuns;
  let writer: InMemoryFiiSectorWriter;
  let ingest: IngestFiiSegments;

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation();
    jest.spyOn(Logger.prototype, 'error').mockImplementation();
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    sources = new FakeMarketSources();
    raw = new InMemoryRawFiles();
    runs = new InMemoryIngestionRuns();
    writer = new InMemoryFiiSectorWriter([
      {
        ticker: 'HGBS11',
        isin: 'BRHGBSCTF000',
        issuerId: 'hgbs',
        issuerCnpj: null,
      },
      {
        ticker: 'NONE11',
        isin: 'BRNONECTF000',
        issuerId: 'none',
        issuerCnpj: null,
      },
    ]);
    ingest = new IngestFiiSegments(
      new IngestionRunner(new FakeSourceLocks(), runs),
      sources,
      raw,
      writer,
      runs,
    );
  });

  afterEach(() => jest.restoreAllMocks());

  it('downloads the year of the day, keeps it in the bronze zone and assigns the segments', async () => {
    sources.answers.set('cvm-fii:2026', zipDownload(2026));

    const outcome = await ingest.daily(day('2026-11-30'));

    expect(sources.calls).toEqual(['cvm-fii:2026']);
    expect(outcome).toMatchObject({
      source: 'CVM_FII_MONTHLY',
      status: 'SUCCEEDED',
      referenceDate: '2026-09-01',
      rowsRead: 66,
      rowsWritten: 1,
      rowsRejected: 0,
      file: expect.stringMatching(/^cvm-fii\/2026\/inf_mensal_fii_2026\.zip_/),
    });
    expect(writer.assigned).toEqual([
      [{ issuerId: 'hgbs', segment: 'Shoppings', cnpj: '08431747000106' }],
    ]);
    expect(Logger.prototype.log).toHaveBeenCalledWith(
      expect.objectContaining({
        classified: 1,
        linkedByRoot: { count: 0, examples: [] },
        skipped: { NO_REPORT: { count: 1, examples: ['NONE11'] } },
      }),
      'FII segments',
    );
  });

  it('is not skipped by hash: the same file again assigns again (a FII loaded since then gets its segment)', async () => {
    sources.answers.set('cvm-fii:2026', zipDownload(2026));

    await ingest.daily(day('2026-11-30'));
    const again = await ingest.daily(day('2026-12-01'));

    expect(again).toMatchObject({ status: 'SUCCEEDED', alreadyLoaded: false });
    expect(writer.assigned).toHaveLength(2);
  });

  it('in January also reads the previous year: a fund without report in the new year keeps its latest one', async () => {
    // 2027 holds only the report of 01/2027 of HGBS11's fund, now all in CRI; VISC11's latest stays in 2026.
    writer.fiis.push({
      ticker: 'VISC11',
      isin: 'BRVISCCTF005',
      issuerId: 'visc',
      issuerCnpj: null,
    });
    const header = CVM_BALANCE_2026.split('\r\n')[0].split(';');
    const values = cvmLine(CVM_BALANCE_2026, HGBS, '2026-09-01').split(';');
    const set = (column: string, value: string) =>
      (values[header.indexOf(column)] = value);
    set('Data_Referencia', '2027-01-01');
    set('Total_Necessidades_Liquidez', '0');
    set('Valores_Receber', '0');
    set('Total_Investido', '1000');
    set('CRI', '1000');
    const papel = values.join(';');
    const general = cvmLine(CVM_GENERAL_2026, HGBS, '2026-09-01').replace(
      '2026-09-01',
      '2027-01-01',
    );
    sources.answers.set('cvm-fii:2026', zipDownload(2026));
    sources.answers.set(
      'cvm-fii:2027',
      zipDownload(
        2027,
        cvmFiiZip(
          2027,
          cvmCsv(CVM_GENERAL_2026, [general]),
          cvmCsv(CVM_BALANCE_2026, [papel]),
        ),
      ),
    );

    const outcome = await ingest.daily(day('2027-01-04'));

    expect(sources.calls).toEqual(['cvm-fii:2027', 'cvm-fii:2026']);
    expect(outcome).toMatchObject({
      status: 'SUCCEEDED',
      referenceDate: '2027-01-01',
      file: expect.stringMatching(/^cvm-fii\/2027\//),
    });
    expect(writer.assigned[0]).toEqual([
      expect.objectContaining({ issuerId: 'hgbs', segment: 'Papel' }),
      expect.objectContaining({ issuerId: 'visc', segment: 'Shoppings' }),
    ]);
    expect([...raw.files.keys()]).toEqual([
      expect.stringMatching(/^cvm-fii\/2026\//),
      expect.stringMatching(/^cvm-fii\/2027\//),
    ]);
  });

  it('while the year of the day has no file, reads the previous one', async () => {
    sources.answers.set('cvm-fii:2026', zipDownload(2026, excerptOf(2026)));

    const outcome = await ingest.daily(day('2027-03-01'));

    expect(sources.calls).toEqual(['cvm-fii:2027', 'cvm-fii:2026']);
    expect(outcome).toMatchObject({
      status: 'SUCCEEDED',
      file: expect.stringMatching(/^cvm-fii\/2026\//),
    });
  });

  it('ends NO_FILE when neither year has a file', async () => {
    const outcome = await ingest.daily(day('2026-11-30'));

    expect(outcome).toMatchObject({
      status: 'NO_FILE',
      referenceDate: '2026-11-30',
    });
    expect(writer.assigned).toEqual([]);
  });

  it('counts rejected lines and goes on', async () => {
    sources.answers.set(
      'cvm-fii:2026',
      zipDownload(
        2026,
        cvmFiiZip(2026, `${CVM_GENERAL_2026}broken;line\r\n`, CVM_BALANCE_2026),
      ),
    );

    const outcome = await ingest.daily(day('2026-11-30'));

    expect(outcome).toMatchObject({
      status: 'SUCCEEDED',
      rowsRead: 67,
      rowsRejected: 1,
    });
    expect(Logger.prototype.warn).toHaveBeenCalledWith(
      {
        reason: '2 fields; the header has 37',
        count: 1,
        examples: ['inf_mensal_fii_geral_2026.csv:35:?'],
      },
      'CVM lines rejected',
    );
  });

  it('skips a FII whose latest report line was rejected instead of classifying it by an older one', async () => {
    writer.fiis.push({
      ticker: 'VISC11',
      isin: 'BRVISCCTF005',
      issuerId: 'visc',
      issuerCnpj: null,
    });
    const latest = cvmLine(CVM_GENERAL_2026, HGBS, '2026-09-01');
    sources.answers.set(
      'cvm-fii:2026',
      zipDownload(
        2026,
        cvmFiiZip(
          2026,
          CVM_GENERAL_2026.replace(latest, `${latest};extra`),
          CVM_BALANCE_2026,
        ),
      ),
    );

    const outcome = await ingest.daily(day('2026-11-30'));

    expect(outcome.status).toBe('SUCCEEDED');
    expect(writer.assigned).toEqual([
      [expect.objectContaining({ issuerId: 'visc' })],
    ]);
    expect(Logger.prototype.log).toHaveBeenCalledWith(
      expect.objectContaining({
        skipped: {
          NO_REPORT: { count: 1, examples: ['NONE11'] },
          REJECTED_REPORT: { count: 1, examples: ['HGBS11'] },
        },
      }),
      'FII segments',
    );
    expect(Logger.prototype.warn).toHaveBeenCalledWith(
      expect.objectContaining({
        examples: [
          expect.stringMatching(
            /^inf_mensal_fii_geral_2026\.csv:\d+:08431747000106$/,
          ),
        ],
      }),
      'CVM lines rejected',
    );
  });

  it('warns the distinct unknown Segmento_Atuacao values and keeps those FIIs out', async () => {
    writer.fiis.push({
      ticker: 'VISC11',
      isin: 'BRVISCCTF005',
      issuerId: 'visc',
      issuerCnpj: null,
    });
    sources.answers.set(
      'cvm-fii:2026',
      zipDownload(
        2026,
        cvmFiiZip(
          2026,
          CVM_GENERAL_2026.replaceAll(';Shoppings;', ';Shopping Centers;'),
          CVM_BALANCE_2026,
        ),
      ),
    );

    const outcome = await ingest.daily(day('2026-11-30'));

    expect(outcome.status).toBe('FAILED');
    expect(Logger.prototype.warn).toHaveBeenCalledWith(
      {
        values: ['Shopping Centers'],
        fiis: { count: 2, examples: ['HGBS11', 'VISC11'] },
      },
      expect.stringContaining('Segmento_Atuacao unknown to D67'),
    );
  });

  describe('afterCatalogLoad (ingest:catalog)', () => {
    beforeEach(() => sources.answers.set('cvm-fii:2026', zipDownload(2026)));

    it('reuses the file a run of the same day left in the bronze zone, without downloading', async () => {
      const first = await ingest.daily(day('2026-11-30'));

      const outcome = await ingest.afterCatalogLoad(day('2026-11-30'));

      expect(sources.calls).toEqual(['cvm-fii:2026']);
      expect(outcome).toMatchObject({
        status: 'SUCCEEDED',
        file: first.file,
        referenceDate: '2026-09-01',
      });
      expect(writer.assigned).toHaveLength(2);
    });

    it.each([
      ['no run of the day', () => (runs.today = '2026-12-01'), '2026-12-01'],
      [
        'the file is gone from the bronze zone',
        () => raw.files.clear(),
        '2026-11-30',
      ],
      [
        'January, which needs two years',
        () => (runs.today = '2027-01-04'),
        '2027-01-04',
      ],
    ])('downloads as the daily run when %s', async (_case, change, iso) => {
      sources.answers.set('cvm-fii:2027', zipDownload(2027, excerptOf(2027)));
      await ingest.daily(day('2026-11-30'));
      change();
      sources.calls.length = 0;

      const outcome = await ingest.afterCatalogLoad(day(iso));

      expect(outcome.status).toBe('SUCCEEDED');
      expect(sources.calls.length).toBeGreaterThan(0);
    });

    it('in January downloads the new year and the previous one', async () => {
      sources.answers.set('cvm-fii:2027', zipDownload(2027, excerptOf(2027)));

      const outcome = await ingest.afterCatalogLoad(day('2027-01-04'));

      expect(sources.calls).toEqual(['cvm-fii:2027', 'cvm-fii:2026']);
      expect(outcome.status).toBe('SUCCEEDED');
    });

    it('downloads as the daily run when the bronze name of the run of the day is not of the pattern', async () => {
      const runId = await runs.start('CVM_FII_MONTHLY');
      await runs.finish(runId, {
        status: 'SUCCEEDED',
        file: {
          path: 'other.zip',
          name: 'cvm-fii/2026/other.zip',
          sha256: 'x',
        },
        referenceDate: day('2026-09-01'),
        rowsRead: 1,
        rowsWritten: 0,
        rowsRejected: 0,
      });

      const outcome = await ingest.afterCatalogLoad(day('2026-11-30'));

      expect(sources.calls).toEqual(['cvm-fii:2026']);
      expect(outcome.status).toBe('SUCCEEDED');
    });

    it('never reuses the file of a FAILED run of the day', async () => {
      sources.answers.set(
        'cvm-fii:2026',
        zipDownload(2026, cvmFiiZip(2026, cvmCsv(CVM_GENERAL_2026, []))),
      );
      const failed = await ingest.daily(day('2026-11-30'));
      sources.answers.set('cvm-fii:2026', zipDownload(2026));

      const outcome = await ingest.afterCatalogLoad(day('2026-11-30'));

      expect(failed.status).toBe('FAILED');
      expect(sources.calls).toEqual(['cvm-fii:2026', 'cvm-fii:2026']);
      expect(outcome).toMatchObject({ status: 'SUCCEEDED', rowsWritten: 1 });
    });
  });

  it.each([
    [
      'without any valid line',
      zipDownload(2026, cvmFiiZip(2026, cvmCsv(CVM_GENERAL_2026, []))),
      'general report of FIIs has no line with a valid ISIN',
    ],
    [
      'whose ISINs are all invalid',
      zipDownload(
        2026,
        cvmFiiZip(2026, CVM_GENERAL_2026.replaceAll(';BR', ';XX!')),
      ),
      'general report of FIIs has no line with a valid ISIN',
    ],
    [
      'without any valid balance line',
      zipDownload(
        2026,
        cvmFiiZip(2026, CVM_GENERAL_2026, cvmCsv(CVM_BALANCE_2026, [])),
      ),
      'balance report of FIIs has no valid line',
    ],
    [
      'that classifies no FII of the catalog',
      zipDownload(
        2026,
        cvmFiiZip(
          2026,
          CVM_GENERAL_2026.replaceAll('BRHGBSCTF000', 'BRZZZZCTF000'),
        ),
      ),
      'No FII of the catalog (2) was classified: {"NO_REPORT":2}',
    ],
    [
      'without the general file',
      zipDownload(2026, zipOf({ 'other.csv': '' })),
      'has no file inf_mensal_fii_geral_2026.csv',
    ],
  ])('fails a ZIP %s, writing nothing', async (_case, answer, message) => {
    sources.answers.set('cvm-fii:2026', answer);

    const outcome = await ingest.daily(day('2026-11-30'));

    expect(outcome.status).toBe('FAILED');
    expect(outcome.error).toContain(message);
    expect(writer.assigned).toEqual([]);
  });
});
