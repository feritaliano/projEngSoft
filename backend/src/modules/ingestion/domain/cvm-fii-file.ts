import { Decimal } from '../../../shared/domain/decimal';
import { LocalDate } from '../../../shared/domain/local-date';
import { SourceFileError } from './instruments-file';

/** One monthly report of a fund (class) in the CVM files: CNPJ, month and version. */
export interface FiiReportKey {
  /** 14 digits. */
  readonly cnpj: string;
  /** Data_Referencia, YYYY-MM-DD (first day of the month). */
  readonly referenceDate: string;
  readonly version: number;
}

/** A line of inf_mensal_fii_geral_<year>.csv. */
export interface FiiGeneralRow extends FiiReportKey {
  /** Codigo_ISIN, or null when empty or not an ISIN (the CVM files carry "0" for some funds). */
  readonly isin: string | null;
  /** Segmento_Atuacao as declared ("" when empty). */
  readonly declaredSegment: string;
  /** Mercado_Negociacao_Bolsa = "S": the quotas trade on the B3. */
  readonly listed: boolean;
}

/** The sums of D67 of a line of inf_mensal_fii_ativo_passivo_<year>.csv. */
export interface FiiBalanceRow extends FiiReportKey {
  /** Total_Necessidades_Liquidez + Total_Investido + Valores_Receber. */
  readonly total: Decimal;
  /** Real estate credit: CRI + CRI_CRA + Letras_Hipotecarias + LCI + LCI_LCA + LIG. */
  readonly paper: Decimal;
  /** Quotas of other FIIs (FII). */
  readonly fof: Decimal;
}

export interface CvmRejectedLine {
  /** 1-based line of the file. */
  readonly line: number;
  readonly reason: string;
  /** CNPJ (14 digits) and Data_Referencia of the line when both are readable: it may be the latest report of a fund. */
  readonly cnpj?: string;
  readonly referenceDate?: string;
  /** Versao, when readable too. */
  readonly version?: number;
}

export interface CvmFile<T> {
  readonly rows: T[];
  readonly rejected: CvmRejectedLine[];
}

const TOTAL = [
  'Total_Necessidades_Liquidez',
  'Total_Investido',
  'Valores_Receber',
] as const;
// CRI_CRA and LCI_LCA are single columns of the CVM 175 layout (since 08/2025): CRA and LCA come summed in.
const PAPER = [
  'CRI',
  'CRI_CRA',
  'Letras_Hipotecarias',
  'LCI',
  'LCI_LCA',
  'LIG',
] as const;
const FOF = ['FII'] as const;
const KEY = ['CNPJ_Fundo_Classe', 'Data_Referencia', 'Versao'] as const;

const CNPJ = /^\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}$/;
const VERSION = /^\d+$/;
const ISIN = /^[A-Z]{2}[A-Z0-9]{9}[0-9]$/;
const PLAIN_DECIMAL = /^-?\d+(\.\d+)?$/;

type Field = (column: string) => string;

/** A real YYYY-MM-DD date (2026-02-30 is not). */
function isDate(value: string): boolean {
  try {
    LocalDate.parse(value);
    return true;
  } catch {
    // LocalDate.parse throws only InvalidValueError: not a date, or not a real one.
    return false;
  }
}

/**
 * Reads a CSV of the CVM (";", no quotes, header on the first line). A line with another number of fields or an invalid
 * key is rejected and the rest goes on; a missing column fails the whole file (a layout change).
 */
function readCsv<T>(
  text: string,
  fileName: string,
  columns: readonly string[],
  toRow: (key: FiiReportKey, field: Field) => T | string,
): CvmFile<T> {
  const [headerLine, ...lines] = text.split(/\r?\n/);
  const header = headerLine.split(';');
  const missing = [...KEY, ...columns].filter((c) => !header.includes(c));
  if (missing.length > 0) {
    throw new SourceFileError(
      `${fileName} lacks the columns ${missing.join(', ')}: check the CVM layout`,
    );
  }
  const rows: T[] = [];
  const rejected: CvmRejectedLine[] = [];
  for (const [i, line] of lines.entries()) {
    if (line === '') continue;
    const values = line.split(';');
    const field: Field = (column) => values[header.indexOf(column)] ?? '';
    const [cnpj, referenceDate, version] = KEY.map(field);
    const validCnpj = CNPJ.test(cnpj);
    const validDate = isDate(referenceDate);
    const validVersion = VERSION.test(version);
    const key = {
      cnpj: cnpj.replace(/\D/g, ''),
      referenceDate,
      version: Number(version),
    };
    const row =
      values.length !== header.length
        ? `${values.length} fields; the header has ${header.length}`
        : !validCnpj
          ? `invalid CNPJ "${cnpj}"`
          : !validDate
            ? `invalid Data_Referencia "${referenceDate}"`
            : !validVersion
              ? `invalid Versao "${version}"`
              : toRow(key, field);
    if (typeof row !== 'string') {
      rows.push(row);
      continue;
    }
    rejected.push({
      line: i + 2,
      reason: row,
      ...(validCnpj &&
        validDate && {
          cnpj: key.cnpj,
          referenceDate,
          ...(validVersion && { version: key.version }),
        }),
    });
  }
  return { rows, rejected };
}

/** inf_mensal_fii_geral_<year>.csv (Latin-1 decoded). */
export function parseFiiGeneral(text: string): CvmFile<FiiGeneralRow> {
  return readCsv(
    text,
    'inf_mensal_fii_geral',
    ['Codigo_ISIN', 'Segmento_Atuacao', 'Mercado_Negociacao_Bolsa'],
    (key, field) => {
      const isin = field('Codigo_ISIN');
      return {
        ...key,
        isin: ISIN.test(isin) ? isin : null,
        declaredSegment: field('Segmento_Atuacao'),
        listed: field('Mercado_Negociacao_Bolsa') === 'S',
      };
    },
  );
}

/** inf_mensal_fii_ativo_passivo_<year>.csv; an empty value is zero, any other non-decimal value rejects the line. */
export function parseFiiBalance(text: string): CvmFile<FiiBalanceRow> {
  return readCsv(
    text,
    'inf_mensal_fii_ativo_passivo',
    [...TOTAL, ...PAPER, ...FOF],
    (key, field) => {
      const sums: Decimal[] = [];
      for (const group of [TOTAL, PAPER, FOF]) {
        let sum = new Decimal(0);
        for (const column of group) {
          const value = field(column);
          if (value === '') continue;
          if (!PLAIN_DECIMAL.test(value)) {
            return `${column} is not a decimal: "${value}"`;
          }
          sum = sum.plus(value);
        }
        sums.push(sum);
      }
      const [total, paper, fof] = sums;
      return { ...key, total, paper, fof };
    },
  );
}

export const reportKey = (row: FiiReportKey) =>
  `${row.cnpj}|${row.referenceDate}|${row.version}`;

/** The latest report of each fund: greatest Data_Referencia, then greatest Versao (D67). */
export function latestReports<T extends FiiReportKey>(
  rows: readonly T[],
): Map<string, T> {
  const latest = new Map<string, T>();
  for (const row of rows) {
    const current = latest.get(row.cnpj);
    if (
      !current ||
      row.referenceDate > current.referenceDate ||
      (row.referenceDate === current.referenceDate &&
        row.version > current.version)
    ) {
      latest.set(row.cnpj, row);
    }
  }
  return latest;
}
