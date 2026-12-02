/** First level of the FII segments in sectors (D67); each segment is a child of it, found by (parent, name). */
export const FII_SECTOR_PARENT = 'Fundos Imobiliários';

/** The segments of D67, with the names of the seed (children of FII_SECTOR_PARENT in sectors). */
export const FII_SEGMENTS = [
  'Papel',
  'FOF',
  'Logística',
  'Shoppings',
  'Varejo',
  'Lajes Corporativas',
  'Residencial',
  'Hospital',
  'Hotel',
  'Educacional',
  'Híbrido',
] as const;

export type FiiSegment = (typeof FII_SEGMENTS)[number];

/** A FII of the catalog with an ISIN, and its issuer. */
export interface CatalogFii {
  readonly ticker: string;
  readonly isin: string;
  readonly issuerId: string;
  /** 14 digits, or null when the issuer has none yet. */
  readonly issuerCnpj: string | null;
}

/** The segment of an issuer, and the CNPJ of the CVM report it came from. */
export interface FiiSectorAssignment {
  readonly issuerId: string;
  readonly segment: FiiSegment;
  /** 14 digits; written only into an issuer without CNPJ, when no other issuer has it. */
  readonly cnpj: string;
}

export interface FiiSectorResult {
  /** Issuers whose sector changed. */
  readonly sectorsWritten: number;
  readonly cnpjsWritten: number;
}

/**
 * Port: the FII segment of the issuers (D67; reference-data owns sectors and issuers, arquitetura 7.2). `assign` is one
 * transaction: it creates the parent and the segments it needs, and sets an issuer's sector only when it is empty or
 * already a segment of FIIs, never over a B3 sector. A sector already equal is not written again.
 */
export abstract class FiiSectorWriter {
  abstract catalogFiis(): Promise<CatalogFii[]>;

  abstract assign(
    assignments: readonly FiiSectorAssignment[],
  ): Promise<FiiSectorResult>;
}
