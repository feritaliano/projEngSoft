import { Decimal } from '../../../shared/domain/decimal';
import type { LocalDate } from '../../../shared/domain/local-date';
import type {
  ClosePoint,
  MarketPeriod,
} from '../../market-data/domain/market-data';
import { plusDays, plusMonths } from './calendar';
import type {
  DerivedValue,
  ReturnComparison,
  UnavailableReason,
} from './derived-value';
import type { ClosePrice } from './market-position';
import { derivedValue, marketInput } from './market-trace';
import { Benchmarks, MarketIndexes, ReturnPoint } from './portfolio-returns';

type ReturnPeriod = Exclude<MarketPeriod, 'MAX'>;

const PERIOD_MONTHS: Record<ReturnPeriod, number> = {
  P1M: 1,
  P6M: 6,
  P1Y: 12,
  P2Y: 24,
  P5Y: 60,
};
/** The windows of the C3 table: every MarketPeriod but MAX, in its order. */
const RETURN_PERIODS = Object.keys(PERIOD_MONTHS) as ReturnPeriod[];

const windowStart = (period: ReturnPeriod, to: string) =>
  plusMonths(to, -PERIOD_MONTHS[period]);

/** C2: header and chart of the asset page. */
export interface AssetQuotes {
  readonly lastClose: ClosePrice | null;
  readonly dayChangePercent: DerivedValue | null;
  readonly unavailableReason?: UnavailableReason;
  readonly period: MarketPeriod;
  readonly series: ClosePoint[];
}

export interface AssetPeriodReturn {
  readonly period: ReturnPeriod;
  readonly comparison: ReturnComparison | null;
  readonly unavailableReason?: UnavailableReason;
}

/** C3: return of the asset by window next to CDI, Ibovespa and IPCA, and the chart of one window. */
export interface AssetPerformance {
  readonly periods: AssetPeriodReturn[];
  readonly period: MarketPeriod;
  readonly series: ReturnPoint[];
  readonly unavailableReason?: UnavailableReason;
}

/**
 * A window [from, to] of the asset, `to` being its last close, measured close to close from closes[baseIndex]: the last
 * close at or before `from`; for MAX, the first close, `from` being its date. Null when the history starts after `from`.
 */
interface Window {
  readonly from: string;
  readonly to: string;
  readonly baseIndex: number;
}

function windowOf(
  closes: readonly ClosePoint[],
  period: MarketPeriod,
  to: string,
): Window | null {
  if (period === 'MAX') {
    return { from: closes[0].date, to, baseIndex: 0 };
  }
  const from = windowStart(period, to);
  const baseIndex = closes.filter((close) => close.date <= from).length - 1;
  return baseIndex < 0 ? null : { from, to, baseIndex };
}

const marketClose = (
  name: 'lastClose' | 'previousClose' | 'startClose' | 'endClose',
  close: ClosePoint,
) => marketInput(name, close.close, close.date, 'B3_COTAHIST');

/** (end ÷ start − 1) × 100; closes are > 0 (quotes_prices_positive_check). */
const closeChange = (start: ClosePoint, end: ClosePoint) =>
  new Decimal(end.close).dividedBy(start.close).minus(1).times(100);

/**
 * C2 (D64): the last close of the asset up to the close date of the market, its change over the previous close of the
 * asset (null on its first trading day), and the closes of the window [last close − period, last close]; a window
 * longer than the history starts at the first close. Windows end at the asset's own last close, so an illiquid or
 * suspended asset is measured over its own history. `closes` are the asset's up to `closeDate`, oldest first; none, or
 * no close date in the market, is NO_QUOTE: crypto until S11 (D55) and an active asset never quoted (fixed income has
 * no ticker and never gets here).
 */
export function assetQuotes(
  closes: readonly ClosePoint[],
  closeDate: string | null,
  period: MarketPeriod,
  asOf: LocalDate,
): AssetQuotes {
  const last = closes.at(-1);
  if (!last || closeDate === null) {
    return {
      lastClose: null,
      dayChangePercent: null,
      unavailableReason: 'NO_QUOTE',
      period,
      series: [],
    };
  }
  const previous = closes.at(-2);
  const from = period === 'MAX' ? null : windowStart(period, last.date);
  return {
    lastClose: { value: last.close, date: last.date, source: 'B3_COTAHIST' },
    dayChangePercent: previous
      ? derivedValue(
          'ASSET_DAY_CHANGE_PERCENT',
          closeChange(previous, last),
          [
            marketClose('lastClose', last),
            marketClose('previousClose', previous),
          ],
          asOf,
        )
      : null,
    period,
    series: closes.filter((close) => from === null || close.date >= from),
  };
}

/**
 * C3 (D64): ASSET_RETURN of each window (close to close, without dividends until S6) next to CDI, Ibovespa and IPCA over
 * the same window, as the 12 months of B10 compare them (CDI rates dated in [from, to), Ibovespa from its point at or
 * before `from`, IPCA months whole after `from`); and the chart of `period`: every close after the start close,
 * cumulative, with the benchmarks up to it. Windows end at the asset's last close (`to`). A window longer than the
 * history is SHORT_HISTORY in the table and is charted from the first close; with a single close the chart is empty,
 * with SHORT_HISTORY on top.
 */
export function assetPerformance(
  closes: readonly ClosePoint[],
  indexes: MarketIndexes,
  closeDate: string | null,
  period: MarketPeriod,
  asOf: LocalDate,
): AssetPerformance {
  if (closes.length === 0 || closeDate === null) {
    return {
      periods: RETURN_PERIODS.map((entry) => ({
        period: entry,
        comparison: null,
        unavailableReason: 'NO_QUOTE',
      })),
      period,
      series: [],
      unavailableReason: 'NO_QUOTE',
    };
  }
  const benchmarks = new Benchmarks(indexes, asOf);
  const end = closes[closes.length - 1];

  const comparison = ({ from, to, baseIndex }: Window): ReturnComparison => {
    const base = closes[baseIndex];
    return {
      from,
      to,
      value: derivedValue(
        'ASSET_RETURN',
        closeChange(base, end),
        [marketClose('startClose', base), marketClose('endClose', end)],
        asOf,
      ),
      cdi: benchmarks.cdiReturn(from, to),
      ibov: benchmarks.ibovReturn(benchmarks.ibov.atOrBefore(from), from, to),
      ipca: benchmarks.ipcaReturn(plusDays(from, 1), to),
    };
  };

  const periods = RETURN_PERIODS.map((entry): AssetPeriodReturn => {
    const window = windowOf(closes, entry, end.date);
    return window
      ? { period: entry, comparison: comparison(window) }
      : { period: entry, comparison: null, unavailableReason: 'SHORT_HISTORY' };
  });

  const chart =
    windowOf(closes, period, end.date) ?? windowOf(closes, 'MAX', end.date)!;
  const base = closes[chart.baseIndex];
  const ibovStart = benchmarks.ibov.atOrBefore(chart.from);
  const ipcaFrom = plusDays(chart.from, 1);
  const series = closes
    .slice(chart.baseIndex + 1)
    .map((close): ReturnPoint => ({
      date: close.date,
      value: closeChange(base, close).toFixed(),
      cdi: benchmarks.cdiReturn(chart.from, close.date)?.value ?? null,
      ibov:
        benchmarks.ibovReturn(ibovStart, chart.from, close.date)?.value ?? null,
      ipca: benchmarks.ipcaPoint(ipcaFrom, close.date, false),
    }));
  return series.length > 0
    ? { periods, period, series }
    : { periods, period, series, unavailableReason: 'SHORT_HISTORY' };
}
