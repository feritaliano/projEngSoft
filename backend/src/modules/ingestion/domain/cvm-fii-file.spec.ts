import {
  CVM_BALANCE_2026,
  CVM_GENERAL_2026,
  cvmCsv,
  cvmLine,
} from '../../../../test/factories/cvm-fii-files.factory';
import {
  type FiiReportKey,
  latestReports,
  parseFiiBalance,
  parseFiiGeneral,
} from './cvm-fii-file';
import { SourceFileError } from './instruments-file';

const MXRF = '97.521.225/0001-25';

describe('CVM monthly report of FIIs (D67)', () => {
  describe('parseFiiGeneral', () => {
    it('reads the real excerpt: CNPJ digits, month, version, ISIN, declared segment in Latin-1 and listing', () => {
      const { rows, rejected } = parseFiiGeneral(CVM_GENERAL_2026);

      expect(rejected).toEqual([]);
      expect(rows).toHaveLength(33);
      expect(
        rows.find(
          (r) =>
            r.cnpj === '97521225000125' && r.referenceDate === '2026-09-01',
        ),
      ).toEqual({
        cnpj: '97521225000125',
        referenceDate: '2026-09-01',
        version: 1,
        isin: 'BRMXRFCTF008',
        declaredSegment: 'Logística',
        listed: true,
      });
    });

    it('takes an ISIN that is "0" or empty as none, and an empty segment as empty', () => {
      const line = cvmLine(CVM_GENERAL_2026, MXRF, '2026-09-01').split(';');
      line[8] = '0'; // Codigo_ISIN
      line[13] = ''; // Segmento_Atuacao
      line[18] = 'N'; // Mercado_Negociacao_Bolsa
      const blank = [...line];
      blank[8] = '';

      const { rows } = parseFiiGeneral(
        cvmCsv(CVM_GENERAL_2026, [line.join(';'), blank.join(';')]),
      );

      expect(rows.map((r) => [r.isin, r.declaredSegment, r.listed])).toEqual([
        [null, '', false],
        [null, '', false],
      ]);
    });

    const fund = { cnpj: '97521225000125', referenceDate: '2026-09-01' };
    it.each([
      [
        'another number of fields',
        (l: string) => `${l};extra`,
        { reason: '38 fields; the header has 37', ...fund, version: 1 },
      ],
      [
        'fewer fields',
        (l: string) => l.split(';').slice(0, 3).join(';'),
        { reason: '3 fields; the header has 37', ...fund },
      ],
      [
        'an invalid CNPJ',
        (l: string) => l.replace(MXRF, '97521225'),
        { reason: 'invalid CNPJ "97521225"' },
      ],
      [
        'an invalid Data_Referencia',
        (l: string) => l.replace('2026-09-01', '09/2026'),
        { reason: 'invalid Data_Referencia "09/2026"' },
      ],
      [
        'an impossible Data_Referencia',
        (l: string) => l.replace('2026-09-01', '2026-02-30'),
        { reason: 'invalid Data_Referencia "2026-02-30"' },
      ],
      [
        'an invalid Versao',
        (l: string) => l.replace(';2026-09-01;1;', ';2026-09-01;v1;'),
        { reason: 'invalid Versao "v1"', ...fund },
      ],
    ])(
      'rejects a line with %s, with its line number and fund when readable, and keeps the others',
      (_case, change, rejection) => {
        const good = cvmLine(CVM_GENERAL_2026, MXRF, '2026-08-01');
        const bad = change(cvmLine(CVM_GENERAL_2026, MXRF, '2026-09-01'));

        const { rows, rejected } = parseFiiGeneral(
          cvmCsv(CVM_GENERAL_2026, [good, bad]),
        );

        expect(rows).toHaveLength(1);
        expect(rejected).toEqual([{ line: 3, ...rejection }]);
      },
    );

    it('fails the whole file when a column is missing (layout change)', () => {
      const text = CVM_GENERAL_2026.replace('Codigo_ISIN', 'ISIN');

      expect(() => parseFiiGeneral(text)).toThrow(SourceFileError);
      expect(() => parseFiiGeneral(text)).toThrow(
        'inf_mensal_fii_geral lacks the columns Codigo_ISIN',
      );
      expect(() => parseFiiGeneral('')).toThrow(/lacks the columns/);
    });
  });

  describe('parseFiiBalance', () => {
    it('sums total, real estate credit and FII quotas of the real excerpt as decimals', () => {
      const { rows, rejected } = parseFiiBalance(CVM_BALANCE_2026);

      expect(rejected).toEqual([]);
      expect(rows).toHaveLength(33);
      const mxrf = rows.find(
        (r) => r.cnpj === '97521225000125' && r.referenceDate === '2026-09-01',
      )!;
      // More than half in CRI: the reason MXRF11 is Papel (D67).
      expect(mxrf.paper.times(2).gt(mxrf.total)).toBe(true);
      expect(mxrf.total.isPositive()).toBe(true);
    });

    it('takes an empty value as zero and keeps every decimal place (no float)', () => {
      const header = CVM_BALANCE_2026.split('\r\n')[0].split(';');
      const values = header.map(() => '');
      const set = (column: string, value: string) =>
        (values[header.indexOf(column)] = value);
      set('CNPJ_Fundo_Classe', '00.000.000/0001-91');
      set('Data_Referencia', '2026-09-01');
      set('Versao', '1');
      set('Total_Investido', '0.1');
      set('Valores_Receber', '0.2');
      set('CRI', '0.1');
      set('LCI_LCA', '-0.05');
      set('FII', '0.3');

      const [row] = parseFiiBalance(
        cvmCsv(CVM_BALANCE_2026, [values.join(';')]),
      ).rows;

      expect(row.total.toString()).toBe('0.3');
      expect(row.paper.toString()).toBe('0.05');
      expect(row.fof.toString()).toBe('0.3');
    });

    it('rejects a line with a value that is not a decimal', () => {
      const line = cvmLine(CVM_BALANCE_2026, MXRF, '2026-09-01').replace(
        /^([^;]*;[^;]*;[^;]*;)[^;]*/,
        '$11,5',
      );

      const { rows, rejected } = parseFiiBalance(
        cvmCsv(CVM_BALANCE_2026, [line]),
      );

      expect(rows).toEqual([]);
      expect(rejected).toEqual([
        {
          line: 2,
          reason: 'Total_Necessidades_Liquidez is not a decimal: "1,5"',
          cnpj: '97521225000125',
          referenceDate: '2026-09-01',
          version: 1,
        },
      ]);
    });
  });

  describe('latestReports', () => {
    const report = (
      cnpj: string,
      referenceDate: string,
      version: number,
    ): FiiReportKey => ({ cnpj, referenceDate, version });

    it('keeps the greatest Data_Referencia, then the greatest Versao, per fund', () => {
      const latest = latestReports([
        report('1', '2026-08-01', 3),
        report('1', '2026-09-01', 1),
        report('1', '2026-09-01', 2),
        report('1', '2026-09-01', 1),
        report('1', '2026-07-01', 9),
        report('2', '2026-05-01', 1),
      ]);

      expect([...latest.values()]).toEqual([
        report('1', '2026-09-01', 2),
        report('2', '2026-05-01', 1),
      ]);
    });
  });
});
