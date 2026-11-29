import { Module } from '@nestjs/common';
import { Clock } from '../../shared/domain/clock';
import { SystemClock } from '../../shared/infrastructure/system-clock';
import { MarketDataModule } from '../market-data/market-data.module';
import { PortfoliosModule } from '../portfolios/portfolios.module';
import { ReferenceDataModule } from '../reference-data/reference-data.module';
import { CreateOperation } from './application/create-operation.use-case';
import { DeleteOperation } from './application/delete-operation.use-case';
import { GetAssetMarket } from './application/get-asset-market.use-case';
import { GetOperation } from './application/get-operation.use-case';
import { GetPortfolioAllocation } from './application/get-portfolio-allocation.use-case';
import { GetPortfolioHistory } from './application/get-portfolio-history.use-case';
import { GetPortfolioSummary } from './application/get-portfolio-summary.use-case';
import { ListOperations } from './application/list-operations.use-case';
import { ListPositions } from './application/list-positions.use-case';
import { OperationDrafts } from './application/operation-drafts';
import { PreviewOperation } from './application/preview-operation.use-case';
import { UpdateOperation } from './application/update-operation.use-case';
import { OperationHistory } from './domain/operation-history';
import { OperationStore } from './domain/operation-store';
import { PrismaOperationHistory } from './infrastructure/prisma-operation-history';
import { PrismaOperationStore } from './infrastructure/prisma-operation-store';
import { OperationsReadModule } from './operations-read.module';
import { AssetMarketController } from './presentation/asset-market.controller';
import { OperationsController } from './presentation/operations.controller';
import { PositionsController } from './presentation/positions.controller';

/**
 * Operations and the positions derived from them (owns the operations table, arquitetura 7.2). Imports portfolios for ownership and the
 * catalog for assets and brokers; portfolios imports only OperationsReadModule, so there is no cycle.
 */
@Module({
  imports: [
    PortfoliosModule,
    OperationsReadModule,
    ReferenceDataModule,
    MarketDataModule,
  ],
  controllers: [
    OperationsController,
    PositionsController,
    AssetMarketController,
  ],
  providers: [
    ListOperations,
    GetOperation,
    CreateOperation,
    UpdateOperation,
    DeleteOperation,
    PreviewOperation,
    ListPositions,
    GetPortfolioSummary,
    GetPortfolioAllocation,
    GetPortfolioHistory,
    GetAssetMarket,
    OperationDrafts,
    { provide: OperationStore, useClass: PrismaOperationStore },
    { provide: OperationHistory, useClass: PrismaOperationHistory },
    { provide: Clock, useClass: SystemClock },
  ],
})
export class OperationsModule {}
