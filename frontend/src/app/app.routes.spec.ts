import { Type } from '@angular/core';
import { Route } from '@angular/router';
import { routes } from './app.routes';
import { authGuard } from './core/auth/auth.guard';
import { NotFoundPage } from './core/layout/not-found-page';
import { AssetPage } from './features/assets/asset-page';
import { AssetsPage } from './features/assets/assets-page';
import { LoginPage } from './features/auth/login-page';
import { RegisterPage } from './features/auth/register-page';
import { OperationFormPage } from './features/operations/operation-form-page';
import { OperationHistoryPage } from './features/operations/operation-history-page';
import { PortfolioDetailPage } from './features/portfolios/portfolio-detail-page';
import { PortfoliosPage } from './features/portfolios/portfolios-page';

const shellChildren = routes.find((r) => r.path === '')?.children ?? [];
const byPath = (path: string): Route | undefined =>
  [...routes, ...shellChildren].find((r) => r.path === path && r.loadComponent);

describe('app routes', () => {
  const pages: [string, Type<unknown>, boolean][] = [
    ['entrar', LoginPage, false],
    ['cadastro', RegisterPage, false],
    ['carteiras', PortfoliosPage, true],
    ['carteiras/:id', PortfolioDetailPage, true],
    ['carteiras/:id/historico', OperationHistoryPage, true],
    ['carteiras/:id/operacoes/nova', OperationFormPage, true],
    ['carteiras/:id/operacoes/:operationId/editar', OperationFormPage, true],
    ['ativos', AssetsPage, true],
    ['ativos/:ticker', AssetPage, true],
    ['**', NotFoundPage, false],
  ];

  it('lists every route that loads a page, so a new one must state its guard here', () => {
    expect([...routes, ...shellChildren].filter((r) => r.loadComponent)).toHaveLength(pages.length);
  });

  it.each(pages)(
    '/%s loads its page, with a title and the guard when signed-in only',
    async (path, page, guarded) => {
      const route = byPath(path);

      expect(await route?.loadComponent?.()).toBe(page);
      expect(route?.title).toMatch(/ · Carteira B3$/);
      expect(route?.canActivate ?? []).toEqual(guarded ? [authGuard] : []);
    },
  );
});
