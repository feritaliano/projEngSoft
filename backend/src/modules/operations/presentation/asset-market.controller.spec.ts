import { APP_GUARD } from '@nestjs/core';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { configureApiApp } from '../../../configure-api-app';
import { ApiFastifyAdapter } from '../../../shared/presentation/api-fastify-adapter';
import { AccessTokens } from '../../auth/domain/session';
import { JwtAuthGuard } from '../../auth/presentation/jwt-auth.guard';
import { AssetNotFoundError } from '../../reference-data/domain/catalog';
import { GetAssetMarket } from '../application/get-asset-market.use-case';
import { AssetMarketController } from './asset-market.controller';

const PROBLEM_JSON = 'application/problem+json; charset=utf-8';
const AUTH = { authorization: 'Bearer valid' };

describe('AssetMarketController (C2, C3, D64)', () => {
  let app: NestFastifyApplication;
  const useCase = { quotesOf: jest.fn(), performanceOf: jest.fn() };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [AssetMarketController],
      providers: [
        { provide: GetAssetMarket, useValue: useCase },
        {
          provide: AccessTokens,
          useValue: {
            verify: (token: string) =>
              Promise.resolve(token === 'valid' ? 'user-1' : null),
          },
        },
        { provide: APP_GUARD, useClass: JwtAuthGuard },
      ],
    }).compile();
    app = moduleRef.createNestApplication<NestFastifyApplication>(
      new ApiFastifyAdapter(),
      { logger: false },
    );
    await configureApiApp(app, {
      corsOrigin: 'http://localhost:4200',
      production: false,
    });
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    useCase.quotesOf.mockReset();
    useCase.performanceOf.mockReset();
  });

  const get = (path: string, headers: Record<string, string> = AUTH) =>
    app.inject({ method: 'GET', url: `/api/v1/assets/${path}`, headers });

  it.each([
    ['quotes', useCase.quotesOf],
    ['performance', useCase.performanceOf],
  ])('answers %s with P1Y by default', async (route, method) => {
    method.mockResolvedValue({ period: 'P1Y', series: [] });

    const response = await get(`petr4/${route}`);

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ period: 'P1Y', series: [] });
    expect(method).toHaveBeenCalledWith('petr4', 'P1Y');
  });

  it.each([
    ['quotes', useCase.quotesOf],
    ['performance', useCase.performanceOf],
  ])('passes the period asked on %s', async (route, method) => {
    method.mockResolvedValue({ period: 'MAX', series: [] });

    await get(`PETR4/${route}?period=MAX`);

    expect(method).toHaveBeenCalledWith('PETR4', 'MAX');
  });

  it.each([
    ['quotes', useCase.quotesOf],
    ['performance', useCase.performanceOf],
  ])(
    'answers 404 problem+json on %s for a ticker outside the catalog',
    async (route, method) => {
      method.mockRejectedValue(new AssetNotFoundError());

      const response = await get(`XXXX3/${route}`);

      expect(response.statusCode).toBe(404);
      expect(response.headers['content-type']).toBe(PROBLEM_JSON);
      expect(response.json()).toMatchObject({ detail: 'Asset not found.' });
    },
  );

  it('answers 500 without details for an unexpected error', async () => {
    useCase.quotesOf.mockRejectedValue(new Error('broken quotes'));

    const response = await get('PETR4/quotes');

    expect(response.statusCode).toBe(500);
    expect(response.body).not.toContain('broken quotes');
  });

  it('requires authentication (401, D59)', async () => {
    const response = await get('PETR4/quotes', {});

    expect(response.statusCode).toBe(401);
    expect(useCase.quotesOf).not.toHaveBeenCalled();
  });
});
