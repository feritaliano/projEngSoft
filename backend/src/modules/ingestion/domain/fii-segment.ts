import type {
  CatalogFii,
  FiiSectorAssignment,
  FiiSegment,
} from '../../reference-data/domain/fii-sector';
import {
  type CvmRejectedLine,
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

/**
 * D67 (b) a specific Segmento_Atuacao, and (c) the generic ones, Híbrido. Any other value (renamed by the CVM, badly
 * encoded) is unknown: the FII is skipped as UNKNOWN_SEGMENT rather than guessed.
 */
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
  ['Multicategoria', 'Híbrido'],
  ['Outros', 'Híbrido'],
  ['Híbrido', 'Híbrido'],
  ['Títulos e Val. Mob.', 'Híbrido'],
  ['', 'Híbrido'],
]);

/**
 * The segment of a FII by D67, in the order of database/scripts/fii-segments.mjs: (a) composition, more than half of
 * the total assets in real estate credit → Papel, in quotas of FIIs → FOF; then the correction by ticker; then the
 * declared segment, specific or generic (Híbrido). Composition counts only with positive total assets: a fund reporting
 * zero or negative totals has no composition to speak of. Null: the declared segment is unknown.
 */
export function fiiSegment(
  ticker: string,
  declaredSegment: string,
  balance: Pick<FiiBalanceRow, 'total' | 'paper' | 'fof'>,
): FiiSegment | null {
  const { total, paper, fof } = balance;
  if (total.gt(0)) {
    if (paper.times(2).gt(total)) return 'Papel';
    if (fof.times(2).gt(total)) return 'FOF';
  }
  return (
    FII_SEGMENT_CORRECTIONS.get(ticker) ?? DECLARED.get(declaredSegment) ?? null
  );
}

/** Why a FII of the catalog keeps the sector it had. */
export type FiiSkipReason =
  /** No latest report carries its ISIN, nor its root (FII without monthly report, D67). */
  | 'NO_REPORT'
  /**
   * Its ISIN (or, without it, its root) is in the latest report of more than one fund, the issuer has no CNPJ to choose,
   * and more than one of them, or none, is listed on the B3.
   */
  | 'AMBIGUOUS_ISIN'
  /** The issuer has a CNPJ and no latest report with the ISIN, nor with its root, is of that CNPJ. */
  | 'CNPJ_MISMATCH'
  /** The CVM files have a rejected line of its fund as recent as the report found: it may be the latest one. */
  | 'REJECTED_REPORT'
  /** The report has no line in inf_mensal_fii_ativo_passivo. */
  | 'NO_BALANCE'
  /** Segmento_Atuacao is none of D67 (b) and (c), and neither the composition nor a correction decides. */
  | 'UNKNOWN_SEGMENT'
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
  /** The distinct unknown Segmento_Atuacao values (UNKNOWN_SEGMENT). */
  readonly unknownSegments: string[];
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

interface Linked {
  readonly report: FiiGeneralRow;
  readonly byRoot: boolean;
}

/**
 * The report of a FII among the latest reports whose Codigo_ISIN is the asset's ISIN (an administrator sometimes types
 * the ISIN of another fund, so a stale or wrong one can repeat), else those of its root. The issuer's CNPJ, when known,
 * decides, in the exact ones and then in the root; else the only candidate, or the only one listed on the B3.
 */
function reportOf(
  fii: CatalogFii,
  exact: readonly FiiGeneralRow[] | undefined,
  root: readonly FiiGeneralRow[] | undefined,
): Linked | FiiSkipReason {
  if (fii.issuerCnpj !== null) {
    const ofIssuer = (c: FiiGeneralRow) => c.cnpj === fii.issuerCnpj;
    const report = exact?.find(ofIssuer);
    if (report) return { report, byRoot: false };
    const rooted = root?.find(ofIssuer);
    if (rooted) return { report: rooted, byRoot: true };
    // The root group holds the exact candidates too.
    return root ? 'CNPJ_MISMATCH' : 'NO_REPORT';
  }
  const candidates = exact ?? root;
  if (!candidates) return 'NO_REPORT';
  const narrowed =
    candidates.length > 1 ? candidates.filter((c) => c.listed) : candidates;
  return narrowed.length === 1
    ? { report: narrowed[0], byRoot: !exact }
    : 'AMBIGUOUS_ISIN';
}

/** A rejected line of the fund of the report, of the same month or later (unless an older version of it). */
const rejectedSince = (
  report: FiiGeneralRow,
  rejected: readonly CvmRejectedLine[],
) =>
  rejected.some(
    (r) =>
      r.cnpj === report.cnpj &&
      r.referenceDate !== undefined &&
      (r.referenceDate > report.referenceDate ||
        (r.referenceDate === report.referenceDate &&
          !(r.version !== undefined && r.version < report.version))),
  );

/**
 * The segment of each FII of the catalog from the CVM monthly reports (D67), linked by ISIN; a FII no report carries
 * the ISIN of is linked by its root, with the same choice among the candidates.
 */
export function classifyFiis(
  catalog: readonly CatalogFii[],
  general: readonly FiiGeneralRow[],
  balances: readonly FiiBalanceRow[],
  rejected: readonly CvmRejectedLine[] = [],
): FiiClassification {
  const latest = [...latestReports(general).values()];
  const byIsin = grouped(latest, (isin) => isin);
  const byRoot = grouped(latest, rootOf);
  const balanceOf = new Map(balances.map((b) => [reportKey(b), b]));

  const byIssuer = new Map<
    string,
    FiiSectorAssignment & { tickers: string[]; rootTickers: string[] }
  >();
  const conflicting = new Set<string>();
  const unknownSegments = new Set<string>();
  const skipped: FiiClassification['skipped'] = [];
  const skip = (ticker: string, reason: FiiSkipReason) =>
    skipped.push({ ticker, reason });
  for (const fii of catalog) {
    const linked = reportOf(
      fii,
      byIsin.get(fii.isin),
      byRoot.get(rootOf(fii.isin)),
    );
    if (typeof linked === 'string') {
      skip(fii.ticker, linked);
      continue;
    }
    const { report, byRoot: root } = linked;
    if (rejectedSince(report, rejected)) {
      skip(fii.ticker, 'REJECTED_REPORT');
      continue;
    }
    const balance = balanceOf.get(reportKey(report));
    if (!balance) {
      skip(fii.ticker, 'NO_BALANCE');
      continue;
    }
    const segment = fiiSegment(fii.ticker, report.declaredSegment, balance);
    if (segment === null) {
      unknownSegments.add(report.declaredSegment);
      skip(fii.ticker, 'UNKNOWN_SEGMENT');
      continue;
    }
    const other = byIssuer.get(fii.issuerId);
    if (other && (other.segment !== segment || other.cnpj !== report.cnpj)) {
      conflicting.add(fii.issuerId);
      skip(fii.ticker, 'ISSUER_CONFLICT');
      continue;
    }
    const entry = other ?? {
      issuerId: fii.issuerId,
      segment,
      cnpj: report.cnpj,
      tickers: [],
      rootTickers: [],
    };
    entry.tickers.push(fii.ticker);
    if (root) entry.rootTickers.push(fii.ticker);
    byIssuer.set(fii.issuerId, entry);
  }
  const assignments: FiiSectorAssignment[] = [];
  const linkedByRoot: string[] = [];
  for (const { tickers, rootTickers, ...assignment } of byIssuer.values()) {
    if (conflicting.has(assignment.issuerId)) {
      for (const ticker of tickers) skip(ticker, 'ISSUER_CONFLICT');
      continue;
    }
    assignments.push(assignment);
    linkedByRoot.push(...rootTickers);
  }
  return {
    assignments,
    skipped,
    linkedByRoot,
    unknownSegments: [...unknownSegments],
  };
}
