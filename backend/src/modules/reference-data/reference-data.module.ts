import { Module } from '@nestjs/common';
import { AssetDirectory, BrokerDirectory } from './application/directories';
import { GetAsset } from './application/get-asset.use-case';
import { ListBrokers } from './application/list-brokers.use-case';
import { SearchAssets } from './application/search-assets.use-case';
import { AssetCatalog, BrokerCatalog } from './domain/catalog';
import { CatalogWriter } from './domain/catalog-entry';
import { FiiSectorWriter } from './domain/fii-sector';
import { PrismaAssetCatalog } from './infrastructure/prisma-asset-catalog';
import { PrismaBrokerCatalog } from './infrastructure/prisma-broker-catalog';
import { PrismaCatalogWriter } from './infrastructure/prisma-catalog-writer';
import { PrismaFiiSectorWriter } from './infrastructure/prisma-fii-sector-writer';
import {
  AssetsController,
  BrokersController,
} from './presentation/reference-data.controller';

/**
 * Catalog (arquitetura 7.2). Read-only for the API in S1: brokers come from the seed; sectors from the seed, plus
 * "Fundos Imobiliários" and the FII segments FiiSectorWriter creates when first needed (D67); issuers and assets from
 * the seed and the B3 catalog load (K5, through CatalogWriter); the FII segment of issuers from the CVM monthly report
 * (D67, through FiiSectorWriter). Other modules read it only through AssetDirectory, BrokerDirectory and GetAsset (the
 * asset page, C2 and C3).
 */
@Module({
  controllers: [AssetsController, BrokersController],
  providers: [
    SearchAssets,
    GetAsset,
    ListBrokers,
    AssetDirectory,
    BrokerDirectory,
    { provide: AssetCatalog, useClass: PrismaAssetCatalog },
    { provide: BrokerCatalog, useClass: PrismaBrokerCatalog },
    { provide: CatalogWriter, useClass: PrismaCatalogWriter },
    { provide: FiiSectorWriter, useClass: PrismaFiiSectorWriter },
  ],
  exports: [
    AssetDirectory,
    BrokerDirectory,
    CatalogWriter,
    FiiSectorWriter,
    GetAsset,
  ],
})
export class ReferenceDataModule {}
