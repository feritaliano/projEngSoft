import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ErrorHandler, Injector, runInInjectionContext } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { provideApiConfiguration } from '../../api/api-configuration';
import { AssetDto, PortfolioDto } from '../../api/models';
import { operationLauncher } from './operation-launcher';

const API = 'http://api.test';
const PETR4: AssetDto = {
  id: 'a1',
  ticker: 'PETR4',
  assetType: 'STOCK',
  displayName: 'PETR4',
  issuer: 'Petrobras',
  sector: null,
};
const portfolio = (id: string): PortfolioDto => ({
  id,
  name: id,
  operationCount: 1,
  assetCount: 1,
  lastTradeDate: null,
});

// The catalog and the asset page specs cover the dialog; here, the choice and the failures.
describe('operationLauncher (C1, "Lançar operação")', () => {
  let http: HttpTestingController;
  let handleError: ReturnType<typeof vi.fn>;
  let navigate: ReturnType<typeof vi.spyOn>;
  let launcher: ReturnType<typeof operationLauncher>;

  beforeEach(() => {
    handleError = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideApiConfiguration(API),
        provideRouter([]),
        { provide: ErrorHandler, useValue: { handleError } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    launcher = runInInjectionContext(TestBed.inject(Injector), operationLauncher);
  });

  afterEach(() => http.verify());

  const answer = (body: PortfolioDto[] | number) => {
    const request = http.expectOne(`${API}/api/v1/portfolios`);
    if (typeof body === 'number') request.flush(null, { status: body, statusText: 'Error' });
    else request.flush(body);
  };

  it('opens the form of the only portfolio with the asset, or asks among more', () => {
    launcher.launch(PETR4);
    answer([portfolio('p1')]);
    expect(navigate).toHaveBeenCalledWith(['/carteiras', 'p1', 'operacoes', 'nova'], {
      state: { asset: PETR4 },
    });

    launcher.launch(PETR4);
    answer([portfolio('p1'), portfolio('p2')]);
    expect(launcher.picking()?.portfolios.map((p) => p.id)).toEqual(['p1', 'p2']);
    launcher.open(PETR4, 'p2');
    expect(launcher.picking()).toBeNull();
    expect(navigate).toHaveBeenLastCalledWith(['/carteiras', 'p2', 'operacoes', 'nova'], {
      state: { asset: PETR4 },
    });
  });

  it('reports only a failure the front did not expect (U7a)', () => {
    launcher.launch(PETR4);
    answer(503);
    expect(handleError).not.toHaveBeenCalled();

    launcher.launch(PETR4);
    answer(400);
    expect(handleError).toHaveBeenCalledWith(expect.any(HttpErrorResponse));
  });
});
