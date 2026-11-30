import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { ApiConfiguration } from '../../api/api-configuration';
import { assetMarketControllerPerformance } from '../../api/fn/market-data/asset-market-controller-performance';
import { assetMarketControllerQuotes } from '../../api/fn/market-data/asset-market-controller-quotes';
import { assetsControllerGet } from '../../api/fn/reference-data/assets-controller-get';
import { assetsControllerSearch } from '../../api/fn/reference-data/assets-controller-search';
import {
  AssetDto,
  AssetPageDto,
  AssetPerformance,
  AssetQuotes,
  MarketPeriod,
} from '../../api/models';

/** Assets per page of the catalog (frame 7; the API default). */
export const CATALOG_PAGE_SIZE = 20;
/** Longest search the API accepts (maxLength of the search parameter in the OpenAPI). */
export const SEARCH_MAX_LENGTH = 100;
/** Typing pause before searching (as the preview of the form, D42). */
export const SEARCH_DEBOUNCE_MS = 300;

@Injectable({ providedIn: 'root' })
export class AssetsService {
  private readonly http = inject(HttpClient);
  private readonly rootUrl = inject(ApiConfiguration).rootUrl;

  /**
   * GET /assets: by ticker or issuer name, ignoring case and accents, in ticker order with fixed income (no ticker) last; an empty search lists the
   * whole catalog.
   */
  search(search: string, page: number): Observable<AssetPageDto> {
    return assetsControllerSearch(this.http, this.rootUrl, {
      search: search || undefined,
      page,
      pageSize: CATALOG_PAGE_SIZE,
    }).pipe(map((r) => r.body));
  }

  /** GET /assets/:ticker: 404 for an unknown ticker (fixed income has none). */
  get(ticker: string): Observable<AssetDto> {
    return assetsControllerGet(this.http, this.rootUrl, { ticker }).pipe(map((r) => r.body));
  }

  /** GET /assets/:ticker/quotes (C2): last close, day change and the closes of the window. */
  quotes(ticker: string, period: MarketPeriod): Observable<AssetQuotes> {
    return assetMarketControllerQuotes(this.http, this.rootUrl, { ticker, period }).pipe(
      map((r) => r.body),
    );
  }

  /** GET /assets/:ticker/performance (C3): every window against CDI, Ibovespa and IPCA, and the chart of `period`. */
  performance(ticker: string, period: MarketPeriod): Observable<AssetPerformance> {
    return assetMarketControllerPerformance(this.http, this.rootUrl, { ticker, period }).pipe(
      map((r) => r.body),
    );
  }
}
