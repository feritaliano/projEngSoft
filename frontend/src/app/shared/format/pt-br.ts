import { AssetType } from '../../api/models';

// RN11: the API sends money and quantities as decimal strings; Intl formats the string itself (exact decimal,
// half-expand rounding), so nothing is converted to number. The cast only narrows the type for es2023.intl.
const decimal = (value: string) => value as Intl.StringNumericLiteral;

const MONEY = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const SIGNED_MONEY = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  signDisplay: 'exceptZero',
});

const WHOLE = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
/** Handoff U5, quantity per class: whole with thousands separator; fixed income 2 places; crypto up to 8. */
const QUANTITY: Record<AssetType, Intl.NumberFormat> = {
  STOCK: WHOLE,
  FII: WHOLE,
  ETF: WHOLE,
  BDR: WHOLE,
  FIXED_INCOME: new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }),
  CRYPTO: new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 8 }),
};

export type Tone = 'positive' | 'negative' | 'neutral';

/** Color of a gain or loss; the sign says it too (handoff U5: never color alone). */
export const TONE_CLASS: Record<Tone, string> = {
  positive: 'text-positive',
  negative: 'text-negative',
  neutral: 'text-primary',
};

/** "R$ 1.234,56". */
export const formatMoney = (value: string): string => MONEY.format(decimal(value));

/**
 * Gain or loss (handoff U5): "+ R$ 293,47", "− R$ 12,40" (U+2212) and "R$ 0,00", with the tone for the color; the
 * sign is decided after rounding, so "-0.001" is "R$ 0,00".
 */
export const formatSignedMoney = (value: string) => signed(SIGNED_MONEY, value);

function signed(format: Intl.NumberFormat, value: string): { text: string; tone: Tone } {
  let tone: Tone = 'neutral';
  const text = format
    .formatToParts(decimal(value))
    .map(({ type, value: part }) => {
      if (type === 'plusSign') {
        tone = 'positive';
        return '+ ';
      }
      if (type === 'minusSign') {
        tone = 'negative';
        return '− ';
      }
      return part;
    })
    .join('');
  return { text, tone };
}

export const formatQuantity = (value: string, assetType: AssetType): string =>
  QUANTITY[assetType].format(decimal(value));

const AMOUNT = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  signDisplay: 'negative',
});
const AVERAGE_PRICE = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 4,
});

/**
 * Money in the "Conta" of the explainer (microcopy, section 1): no currency, "1.804,90". The minus is decided after
 * rounding, so "-0.004" is "0,00", as in formatSignedMoney.
 */
export const formatAmount = (value: string): string => AMOUNT.format(decimal(value));

/** An intermediate average price in the "Conta": up to 4 places, "32,0327" (microcopy, section 1). */
export const formatAveragePrice = (value: string): string => AVERAGE_PRICE.format(decimal(value));

const SAO_PAULO_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' });

/** Today in America/Sao_Paulo as YYYY-MM-DD: the day the backend uses to refuse a future date (D54). */
export const todayInSaoPaulo = (now = new Date()): string => SAO_PAULO_DAY.format(now);

/** "2026-10-28" → "28/10/2026". */
export const formatDate = (isoDate: string): string => isoDate.split('-').reverse().join('/');

const MONTHS: Record<string, string> = {
  '01': 'jan',
  '02': 'fev',
  '03': 'mar',
  '04': 'abr',
  '05': 'mai',
  '06': 'jun',
  '07': 'jul',
  '08': 'ago',
  '09': 'set',
  '10': 'out',
  '11': 'nov',
  '12': 'dez',
};

/** "2026-10-31" → "out/2026" (microcopy, 13.6), or "out" for the axis of a chart. */
export const formatMonth = (isoDate: string, withYear = true): string => {
  const [year, month] = isoDate.split('-');
  return withYear ? `${MONTHS[month]}/${year}` : MONTHS[month];
};

/**
 * "Fechamento de 29/10/2026 · B3" next to a market number, or "fechamento de …" inside a header line; without a close
 * loaded, the text of the microcopy, 13.5.
 */
export function closeLine(closeDate: string | null, inLine = false): string {
  if (!closeDate) return 'Sem fechamento da B3 carregado ainda.';
  return `${inLine ? 'fechamento' : 'Fechamento'} de ${formatDate(closeDate)} · B3`;
}

/** "2026-10-01" → "10/2026": the IPCA is monthly (microcopy, 13.2). */
export const formatMonthNumber = (isoDate: string): string => {
  const [year, month] = isoDate.split('-');
  return `${month}/${year}`;
};

const percentFormats = new Map<string, Intl.NumberFormat>();
const percentFormat = (places: number, sign: boolean) => {
  const key = `${places}${sign}`;
  let format = percentFormats.get(key);
  if (!format) {
    format = new Intl.NumberFormat('pt-BR', {
      minimumFractionDigits: places,
      maximumFractionDigits: places,
      signDisplay: sign ? 'exceptZero' : 'negative',
    });
    percentFormats.set(key, format);
  }
  return format;
};

/**
 * A percentage the API sends in points ("9.84" = 9,84%, RN11): "9,84%", or "21,0%" with 1 place (microcopy, 13.1).
 * Negative with the typographic minus.
 */
export const formatPercent = (value: string, places = 2): string =>
  `${signed(percentFormat(places, false), value).text}%`;

/** A return or a change: "+ 9,84%", "− 1,70%", "0,00%", with the tone; the sign is decided after rounding. */
export function formatSignedPercent(value: string, places = 2): { text: string; tone: Tone } {
  const { text, tone } = signed(percentFormat(places, true), value);
  return { text: `${text}%`, tone };
}

const SIX_PLACES = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 6,
  maximumFractionDigits: 6,
});

/** A quota or an index factor: "1,098412" (microcopy, 13.2). */
export const formatFactor = (value: string): string => SIX_PLACES.format(decimal(value));

export const plural = (count: number, one: string, many: string): string =>
  `${count} ${count === 1 ? one : many}`;
