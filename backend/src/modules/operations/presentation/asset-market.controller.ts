import { Controller, Get, HttpStatus, Param, Query } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { ProblemException } from '../../../shared/presentation/problem-details';
import { ApiProblemResponse } from '../../../shared/presentation/problem-details.dto';
import { AssetNotFoundError } from '../../reference-data/domain/catalog';
import { GetAssetMarket } from '../application/get-asset-market.use-case';
import {
  AssetPerformanceDto,
  AssetPeriodQueryDto,
  AssetQuotesDto,
} from './market.dto';

const MARKET =
  'From the closes loaded up to the last close date of the market (marketData.closeDate), COTAHIST not adjusted for splits (D64b). Crypto has no closes until S11: NO_QUOTE (D55).';
const NOT_FOUND =
  'No active asset with this ticker (fixed income has no ticker: no asset page until S11).';
const INVALID_PERIOD =
  'Invalid query: errors[] with field period and INVALID_VALUE (D56).';

/** AssetNotFoundError (unknown, inactive or malformed ticker) is 404; any other error goes to the global filter. */
function rethrowAsProblem(error: unknown): never {
  if (error instanceof AssetNotFoundError) {
    throw new ProblemException(HttpStatus.NOT_FOUND, 'Asset not found.');
  }
  throw error;
}

/** C2, C3: asset page with market data (D64), for authenticated users only (D59). Never a file (D59b). */
@ApiTags('market-data')
@Controller('assets/:ticker')
export class AssetMarketController {
  constructor(private readonly market: GetAssetMarket) {}

  @Get('quotes')
  @ApiOperation({
    summary: 'Last close, day change and closes of a window (C2)',
    description: MARKET,
  })
  @ApiParam({ name: 'ticker', example: 'PETR4' })
  @ApiOkResponse({ type: AssetQuotesDto })
  @ApiProblemResponse(HttpStatus.BAD_REQUEST, INVALID_PERIOD)
  @ApiProblemResponse(HttpStatus.NOT_FOUND, NOT_FOUND)
  quotes(
    @Param('ticker') ticker: string,
    @Query() query: AssetPeriodQueryDto,
  ): Promise<AssetQuotesDto> {
    return this.market
      .quotesOf(ticker, query.period ?? 'P1Y')
      .catch(rethrowAsProblem);
  }

  @Get('performance')
  @ApiOperation({
    summary: 'Return of the asset compared with CDI, Ibovespa and IPCA (C3)',
    description: MARKET,
  })
  @ApiParam({ name: 'ticker', example: 'BOVA11' })
  @ApiOkResponse({ type: AssetPerformanceDto })
  @ApiProblemResponse(HttpStatus.BAD_REQUEST, INVALID_PERIOD)
  @ApiProblemResponse(HttpStatus.NOT_FOUND, NOT_FOUND)
  performance(
    @Param('ticker') ticker: string,
    @Query() query: AssetPeriodQueryDto,
  ): Promise<AssetPerformanceDto> {
    return this.market
      .performanceOf(ticker, query.period ?? 'P1Y')
      .catch(rethrowAsProblem);
  }
}
