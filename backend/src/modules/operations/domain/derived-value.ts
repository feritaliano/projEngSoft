import type { MarketDataSource } from '../../market-data/domain/market-data';
import type { AssetRef, BrokerRef } from './catalog-refs';
import type { OperationType } from './timeline';

/**
 * "Como foi calculado" contract (D26; claude/microcopy.md, section 3). Lives here while operations is the only module
 * that derives numbers; it moves to shared when a second one (S3) does.
 */
export const FORMULA_CODES = [
  'AVG_PRICE_BUY',
  'TOTAL_COST',
  'REALIZED_PROFIT',
  'POSITION_REALIZED_PROFIT',
  'PORTFOLIO_TOTAL_COST',
  'PORTFOLIO_REALIZED_PROFIT',
  'OPERATION_GROSS',
  'OPERATION_TOTAL_BUY',
  'OPERATION_NET_SELL',
  // S1+ (D64): market value and returns of the portfolio (B6–B11) and of the asset page (C2, C3).
  'MARKET_VALUE',
  'MARKET_VALUE_AT_COST',
  'UNREALIZED_PROFIT',
  'UNREALIZED_PROFIT_PERCENT',
  'POSITION_DAY_CHANGE',
  'POSITION_DAY_CHANGE_PERCENT',
  'PORTFOLIO_WEIGHT',
  'PORTFOLIO_EQUITY',
  'PORTFOLIO_UNREALIZED_PROFIT',
  'PORTFOLIO_UNREALIZED_PROFIT_PERCENT',
  'PORTFOLIO_TOTAL_PROFIT',
  'ALLOCATION_VALUE',
  'ALLOCATION_PERCENT',
  'TWR',
  'ASSET_DAY_CHANGE_PERCENT',
  'ASSET_RETURN',
  'CDI_RETURN',
  'IBOV_RETURN',
  'IPCA_RETURN',
  'USER_EQUITY',
] as const;
export type FormulaCode = (typeof FORMULA_CODES)[number];

export const DERIVED_VALUE_SOURCES = [
  'POSITION',
  'OPERATION',
  'DERIVED',
  'ASSET_POSITION',
  'MARKET',
  'PORTFOLIO',
] as const;
export type DerivedValueSource = (typeof DERIVED_VALUE_SOURCES)[number];

/** OPEN: quantity > 0. CLOSED: quantity 0 and realized profit ≠ 0 (D41). */
export const POSITION_STATUSES = ['OPEN', 'CLOSED'] as const;
export type PositionStatus = (typeof POSITION_STATUSES)[number];

/**
 * Why a market number is null (D64): NO_QUOTE = no close for the asset up to the date (fixed income and crypto until
 * S11, D55), the position goes by its cost; SHORT_HISTORY = history shorter than the window. A day change and its
 * percentage can also be null without a reason (see POSITION_DAY_CHANGE and a zero base).
 */
export const UNAVAILABLE_REASONS = ['NO_QUOTE', 'SHORT_HISTORY'] as const;
export type UnavailableReason = (typeof UNAVAILABLE_REASONS)[number];

/** The operation an OPERATION input comes from: "{Compra | Venda} de {data} · {corretora}". */
export interface OperationRef {
  /** Null for the operation of a preview that is not saved yet (D42), as in the `violation`. */
  readonly id: string | null;
  readonly type: OperationType;
  readonly broker: BrokerRef;
}

/** The asset position an ASSET_POSITION input comes from: "{ticker ou displayName} · {aberta | encerrada}". */
export interface AssetPositionRef extends AssetRef {
  readonly status: PositionStatus;
}

/** Keys of the inputs in claude/microcopy.md, section 3: contract with the front, which labels each input by it. */
export type InputName =
  | 'quantityBefore'
  | 'avgPriceBefore'
  | 'quantityBought'
  | 'unitPrice'
  | 'fees'
  | 'quantity'
  | 'avgPrice'
  | 'quantitySold'
  | 'avgPriceAtSale'
  | 'sales'
  | 'positions'
  | 'grossValue'
  // S1+ (D64)
  | 'lastClose'
  | 'previousClose'
  | 'totalCost'
  | 'marketValue'
  | 'previousMarketValue'
  | 'dayBuys'
  | 'daySales'
  | 'dayChange'
  | 'unrealizedProfit'
  | 'realizedProfit'
  | 'equity'
  | 'groupValue'
  | 'startQuota'
  | 'endQuota'
  | 'startClose'
  | 'endClose'
  | 'startValue'
  | 'endValue'
  | 'startFactor'
  | 'endFactor'
  | 'portfolios';

interface InputBase {
  /** `sales` and `positions` repeat once per item. */
  readonly name: InputName;
  /** Decimal string, full precision (RN11). */
  readonly value: string;
  /** YYYY-MM-DD. */
  readonly referenceDate: string;
}

/** One value used by a formula; `source` says where it comes from (microcopy, section 2) and which link it carries. */
export type DerivedValueInput =
  | (InputBase & { readonly source: 'POSITION' })
  | (InputBase & {
      readonly source: 'OPERATION';
      readonly operation: OperationRef;
      /** Set when the value is itself derived (a sale's realized profit). */
      readonly derived?: DerivedValue;
    })
  | (InputBase & { readonly source: 'DERIVED'; readonly derived: DerivedValue })
  | (InputBase & {
      readonly source: 'ASSET_POSITION';
      readonly asset: AssetPositionRef;
      readonly derived: DerivedValue;
    })
  | (InputBase & {
      /**
       * From a published series on `referenceDate` (D27, D59): a close or index points as published, or (`startFactor`,
       * `endFactor` of CDI and IPCA) a factor compounded from the published rates, which is computed: before the first
       * rate used and after the last one, dated by that rate.
       */
      readonly source: 'MARKET';
      readonly marketSource: MarketDataSource;
    })
  | (InputBase & {
      /** One portfolio of the user, labeled by its name, with the trace of its own value. */
      readonly source: 'PORTFOLIO';
      readonly portfolio: PortfolioRef;
      readonly derived: DerivedValue;
    });

/** The portfolio a PORTFOLIO input comes from (S1+, D64). */
export interface PortfolioRef {
  readonly id: string;
  readonly name: string;
}

/** A derived number with its trace (D12, D26). Never stored (D4). */
export interface DerivedValue {
  /** Decimal string, full precision (RN11): rounding is for display only. */
  readonly value: string;
  readonly formulaCode: FormulaCode;
  /** Day of the calculation: today in America/Sao_Paulo (D54). */
  readonly asOf: string;
  readonly inputs: readonly DerivedValueInput[];
}

/** A return over [from, to] next to CDI, Ibovespa and IPCA over the same window (B10, C3; D64). */
export interface ReturnComparison {
  readonly from: string;
  readonly to: string;
  readonly value: DerivedValue;
  readonly cdi: DerivedValue | null;
  readonly ibov: DerivedValue | null;
  readonly ipca: DerivedValue | null;
}

/** TWR of a portfolio over its whole history and the last 12 months (B10). */
export interface PortfolioReturns {
  readonly total: ReturnComparison | null;
  readonly last12Months: ReturnComparison | null;
  readonly last12MonthsUnavailableReason?: UnavailableReason;
  readonly last12MonthsAvailableFrom?: string;
}
