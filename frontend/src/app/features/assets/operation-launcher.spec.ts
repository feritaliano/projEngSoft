import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import {
  EnvironmentInjector,
  ErrorHandler,
  createEnvironmentInjector,
  runInInjectionContext,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { provideApiConfiguration } from '../../api/api-configuration';
import { AssetDto, PortfolioDto } from '../../api/models';
import { LAUNCH_FAILED, operationLauncher } from './operation-launcher';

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
  let injector: EnvironmentInjector;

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
    // A child injector of its own, destroyed as a screen is when the user leaves it.
    injector = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
    launcher = runInInjectionContext(injector, operationLauncher);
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

  it('says that the portfolios could not be read, until the next click, and reports only the unexpected (U7a)', () => {
    launcher.launch(PETR4);
    answer(503);
    expect(launcher.failed()).toBe(true);
    expect(handleError).not.toHaveBeenCalled();

    launcher.launch(PETR4);
    expect(launcher.failed()).toBe(false);
    answer(400);
    expect(launcher.failed()).toBe(true);
    expect(handleError).toHaveBeenCalledWith(expect.any(HttpErrorResponse));
    expect(LAUNCH_FAILED).toBe(
      'Não conseguimos carregar suas carteiras. Tente de novo em instantes.',
    );
  });

  it('asks once on a double click', () => {
    launcher.launch(PETR4);
    launcher.launch(PETR4);
    answer([portfolio('p1')]);
    expect(navigate).toHaveBeenCalledTimes(1);

    launcher.launch(PETR4);
    answer([portfolio('p1')]);
    expect(navigate).toHaveBeenCalledTimes(2);
  });

  it('does not navigate when the answer comes after leaving the screen', () => {
    launcher.launch(PETR4);
    injector.destroy();
    const request = http.expectOne(`${API}/api/v1/portfolios`);
    expect(request.cancelled).toBe(true);
    expect(navigate).not.toHaveBeenCalled();
  });
});
