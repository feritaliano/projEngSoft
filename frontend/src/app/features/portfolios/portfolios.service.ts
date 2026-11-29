import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { ApiConfiguration } from '../../api/api-configuration';
import { portfoliosControllerCreate } from '../../api/fn/portfolios/portfolios-controller-create';
import { portfoliosControllerDelete } from '../../api/fn/portfolios/portfolios-controller-delete';
import { portfoliosControllerGet } from '../../api/fn/portfolios/portfolios-controller-get';
import { portfoliosControllerList } from '../../api/fn/portfolios/portfolios-controller-list';
import { portfoliosControllerTotals } from '../../api/fn/portfolios/portfolios-controller-totals';
import { positionsControllerAllocation } from '../../api/fn/positions/positions-controller-allocation';
import { positionsControllerEvolution } from '../../api/fn/positions/positions-controller-evolution';
import { positionsControllerPerformance } from '../../api/fn/positions/positions-controller-performance';
import { positionsControllerPositions } from '../../api/fn/positions/positions-controller-positions';
import { positionsControllerSummary } from '../../api/fn/positions/positions-controller-summary';
import {
  PortfolioAllocation,
  PortfolioDto,
  PortfolioEvolution,
  PortfolioPerformance,
  PortfolioSummary,
  PortfolioTotals,
  Position,
} from '../../api/models';

/** Portfolios of the signed-in user (RN02): another user's portfolio answers 404. */
@Injectable({ providedIn: 'root' })
export class PortfoliosService {
  private readonly http = inject(HttpClient);
  private readonly rootUrl = inject(ApiConfiguration).rootUrl;

  /** GET /portfolios: in creation order, no pagination in the S1. */
  list(): Observable<PortfolioDto[]> {
    return portfoliosControllerList(this.http, this.rootUrl).pipe(map((r) => r.body));
  }

  get(id: string): Observable<PortfolioDto> {
    return portfoliosControllerGet(this.http, this.rootUrl, { id }).pipe(map((r) => r.body));
  }

  /** GET /portfolios/:id/summary (B7): totals as DerivedValue and the open positions count. */
  summary(id: string): Observable<PortfolioSummary> {
    return positionsControllerSummary(this.http, this.rootUrl, { id }).pipe(map((r) => r.body));
  }

  /** GET /portfolios/:id/positions: open and closed (D41), by asset class, brokers summed (RN12). */
  positions(id: string): Observable<Position[]> {
    return positionsControllerPositions(this.http, this.rootUrl, { id }).pipe(map((r) => r.body));
  }

  /** GET /portfolios/totals (S1+, D64): the equity of all portfolios (USER_EQUITY) and the close it used. */
  totals(): Observable<PortfolioTotals> {
    return portfoliosControllerTotals(this.http, this.rootUrl).pipe(map((r) => r.body));
  }

  /** GET /portfolios/:id/allocation (B9): by class and by sector, at cost without quote. */
  allocation(id: string): Observable<PortfolioAllocation> {
    return positionsControllerAllocation(this.http, this.rootUrl, { id }).pipe(map((r) => r.body));
  }

  /** GET /portfolios/:id/evolution (B11): equity and invested value at the end of each month. */
  evolution(id: string): Observable<PortfolioEvolution> {
    return positionsControllerEvolution(this.http, this.rootUrl, { id }).pipe(map((r) => r.body));
  }

  /** GET /portfolios/:id/performance (B10): TWR vs CDI, Ibovespa and IPCA, with the monthly series. */
  performance(id: string): Observable<PortfolioPerformance> {
    return positionsControllerPerformance(this.http, this.rootUrl, { id }).pipe(map((r) => r.body));
  }

  /** POST /portfolios: 400 (REQUIRED, TOO_LONG) and 409 (ALREADY_EXISTS) come with field "name". */
  create(name: string): Observable<PortfolioDto> {
    return portfoliosControllerCreate(this.http, this.rootUrl, { body: { name } }).pipe(
      map((r) => r.body),
    );
  }

  /** DELETE /portfolios/:id: the operations go with it (cascade). */
  remove(id: string): Observable<void> {
    return portfoliosControllerDelete(this.http, this.rootUrl, { id }).pipe(map(() => undefined));
  }
}
