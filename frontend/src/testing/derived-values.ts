import { DerivedValue, OperationRef, PositionSales } from '../app/api/models';

// The PETR4 of "Longo prazo" as in the frame of C1 (handoff, "Massa de dados dos frames").
const xp = { id: 'b-xp', name: 'XP Investimentos' };
const buy: OperationRef = { id: 'o-buy', type: 'BUY', broker: xp };
const sell: OperationRef = { id: 'o-sell', type: 'SELL', broker: xp };
const form: OperationRef = { id: null, type: 'BUY', broker: xp };
const asOf = '2026-10-30';

export const PETR4 = {
  id: 'a-petr4',
  ticker: 'PETR4',
  displayName: 'PETR4',
  assetType: 'STOCK' as const,
};

export const AVG_PRICE: DerivedValue = {
  value: '32.0326666666666666666666666666666666666667',
  formulaCode: 'AVG_PRICE_BUY',
  asOf,
  inputs: [
    { name: 'quantityBefore', value: '100', source: 'POSITION', referenceDate: '2026-03-13' },
    { name: 'avgPriceBefore', value: '30', source: 'POSITION', referenceDate: '2026-03-13' },
    {
      name: 'quantityBought',
      value: '50',
      source: 'OPERATION',
      referenceDate: '2026-03-14',
      operation: buy,
    },
    {
      name: 'unitPrice',
      value: '36',
      source: 'OPERATION',
      referenceDate: '2026-03-14',
      operation: buy,
    },
    {
      name: 'fees',
      value: '4.9',
      source: 'OPERATION',
      referenceDate: '2026-03-14',
      operation: buy,
    },
  ],
};

export const TOTAL_COST: DerivedValue = {
  value: '3203.27',
  formulaCode: 'TOTAL_COST',
  asOf,
  inputs: [
    { name: 'quantity', value: '100', source: 'POSITION', referenceDate: asOf },
    {
      name: 'avgPrice',
      value: AVG_PRICE.value,
      source: 'DERIVED',
      referenceDate: asOf,
      derived: AVG_PRICE,
    },
  ],
};

export const SALE_PROFIT: DerivedValue = {
  value: '293.47',
  formulaCode: 'REALIZED_PROFIT',
  asOf,
  inputs: [
    {
      name: 'quantitySold',
      value: '50',
      source: 'OPERATION',
      referenceDate: '2026-06-02',
      operation: sell,
    },
    {
      name: 'unitPrice',
      value: '38',
      source: 'OPERATION',
      referenceDate: '2026-06-02',
      operation: sell,
    },
    {
      name: 'fees',
      value: '4.9',
      source: 'OPERATION',
      referenceDate: '2026-06-02',
      operation: sell,
    },
    {
      name: 'avgPriceAtSale',
      value: AVG_PRICE.value,
      source: 'POSITION',
      referenceDate: '2026-06-01',
    },
  ],
};

export const POSITION_PROFIT: DerivedValue = {
  value: '293.47',
  formulaCode: 'POSITION_REALIZED_PROFIT',
  asOf,
  inputs: [
    {
      name: 'sales',
      value: '293.47',
      source: 'OPERATION',
      referenceDate: '2026-06-02',
      operation: sell,
      derived: SALE_PROFIT,
    },
  ],
};

const assetPosition = (ticker: string, status: 'OPEN' | 'CLOSED', value: string) => ({
  name: 'positions',
  value,
  source: 'ASSET_POSITION' as const,
  referenceDate: asOf,
  asset: { id: `a-${ticker}`, ticker, displayName: ticker, assetType: 'STOCK' as const, status },
  derived: { ...POSITION_PROFIT, value },
});

// Sales of the closed WEGE3 (D69b), from the seed: bought 40 at 36,00 + 4,90, sold 40 at 46,55 − 4,30, so
// 40 × 46,55 − 4,30 − 40 × 36,1225 = 412,80, its realized profit.
export const WEGE3_SALES: PositionSales = {
  quantity: '40',
  averageCost: '36.1225',
  averagePrice: '46.55',
  costs: '4.3',
};

export const PORTFOLIO_PROFIT: DerivedValue = {
  value: '693.87',
  formulaCode: 'PORTFOLIO_REALIZED_PROFIT',
  asOf,
  inputs: [
    assetPosition('PETR4', 'OPEN', '293.47'),
    assetPosition('MXRF11', 'OPEN', '-12.4'),
    assetPosition('WEGE3', 'CLOSED', '412.8'),
  ],
};

export const PORTFOLIO_COST: DerivedValue = {
  value: '3203.27',
  formulaCode: 'PORTFOLIO_TOTAL_COST',
  asOf,
  inputs: [{ ...assetPosition('PETR4', 'OPEN', '3203.27'), derived: TOTAL_COST }],
};

export const GROSS: DerivedValue = {
  value: '1800',
  formulaCode: 'OPERATION_GROSS',
  asOf,
  inputs: [
    {
      name: 'quantity',
      value: '50',
      source: 'OPERATION',
      referenceDate: '2026-10-28',
      operation: form,
    },
    {
      name: 'unitPrice',
      value: '36',
      source: 'OPERATION',
      referenceDate: '2026-10-28',
      operation: form,
    },
  ],
};

export const TOTAL_BUY: DerivedValue = {
  value: '1804.9',
  formulaCode: 'OPERATION_TOTAL_BUY',
  asOf,
  inputs: [
    {
      name: 'grossValue',
      value: '1800',
      source: 'DERIVED',
      referenceDate: '2026-10-28',
      derived: GROSS,
    },
    {
      name: 'fees',
      value: '4.9',
      source: 'OPERATION',
      referenceDate: '2026-10-28',
      operation: form,
    },
  ],
};

// S1+ (D64): PETR4, "Longo prazo" and the user at the close of 29/10/2026 (handoff, "Valores dos frames"; returns
// are illustrative there).
const close = '2026-10-29';
const market = (
  name: string,
  value: string,
  marketSource: 'B3_COTAHIST' | 'BCB_SGS' | 'B3_INDEX',
  referenceDate = close,
) => ({
  name,
  value,
  source: 'MARKET' as const,
  marketSource,
  referenceDate,
});

export const MARKET_VALUE: DerivedValue = {
  value: '3520',
  formulaCode: 'MARKET_VALUE',
  asOf,
  inputs: [
    { name: 'quantity', value: '100', source: 'POSITION', referenceDate: close },
    market('lastClose', '35.2', 'B3_COTAHIST'),
  ],
};

export const UNREALIZED: DerivedValue = {
  value: '316.73',
  formulaCode: 'UNREALIZED_PROFIT',
  asOf,
  inputs: [
    {
      name: 'marketValue',
      value: '3520',
      source: 'DERIVED',
      referenceDate: close,
      derived: MARKET_VALUE,
    },
    {
      name: 'totalCost',
      value: '3203.27',
      source: 'DERIVED',
      referenceDate: close,
      derived: TOTAL_COST,
    },
  ],
};

export const UNREALIZED_PERCENT: DerivedValue = {
  value: '9.887770',
  formulaCode: 'UNREALIZED_PROFIT_PERCENT',
  asOf,
  inputs: [
    {
      name: 'unrealizedProfit',
      value: '316.73',
      source: 'DERIVED',
      referenceDate: close,
      derived: UNREALIZED,
    },
    {
      name: 'totalCost',
      value: '3203.27',
      source: 'DERIVED',
      referenceDate: close,
      derived: TOTAL_COST,
    },
  ],
};

export const DAY_CHANGE: DerivedValue = {
  value: '-12.5',
  formulaCode: 'POSITION_DAY_CHANGE',
  asOf,
  inputs: [
    {
      name: 'marketValue',
      value: '3520',
      source: 'DERIVED',
      referenceDate: close,
      derived: MARKET_VALUE,
    },
    {
      name: 'previousMarketValue',
      value: '3532.5',
      source: 'DERIVED',
      referenceDate: '2026-10-28',
      derived: MARKET_VALUE,
    },
    { name: 'dayBuys', value: '0', source: 'POSITION', referenceDate: close },
    { name: 'daySales', value: '0', source: 'POSITION', referenceDate: close },
  ],
};

export const EQUITY: DerivedValue = {
  value: '16743.5',
  formulaCode: 'PORTFOLIO_EQUITY',
  asOf,
  inputs: [
    {
      name: 'positions',
      value: '3520',
      source: 'ASSET_POSITION',
      referenceDate: close,
      asset: { ...PETR4, status: 'OPEN' },
      derived: MARKET_VALUE,
    },
  ],
};

export const ALLOCATION_PERCENT: DerivedValue = {
  value: '39.746',
  formulaCode: 'ALLOCATION_PERCENT',
  asOf,
  inputs: [
    {
      name: 'groupValue',
      value: '6655',
      source: 'DERIVED',
      referenceDate: close,
      derived: { ...EQUITY, formulaCode: 'ALLOCATION_VALUE', value: '6655' },
    },
    { name: 'equity', value: '16743.5', source: 'DERIVED', referenceDate: close, derived: EQUITY },
  ],
};

export const TWR: DerivedValue = {
  value: '9.841',
  formulaCode: 'TWR',
  asOf,
  inputs: [
    { name: 'startQuota', value: '1', source: 'POSITION', referenceDate: '2026-01-05' },
    { name: 'endQuota', value: '1.098412', source: 'POSITION', referenceDate: close },
  ],
};

export const CDI: DerivedValue = {
  value: '11.52',
  formulaCode: 'CDI_RETURN',
  asOf,
  inputs: [
    market('startFactor', '1', 'BCB_SGS', '2026-01-05'),
    market('endFactor', '1.1152', 'BCB_SGS'),
  ],
};

export const IPCA: DerivedValue = {
  value: '3.6',
  formulaCode: 'IPCA_RETURN',
  asOf,
  inputs: [
    market('startFactor', '1', 'BCB_SGS', '2026-01-01'),
    market('endFactor', '1.036', 'BCB_SGS', '2026-09-01'),
  ],
};

export const IBOV: DerivedValue = {
  value: '12.1',
  formulaCode: 'IBOV_RETURN',
  asOf,
  inputs: [
    market('startValue', '120000', 'B3_INDEX', '2026-01-05'),
    market('endValue', '134520', 'B3_INDEX'),
  ],
};

export const USER_EQUITY: DerivedValue = {
  value: '21355.9',
  formulaCode: 'USER_EQUITY',
  asOf,
  inputs: [
    {
      name: 'portfolios',
      value: '16743.5',
      source: 'PORTFOLIO',
      referenceDate: close,
      portfolio: { id: 'p1', name: 'Longo prazo' },
      derived: EQUITY,
    },
  ],
};

/** "Longo prazo" (D68): its unrealized profit (592,23) plus its realized profit (693,87). */
export const TOTAL_PROFIT: DerivedValue = {
  value: '1286.1',
  formulaCode: 'PORTFOLIO_TOTAL_PROFIT',
  asOf,
  inputs: [
    {
      name: 'unrealizedProfit',
      value: '592.23',
      source: 'DERIVED',
      referenceDate: close,
      derived: {
        value: '592.23',
        formulaCode: 'PORTFOLIO_UNREALIZED_PROFIT',
        asOf,
        inputs: [
          {
            name: 'equity',
            value: '16743.5',
            source: 'DERIVED',
            referenceDate: close,
            derived: EQUITY,
          },
        ],
      },
    },
    {
      name: 'realizedProfit',
      value: '693.87',
      source: 'DERIVED',
      referenceDate: close,
      derived: PORTFOLIO_PROFIT,
    },
  ],
};
