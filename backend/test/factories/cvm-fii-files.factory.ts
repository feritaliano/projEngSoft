import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { crc32, deflateRawSync } from 'node:zlib';

const FIXTURES = resolve(__dirname, '..', 'fixtures');
const read = (name: string) =>
  new TextDecoder('latin1').decode(readFileSync(resolve(FIXTURES, name)));

/**
 * Reduced excerpts of the real CVM monthly report of FIIs of 2026 (inf_mensal_fii_2026.zip, dados.cvm.gov.br, as of
 * 24/10/2026; Latin-1, CRLF), reports of 07 to 09/2026 of: the funds of the seed FIIs (MXRF11, HGLG11, XPML11, KNRI11,
 * VISC11, BTLG11, HGRU11, KNCR11 and the FII Opportunity, issuer of FTCE11, without asset), the fund of HGBS11 (in the
 * catalog excerpt, not in the seed) and the Peninsula FII, whose report of 07/2026 carries the ISIN of XPML11 and the
 * later ones another ISIN.
 */
export const CVM_GENERAL_2026 = read('inf_mensal_fii_geral_2026.sample.csv');
export const CVM_BALANCE_2026 = read(
  'inf_mensal_fii_ativo_passivo_2026.sample.csv',
);

/** A line of the excerpt by CNPJ (with punctuation) and Data_Referencia. */
export function cvmLine(text: string, cnpj: string, date: string): string {
  const line = text
    .split('\r\n')
    .find((l) => l.split(';').includes(cnpj) && l.includes(`;${date};`));
  if (!line) throw new Error(`${cnpj} ${date} is not in the CVM excerpt`);
  return line;
}

/** The header and the given lines, as the CVM writes them. */
export function cvmCsv(text: string, lines: readonly string[]): string {
  return [text.split('\r\n')[0], ...lines, ''].join('\r\n');
}

/** A ZIP as the CVM publishes it: one deflated entry per file, names in Latin-1. */
export function zipOf(entries: Record<string, string>): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(entries)) {
    const nameBytes = Buffer.from(name, 'latin1');
    const data = Buffer.from(text, 'latin1');
    const deflated = deflateRawSync(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc32(data), 14);
    local.writeUInt32LE(deflated.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(crc32(data), 16);
    central.writeUInt32LE(deflated.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, nameBytes, deflated);
    centrals.push(central, nameBytes);
    offset += 30 + nameBytes.length + deflated.length;
  }
  const directory = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(Object.keys(entries).length, 8);
  eocd.writeUInt16LE(Object.keys(entries).length, 10);
  eocd.writeUInt32LE(directory.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, eocd]);
}

/** The ZIP of a year with its two files (and the complement, which is not read). */
export function cvmFiiZip(
  year: number,
  general = CVM_GENERAL_2026,
  balance = CVM_BALANCE_2026,
): Buffer {
  return zipOf({
    [`inf_mensal_fii_ativo_passivo_${year}.csv`]: balance,
    [`inf_mensal_fii_complemento_${year}.csv`]: 'CNPJ_Fundo_Classe\r\n',
    [`inf_mensal_fii_geral_${year}.csv`]: general,
  });
}
