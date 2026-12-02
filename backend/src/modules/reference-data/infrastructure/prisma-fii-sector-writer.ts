import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../shared/infrastructure/prisma/prisma.service';
import {
  type CatalogFii,
  FII_SECTOR_PARENT,
  type FiiSectorAssignment,
  type FiiSectorResult,
  FiiSectorWriter,
} from '../domain/fii-sector';

const OPTIONS = {
  isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
  maxWait: 30_000,
  timeout: 60_000,
};

/**
 * D67 in SQL, one transaction, every statement on the same `tx`. Sectors by (parent, name), never by id: the seed fixes
 * the ids of some, the others are created here when first needed.
 */
@Injectable()
export class PrismaFiiSectorWriter extends FiiSectorWriter {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  catalogFiis(): Promise<CatalogFii[]> {
    return this.prisma.$queryRaw<CatalogFii[]>`
      SELECT a.ticker, a.isin, a.issuer_id::text AS "issuerId", i.cnpj AS "issuerCnpj"
      FROM assets a JOIN issuers i ON i.id = a.issuer_id
      WHERE a.type = 'FII' AND a.ticker IS NOT NULL AND a.isin IS NOT NULL
      ORDER BY a.ticker`;
  }

  assign(
    assignments: readonly FiiSectorAssignment[],
  ): Promise<FiiSectorResult> {
    if (assignments.length === 0) {
      return Promise.resolve({ sectorsWritten: 0, cnpjsWritten: 0 });
    }
    const ids = assignments.map((a) => a.issuerId);
    const segments = assignments.map((a) => a.segment);
    return this.prisma.$transaction(async (tx) => {
      // A top-level sector has parent NULL, which the unique (parent_id, name) does not cover: serialize the creation.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('fii-sectors'))`;
      await tx.$executeRaw`
        INSERT INTO sectors (name)
        SELECT ${FII_SECTOR_PARENT}
        WHERE NOT EXISTS (SELECT 1 FROM sectors WHERE parent_id IS NULL AND name = ${FII_SECTOR_PARENT})`;
      const [{ parentId }] = await tx.$queryRaw<{ parentId: string }[]>`
        SELECT id::text AS "parentId" FROM sectors WHERE parent_id IS NULL AND name = ${FII_SECTOR_PARENT}`;
      await tx.$executeRaw`
        INSERT INTO sectors (parent_id, name)
        SELECT DISTINCT ${parentId}::uuid, v.name
        FROM unnest(${segments}::text[]) AS v(name)
        ON CONFLICT (parent_id, name) DO NOTHING`;

      // Only an empty sector or one of the FII segments is replaced: a B3 sector stays.
      const sectorsWritten = await tx.$executeRaw`
        UPDATE issuers i SET sector_id = s.id
        FROM unnest(${ids}::uuid[], ${segments}::text[]) AS v(issuer_id, segment)
        JOIN sectors s ON s.parent_id = ${parentId}::uuid AND s.name = v.segment
        WHERE i.id = v.issuer_id
          AND i.sector_id IS DISTINCT FROM s.id
          AND (i.sector_id IS NULL
               OR i.sector_id IN (SELECT id FROM sectors WHERE parent_id = ${parentId}::uuid))`;

      // The CNPJ of the report, into an issuer without one, when no issuer has it (issuers.cnpj is unique).
      const cnpjsWritten = await tx.$executeRaw`
        UPDATE issuers i SET cnpj = v.cnpj
        FROM (
          SELECT DISTINCT ON (cnpj) issuer_id, cnpj
          FROM unnest(${ids}::uuid[], ${assignments.map((a) => a.cnpj)}::text[]) AS u(issuer_id, cnpj)
          ORDER BY cnpj, issuer_id
        ) v
        WHERE i.id = v.issuer_id AND i.cnpj IS NULL
          AND NOT EXISTS (SELECT 1 FROM issuers o WHERE o.cnpj = v.cnpj)`;
      return { sectorsWritten, cnpjsWritten };
    }, OPTIONS);
  }
}
