import {
  CVM_BALANCE_2026,
  CVM_GENERAL_2026,
} from '../../../../test/factories/cvm-fii-files.factory';
import { Decimal } from '../../../shared/domain/decimal';
import type { CatalogFii } from '../../reference-data/domain/fii-sector';
import {
  type FiiBalanceRow,
  type FiiGeneralRow,
  parseFiiBalance,
  parseFiiGeneral,
} from './cvm-fii-file';
import {
  classifyFiis,
  FII_SEGMENT_CORRECTIONS,
  fiiSegment,
} from './fii-segment';

const balance = (total: string, paper = '0', fof = '0') => ({
  total: new Decimal(total),
  paper: new Decimal(paper),
  fof: new Decimal(fof),
});

describe('FII segment (D67)', () => {
  describe('fiiSegment: (a) composition, then the correction by ticker, then the declared segment, else Híbrido', () => {
    it.each([
      [
        'more than half in real estate credit',
        balance('100', '50.01'),
        'Papel',
      ],
      [
        'exactly half in credit is not more than half',
        balance('100', '50'),
        'Híbrido',
      ],
      ['more than half in FII quotas', balance('100', '0', '50.01'), 'FOF'],
      ['exactly half in FII quotas', balance('100', '0', '50'), 'Híbrido'],
      ['credit wins over quotas', balance('100', '60', '60'), 'Papel'],
      ['zero total: no composition', balance('0', '0', '0'), 'Híbrido'],
      ['negative total: no composition', balance('-10', '0', '-11'), 'Híbrido'],
    ])('%s', (_case, sums, segment) => {
      expect(fiiSegment('ABCD11', 'Multicategoria', sums)).toBe(segment);
    });

    it.each([
      ['Logística', 'Logística'],
      ['Shoppings', 'Shoppings'],
      ['Varejo', 'Varejo'],
      ['Lajes Corporativas', 'Lajes Corporativas'],
      ['Escritórios', 'Lajes Corporativas'],
      ['Residencial', 'Residencial'],
      ['Hospital', 'Hospital'],
      ['Hotel', 'Hotel'],
      ['Educacional', 'Educacional'],
      ['Multicategoria', 'Híbrido'],
      ['Outros', 'Híbrido'],
      ['Híbrido', 'Híbrido'],
      ['Títulos e Val. Mob.', 'Híbrido'],
      ['', 'Híbrido'],
      ['Agronegócio', 'Híbrido'],
    ])('(b)/(c) declared "%s" → %s', (declared, segment) => {
      expect(fiiSegment('ABCD11', declared, balance('100'))).toBe(segment);
    });

    it('(d) corrects HGLG11 and BTLG11 to Logística and HGRU11 to Varejo, over the declared segment', () => {
      expect([...FII_SEGMENT_CORRECTIONS]).toEqual([
        ['HGLG11', 'Logística'],
        ['BTLG11', 'Logística'],
        ['HGRU11', 'Varejo'],
      ]);
      expect(fiiSegment('HGLG11', 'Multicategoria', balance('1'))).toBe(
        'Logística',
      );
      expect(fiiSegment('BTLG11', 'Shoppings', balance('1'))).toBe('Logística');
      expect(fiiSegment('HGRU11', 'Outros', balance('1'))).toBe('Varejo');
    });

    it('the composition comes before the correction', () => {
      expect(fiiSegment('HGLG11', 'Logística', balance('10', '6'))).toBe(
        'Papel',
      );
    });
  });

  describe('classifyFiis', () => {
    const general = parseFiiGeneral(CVM_GENERAL_2026).rows;
    const balances = parseFiiBalance(CVM_BALANCE_2026).rows;
    const fii = (
      ticker: string,
      isin: string,
      issuerCnpj: string | null = null,
      issuerId = `issuer-${ticker}`,
    ): CatalogFii => ({ ticker, isin, issuerId, issuerCnpj });

    it('gives the seed FIIs the segments of the seed script, from the real reports of 09/2026', () => {
      const catalog = [
        fii('MXRF11', 'BRMXRFCTF008', '97521225000125'),
        fii('KNCR11', 'BRKNCRCTF000', '16706958000132'),
        fii('XPML11', 'BRXPMLCTF000', '28757546000100'),
        fii('VISC11', 'BRVISCCTF005', '17554274000125'),
        fii('HGLG11', 'BRHGLGCTF004', '11728688000147'),
        fii('BTLG11', 'BRBTLGCTF000', '11839593000109'),
        fii('HGRU11', 'BRHGRUCTF002', '29641226000153'),
        fii('KNRI11', 'BRKNRICTF007', '12005956000165'),
        fii('FTCE11', 'BRFTCECTF005', '01235622000161'),
      ];

      const { assignments, skipped } = classifyFiis(catalog, general, balances);

      expect(skipped).toEqual([]);
      expect(assignments.map((a) => [a.issuerId, a.segment])).toEqual([
        ['issuer-MXRF11', 'Papel'],
        ['issuer-KNCR11', 'Papel'],
        ['issuer-XPML11', 'Shoppings'],
        ['issuer-VISC11', 'Shoppings'],
        ['issuer-HGLG11', 'Logística'],
        ['issuer-BTLG11', 'Logística'],
        ['issuer-HGRU11', 'Varejo'],
        ['issuer-KNRI11', 'Híbrido'],
        ['issuer-FTCE11', 'Híbrido'],
      ]);
    });

    it('links a FII without CNPJ by the ISIN of the latest reports only, and hands over the CNPJ of the report', () => {
      // The Peninsula FII carried the ISIN of XPML11 in 07/2026 and another one since 08/2026.
      const { assignments } = classifyFiis(
        [fii('XPML11', 'BRXPMLCTF000'), fii('HGBS11', 'BRHGBSCTF000')],
        general,
        balances,
      );

      expect(assignments).toEqual([
        {
          issuerId: 'issuer-XPML11',
          segment: 'Shoppings',
          cnpj: '28757546000100',
        },
        {
          issuerId: 'issuer-HGBS11',
          segment: 'Shoppings',
          cnpj: '08431747000106',
        },
      ]);
    });

    describe('ISIN of more than one fund', () => {
      const report = (
        cnpj: string,
        listed: boolean,
        declaredSegment: string,
      ): FiiGeneralRow => ({
        cnpj,
        referenceDate: '2026-09-01',
        version: 1,
        isin: 'BRAAAACTF000',
        declaredSegment,
        listed,
      });
      const balanceOf = (cnpj: string): FiiBalanceRow => ({
        cnpj,
        referenceDate: '2026-09-01',
        version: 1,
        ...balance('100'),
      });
      const reports = [
        report('11111111000111', true, 'Hotel'),
        report('22222222000122', false, 'Hospital'),
        report('33333333000133', true, 'Residencial'),
      ];
      const balances3 = reports.map((r) => balanceOf(r.cnpj));

      it('takes the only one listed on the B3', () => {
        const { assignments } = classifyFiis(
          [fii('AAAA11', 'BRAAAACTF000')],
          reports.slice(0, 2),
          balances3,
        );

        expect(assignments).toEqual([
          expect.objectContaining({ segment: 'Hotel', cnpj: '11111111000111' }),
        ]);
      });

      it('skips it when more than one is listed and the issuer has no CNPJ', () => {
        const { assignments, skipped } = classifyFiis(
          [fii('AAAA11', 'BRAAAACTF000')],
          reports,
          balances3,
        );

        expect(assignments).toEqual([]);
        expect(skipped).toEqual([
          { ticker: 'AAAA11', reason: 'AMBIGUOUS_ISIN' },
        ]);
      });

      it('takes the one of the issuer CNPJ, and skips when none is', () => {
        const { assignments, skipped } = classifyFiis(
          [
            fii('AAAA11', 'BRAAAACTF000', '33333333000133'),
            fii('AAAA12', 'BRAAAACTF000', '44444444000144'),
          ],
          reports,
          balances3,
        );

        expect(assignments).toEqual([
          expect.objectContaining({ segment: 'Residencial' }),
        ]);
        expect(skipped).toEqual([
          { ticker: 'AAAA12', reason: 'CNPJ_MISMATCH' },
        ]);
      });
    });

    describe('by the root of the ISIN, when no report carries the ISIN itself', () => {
      const report = (
        cnpj: string,
        isin: string,
        listed = true,
      ): FiiGeneralRow => ({
        cnpj,
        referenceDate: '2026-09-01',
        version: 1,
        isin,
        declaredSegment: 'Hotel',
        listed,
      });
      const balanceOf = (cnpj: string): FiiBalanceRow => ({
        cnpj,
        referenceDate: '2026-09-01',
        version: 1,
        ...balance('100'),
      });
      const cnpjs = ['11111111000111', '22222222000122', '33333333000133'];
      const balances3 = cnpjs.map(balanceOf);

      it('links a FII whose fund reports the ISIN of a receipt of the same root (APXU11 and BRAPXUR07M14), and says so', () => {
        const { assignments, skipped, linkedByRoot } = classifyFiis(
          [fii('APXU11', 'BRAPXUCTF006'), fii('HGBS11', 'BRHGBSCTF000')],
          [...general, report(cnpjs[0], 'BRAPXUR07M14')],
          [...balances, ...balances3],
        );

        expect(skipped).toEqual([]);
        expect(assignments).toEqual([
          { issuerId: 'issuer-APXU11', segment: 'Hotel', cnpj: cnpjs[0] },
          expect.objectContaining({ issuerId: 'issuer-HGBS11' }),
        ]);
        expect(linkedByRoot).toEqual(['APXU11']);
      });

      it('chooses among funds of the same root as among those of the ISIN: CNPJ of the issuer, then the only listed', () => {
        const reports = [
          report(cnpjs[0], 'BRAPXUR07M14'),
          report(cnpjs[1], 'BRAPXUCTF014', false),
          report(cnpjs[2], 'BRAPXUR08M13'),
        ];

        const byCnpj = classifyFiis(
          [fii('APXU11', 'BRAPXUCTF006', cnpjs[2])],
          reports,
          balances3,
        );
        const byListing = classifyFiis(
          [fii('APXU11', 'BRAPXUCTF006')],
          reports.slice(0, 2),
          balances3,
        );

        expect(byCnpj.assignments).toEqual([
          expect.objectContaining({ cnpj: cnpjs[2] }),
        ]);
        expect(byListing.assignments).toEqual([
          expect.objectContaining({ cnpj: cnpjs[0] }),
        ]);
      });

      it('skips a root of more than one listed fund as ambiguous', () => {
        const { assignments, skipped, linkedByRoot } = classifyFiis(
          [fii('APXU11', 'BRAPXUCTF006')],
          [report(cnpjs[0], 'BRAPXUR07M14'), report(cnpjs[1], 'BRAPXUCTF014')],
          balances3,
        );

        expect(assignments).toEqual([]);
        expect(linkedByRoot).toEqual([]);
        expect(skipped).toEqual([
          { ticker: 'APXU11', reason: 'AMBIGUOUS_ISIN' },
        ]);
      });

      it('never uses the root when the ISIN itself is ambiguous', () => {
        const { skipped } = classifyFiis(
          [fii('APXU11', 'BRAPXUCTF006')],
          [
            report(cnpjs[0], 'BRAPXUCTF006'),
            report(cnpjs[1], 'BRAPXUCTF006'),
            report(cnpjs[2], 'BRAPXUR07M14'),
          ],
          balances3,
        );

        expect(skipped).toEqual([
          { ticker: 'APXU11', reason: 'AMBIGUOUS_ISIN' },
        ]);
      });
    });

    it('skips a FII whose ISIN no report has, and one whose report has no balance line', () => {
      const { assignments, skipped } = classifyFiis(
        [fii('NONE11', 'BRNONECTF000'), fii('MXRF11', 'BRMXRFCTF008')],
        // A fund without ISIN ("0" or empty in the CVM files) links to nothing.
        [...general, { ...general[0], cnpj: '99999999000199', isin: null }],
        [],
      );

      expect(assignments).toEqual([]);
      expect(skipped).toEqual([
        { ticker: 'NONE11', reason: 'NO_REPORT' },
        { ticker: 'MXRF11', reason: 'NO_BALANCE' },
      ]);
    });

    it('assigns once an issuer whose FIIs agree, and skips one whose FIIs disagree', () => {
      const { assignments, skipped } = classifyFiis(
        [
          fii('VISC11', 'BRVISCCTF005', null, 'same'),
          fii('XPML11', 'BRXPMLCTF000', null, 'same'),
          fii('MXRF11', 'BRMXRFCTF008', null, 'split'),
          fii('KNRI11', 'BRKNRICTF007', null, 'split'),
        ],
        general,
        balances,
      );

      // VISC11 and XPML11 agree on the segment but come from different funds (CNPJ): a conflict too.
      expect(assignments).toEqual([]);
      expect(skipped).toEqual([
        { ticker: 'XPML11', reason: 'ISSUER_CONFLICT' },
        { ticker: 'KNRI11', reason: 'ISSUER_CONFLICT' },
        { ticker: 'VISC11', reason: 'ISSUER_CONFLICT' },
        { ticker: 'MXRF11', reason: 'ISSUER_CONFLICT' },
      ]);

      const agreeing = classifyFiis(
        [
          fii('HGBS11', 'BRHGBSCTF000', null, 'same'),
          fii('HGBS11', 'BRHGBSCTF000', null, 'same'),
        ],
        general,
        balances,
      );
      expect(agreeing.assignments).toHaveLength(1);
      expect(agreeing.skipped).toEqual([]);
    });
  });
});
