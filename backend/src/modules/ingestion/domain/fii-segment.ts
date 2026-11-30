import type {
  CatalogFii,
  FiiSectorAssignment,
  FiiSegment,
} from '../../reference-data/domain/fii-sector';
import {
  type FiiBalanceRow,
  type FiiGeneralRow,
  latestReports,
  reportKey,
} from './cvm-fii-file';

/**
 * D67 (d): brick FIIs that declare "Multicategoria" or "Outros" and whose type of use the CVM files cannot tell (the
 * quarterly report does not carry it). Short on purpose; add a ticker here with the reason.
 */
export const FII_SEGMENT_CORRECTIONS: ReadonlyMap<string, FiiSegment> = new Map(
  [
    ['HGLG11', 'Logística'], // Pátria Log: logistics warehouses
    ['BTLG11', 'Logística'], // BTG Pactual Logística: logistics warehouses
    ['HGRU11', 'Varejo'], // Pátria Renda Urbana: retail properties
  ],
);

/** D67 (b): a specific Segmento_Atuacao. Any other value (Multicategoria, Outros, Híbrido, empty...) is Híbrido. */
const DECLARED: ReadonlyMap<string, FiiSegment> = new Map([
  ['Logística', 'Logística'],
  ['Shoppings', 'Shoppings'],
  ['Varejo', 'Varejo'],
  ['Lajes Corporativas', 'Lajes Corporativas'],
  ['Escritórios', 'Lajes Corporativas'],
  ['Residencial', 'Residencial'],
  ['Hospital', 'Hospital'],
  ['Hotel', 'Hotel'],
  ['Educacional', 'Educacional'],
]);

/**
 * The segment of a FII by D67, in the order of database/scripts/fii-segments.mjs: (a) composition, more than half of
 * the total assets in real estate credit → Papel, in quotas of FIIs → FOF; then the correction by ticker; then the
 * specific declared segment; else Híbrido. Composition counts only with positive total assets: a fund reporting zero or
 * negative totals has no composition to speak of (the script would read 0 > negative as Papel).
 */
export function fiiSegment(
  ticker: string,
  declaredSegment: string,
  balance: Pick<FiiBalanceRow, 'total' | 'paper' | 'fof'>,
): FiiSegment {
  const { total, paper, fof } = balance;
  if (total.gt(0)) {
    if (paper.times(2).gt(total)) return 'Papel';
    if (fof.times(2).gt(total)) return 'FOF';
  }
  return (
    FII_SEGMENT_CORRECTIONS.get(ticker) ??
    DECLARED.get(declaredSegment) ??
    'Híbrido'
  );
}

/** Why a FII of the catalog keeps its sector as it is. */
export type FiiSkipReason =
  /** No latest report carries its ISIN, nor its root (FII without monthly report: no sector, D67). */
  | 'NO_REPORT'
  /**
   * Its ISIN (or, without it, its root) is in the latest report of more than one fund listed on the B3, and the issuer
   * has no CNPJ to choose.
   */
  | 'AMBIGUOUS_ISIN'
  /** The issuer has a CNPJ and no latest report with the ISIN is of that CNPJ. */
  | 'CNPJ_MISMATCH'
  /** The report has no line in inf_mensal_fii_ativo_passivo. */
  | 'NO_BALANCE'
  /** Two FIIs of the same issuer get different segments or reports. */
  | 'ISSUER_CONFLICT';

export interface FiiClassification {
  readonly assignments: FiiSectorAssignment[];
  readonly skipped: {
    readonly ticker: string;
    readonly reason: FiiSkipReason;
  }[];
  /** Tickers assigned by the root of the ISIN, no report carrying the ISIN itself. */
  readonly linkedByRoot: string[];
}

/**
 * Root of an ISIN: the 4 letters of the issuer code (positions 3 to 6, APXU of BRAPXUR07M14). Some funds report the
 * ISIN of a subscription receipt or of another class of the same fund instead of the traded quota.
 */
const rootOf = (isin: string) => isin.slice(2, 6);

const grouped = (
  reports: Iterable<FiiGeneralRow>,
  key: (isin: string) => string,
) => {
  const groups = new Map<string, FiiGeneralRow[]>();
  for (const report of reports) {
    if (report.isin === null) continue;
    const k = key(report.isin);
    groups.set(k, [...(groups.get(k) ?? []), report]);
  }
  return groups;
};

/**
 * The report of a FII: the latest reports whose Codigo_ISIN is the asset's ISIN (an administrator sometimes types the
 * ISIN of another fund, so a stale or wrong one can repeat). The issuer's CNPJ, when known, decides; else the only
 * candidate, or the only one listed on the B3.
 */
function reportOf(
  fii: CatalogFii,
  candidates: readonly FiiGeneralRow[],
): FiiGeneralRow | FiiSkipReason {
  if (candidates.length === 0) return 'NO_REPORT';
  if (fii.issuerCnpj !== null) {
    return candidates.find((c) => c.cnpj === fii.issuerCnpj) ?? 'CNPJ_MISMATCH';
  }
  const narrowed =
    candidates.length > 1 ? candidates.filter((c) => c.listed) : candidates;
  return narrowed.length === 1 ? narrowed[0] : 'AMBIGUOUS_ISIN';
}

/**
 * The segment of each FII of the catalog from the CVM monthly reports (D67), linked by ISIN; a FII no report carries
 * the ISIN of is linked by its root, with the same choice among the candidates.
 */
export function classifyFiis(
  catalog: readonly CatalogFii[],
  general: readonly FiiGeneralRow[],
  balances: readonly FiiBalanceRow[],
): FiiClassification {
  const latest = [...latestReports(general).values()];
  const byIsin = grouped(latest, (isin) => isin);
  const byRoot = grouped(latest, rootOf);
  const balanceOf = new Map(balances.map((b) => [reportKey(b), b]));

  const byIssuer = new Map<
    string,
    FiiSectorAssignment & { ticker: string; byRoot: boolean }
  >();
  const conflicting = new Set<string>();
  const skipped: FiiClassification['skipped'] = [];
  for (const fii of catalog) {
    const exact = byIsin.get(fii.isin);
    const report = reportOf(fii, exact ?? byRoot.get(rootOf(fii.isin)) ?? []);
    if (typeof report === 'string') {
      skipped.push({ ticker: fii.ticker, reason: report });
      continue;
    }
    const balance = balanceOf.get(reportKey(report));
    if (!balance) {
      skipped.push({ ticker: fii.ticker, reason: 'NO_BALANCE' });
      continue;
    }
    const segment = fiiSegment(fii.ticker, report.declaredSegment, balance);
    const other = byIssuer.get(fii.issuerId);
    if (other && (other.segment !== segment || other.cnpj !== report.cnpj)) {
      conflicting.add(fii.issuerId);
      skipped.push({ ticker: fii.ticker, reason: 'ISSUER_CONFLICT' });
      continue;
    }
    byIssuer.set(fii.issuerId, {
      issuerId: fii.issuerId,
      segment,
      cnpj: report.cnpj,
      ticker: fii.ticker,
      byRoot: !exact,
    });
  }
  const assignments: FiiSectorAssignment[] = [];
  const linkedByRoot: string[] = [];
  for (const { ticker, byRoot: root, ...assignment } of byIssuer.values()) {
    if (conflicting.has(assignment.issuerId)) {
      skipped.push({ ticker, reason: 'ISSUER_CONFLICT' });
      continue;
    }
    assignments.push(assignment);
    if (root) linkedByRoot.push(ticker);
  }
  return { assignments, skipped, linkedByRoot };
}
