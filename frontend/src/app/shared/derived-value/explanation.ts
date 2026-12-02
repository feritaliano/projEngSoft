import { AssetType, DerivedValue, DerivedValueInput, FormulaCode } from '../../api/models';
import { assetName } from '../assets/asset-type';
import {
  Tone,
  formatAmount,
  formatAveragePrice,
  formatDate,
  formatFactor,
  formatMoney,
  formatMonthNumber,
  formatPercent,
  formatQuantity,
  formatSignedMoney,
  formatSignedPercent,
} from '../format/pt-br';
import {
  EXPLAINER_TEXTS,
  FORMULA_TEXTS,
  FormulaText,
  INPUT_LABELS,
  INPUT_LABEL_BY_FORMULA,
} from './microcopy.pt-BR';

/** The asset a number is about: names it in the panel and formats its quantities by class (handoff U5). */
export interface ExplainedAsset {
  ticker: string | null;
  displayName: string;
  assetType: AssetType;
}

/** What the panel shows; a link swaps the panel to another DerivedValue (microcopy, section 2). */
export interface Explained {
  value: DerivedValue;
  asset: ExplainedAsset | null;
  /** What fills `{group}` in the labels: the class or sector of an allocation, else the asset (microcopy, 13.4). */
  group?: string | null;
}

export interface ExplanationRow {
  label: string;
  value: string;
  tone: Tone;
  /** Origin line: plain text, a link to another value, or nothing (unknown source). */
  origin: string | null;
  link: Explained | null;
}

export interface Explanation {
  heading: string;
  value: string;
  tone: Tone;
  formula: string;
  rows: ExplanationRow[];
  /** Text instead of the rows when a sum has no items (microcopy, sections 4 and 13.5). */
  empty: string | null;
  account: string;
  explanation: string;
  /** Notes (P) and (E) of 13.3, after the explanation. */
  notes: string[];
  footer: string;
}

const PROFIT: readonly FormulaCode[] = [
  'REALIZED_PROFIT',
  'POSITION_REALIZED_PROFIT',
  'PORTFOLIO_REALIZED_PROFIT',
];
const QUANTITIES = ['quantityBefore', 'quantityBought', 'quantity', 'quantitySold'];
const AVERAGE_PRICES = ['avgPriceBefore', 'avgPrice', 'avgPriceAtSale'];
const FACTORS = ['startQuota', 'endQuota', 'startFactor', 'endFactor'];
const POINTS = ['startValue', 'endValue'];
const SIGNED_INPUTS = ['dayChange', 'unrealizedProfit', 'realizedProfit'];

/** A value as its formula shows it (13.1): R$, R$ with sign, % or % with sign, with the tone for the color. */
function shown(value: string, format: FormulaText['format']): { value: string; tone: Tone } {
  if (format === 'percent') return { value: formatPercent(value), tone: 'neutral' };
  if (!format) return { value: formatMoney(value), tone: 'neutral' };
  const { text, tone } = (format === 'signed-money' ? formatSignedMoney : formatSignedPercent)(
    value,
  );
  return { value: text, tone };
}

/** "−12,40" with the typographic minus (handoff U5), the sign of the rounded value: nothing is computed. */
const signedAmount = (value: string) => formatAmount(value).replace('-', '−');

/** A number in the "Conta": quantity by class, PM with up to 4 places, factor with 6, money and points with 2. */
function accountNumber(name: string, value: string, asset: ExplainedAsset | null): string {
  if (QUANTITIES.includes(name)) return formatQuantity(value, asset?.assetType ?? 'STOCK');
  if (AVERAGE_PRICES.includes(name)) return formatAveragePrice(value);
  if (FACTORS.includes(name)) return formatFactor(value);
  return signedAmount(value);
}

/** "293,47 − 12,40 + 412,80": each item with the sign of its rounded value, as in the frame of C1. */
function sum(inputs: readonly DerivedValueInput[]): string {
  return inputs
    .map(({ value }, i) => {
      const formatted = formatAmount(value);
      const negative = formatted.startsWith('-');
      const amount = negative ? formatted.slice(1) : formatted;
      if (i === 0) return negative ? `− ${amount}` : amount;
      return `${negative ? '−' : '+'} ${amount}`;
    })
    .join(' ');
}

function account({ value, formulaCode, inputs }: DerivedValue, asset: ExplainedAsset | null) {
  const { account: template, format } = FORMULA_TEXTS[formulaCode];
  if (template) {
    const byName = new Map(inputs.map((input) => [input.name, input.value]));
    const result = format?.endsWith('percent') ? `${signedAmount(value)}%` : signedAmount(value);
    return template.replace(/\{(\w+)\}/g, (_, name: string) => {
      if (name === 'value') return result;
      const input = byName.get(name);
      return input === undefined ? '—' : accountNumber(name, input, asset);
    });
  }
  // Microcopy, section 3: with a single sale, the account of that sale; section 4: an empty sum is "= R$ 0,00".
  if (formulaCode === 'POSITION_REALIZED_PROFIT' && inputs.length === 1 && inputs[0].derived) {
    return account(inputs[0].derived, asset);
  }
  if (!inputs.length) return `= ${formatMoney(value)}`;
  return `${sum(inputs)} = ${signedAmount(value)}`;
}

/** Origin line of a MARKET input (13.2): the close, the index points or the factor of the rates. */
function marketOrigin(input: DerivedValueInput, formulaCode: FormulaCode): string | null {
  const date = formatDate(input.referenceDate);
  switch (input.marketSource) {
    case 'B3_COTAHIST':
      return EXPLAINER_TEXTS.marketClose(date);
    case 'B3_INDEX':
      return EXPLAINER_TEXTS.indexPoints(date);
    case 'BCB_SGS':
      return formulaCode === 'IPCA_RETURN'
        ? EXPLAINER_TEXTS.ipcaFactor(formatMonthNumber(input.referenceDate))
        : EXPLAINER_TEXTS.cdiFactor(date);
    default:
      return null;
  }
}

function positionOrigin(name: string, date: string): string {
  if (name === 'startQuota' || name === 'endQuota') return EXPLAINER_TEXTS.quota(date);
  if (name === 'dayBuys' || name === 'daySales') return EXPLAINER_TEXTS.dayOperations(date);
  return EXPLAINER_TEXTS.position(date);
}

function inputValue(
  input: DerivedValueInput,
  formulaCode: FormulaCode,
  asset: ExplainedAsset | null,
): { value: string; tone: Tone } {
  const { name, value } = input;
  if (QUANTITIES.includes(name)) {
    return { value: formatQuantity(value, asset?.assetType ?? 'STOCK'), tone: 'neutral' };
  }
  if (FACTORS.includes(name)) return { value: formatFactor(value), tone: 'neutral' };
  if (POINTS.includes(name)) {
    return { value: EXPLAINER_TEXTS.points(formatAmount(value)), tone: 'neutral' };
  }
  const signed =
    SIGNED_INPUTS.includes(name) ||
    (PROFIT.includes(formulaCode) && ['sales', 'positions'].includes(name));
  return shown(value, signed ? 'signed-money' : undefined);
}

const withGroup = (text: string, group: string | null | undefined) =>
  text.replace('{group}', group ?? '');

function row(
  input: DerivedValueInput,
  formulaCode: FormulaCode,
  asset: ExplainedAsset | null,
  group: string | null | undefined,
): ExplanationRow {
  const date = formatDate(input.referenceDate);
  const operation = input.operation;
  let operationLine: string | null = null;
  if (operation?.id === null) {
    operationLine = EXPLAINER_TEXTS.form; // the form's own operation in a preview, not saved yet (D42, U7a)
  } else if (operation) {
    operationLine = EXPLAINER_TEXTS.operation(operation.type, date, operation.broker.name);
  }
  const linkTo = (target: DerivedValue | undefined, of: ExplainedAsset | null) =>
    target ? { value: target, asset: of, group } : null;
  const of = input.derived ? FORMULA_TEXTS[input.derived.formulaCode].of : '';

  let label = withGroup(
    INPUT_LABEL_BY_FORMULA[formulaCode]?.[input.name] ?? INPUT_LABELS[input.name] ?? input.name,
    group,
  );
  let origin: string | null = null;
  let link: Explained | null = null;
  if (input.name === 'sales') {
    label = operationLine ?? label;
    link = linkTo(input.derived, asset);
    origin = input.derived ? EXPLAINER_TEXTS.derived(of) : null;
  } else if (input.source === 'ASSET_POSITION' && input.asset) {
    label = assetName(input.asset);
    link = input.derived ? { value: input.derived, asset: input.asset } : null;
    origin = input.derived
      ? EXPLAINER_TEXTS.assetPosition(input.asset.status === 'OPEN', of)
      : null;
  } else if (input.source === 'PORTFOLIO' && input.portfolio) {
    label = input.portfolio.name;
    link = input.derived ? { value: input.derived, asset: null } : null;
    origin = input.derived ? EXPLAINER_TEXTS.portfolio(of) : null;
  } else if (input.source === 'DERIVED' && input.derived) {
    link = linkTo(input.derived, asset);
    origin = EXPLAINER_TEXTS.derived(of);
  } else if (input.source === 'OPERATION') {
    origin = operationLine;
  } else if (input.source === 'POSITION') {
    origin = positionOrigin(input.name, date);
  } else if (input.source === 'MARKET') {
    origin = marketOrigin(input, formulaCode);
  }

  return { label, ...inputValue(input, formulaCode, asset), origin, link };
}

/** Rótulo of a number: its `{group}` filled with the class, the sector or the ticker; estimated in a preview (D42). */
function labelOf(value: DerivedValue, preview: boolean, subject: string | null): string {
  if (preview && value.formulaCode === 'REALIZED_PROFIT') return EXPLAINER_TEXTS.estimatedLabel;
  return withGroup(FORMULA_TEXTS[value.formulaCode].label, subject);
}

const EMPTY: Partial<Record<FormulaCode, string>> = {
  PORTFOLIO_REALIZED_PROFIT: EXPLAINER_TEXTS.noSales,
  PORTFOLIO_EQUITY: EXPLAINER_TEXTS.noPositions,
};

/** The panel of the DerivedValueExplainer (C1) for any DerivedValue (D26); `preview` marks the estimated profit (D42). */
export function explain({ value, asset, group }: Explained, preview = false): Explanation {
  const texts = FORMULA_TEXTS[value.formulaCode];
  const estimated = preview && value.formulaCode === 'REALIZED_PROFIT';
  const name = asset ? assetName(asset) : null;
  const label = labelOf(value, preview, group ?? name);
  const asOf = formatDate(value.asOf);
  return {
    // A label with {group} already names the asset or the group.
    heading: name && !texts.label.includes('{group}') ? `${label} · ${name}` : label,
    ...shown(value.value, texts.format),
    formula: texts.formula,
    rows: value.inputs.map((input) => row(input, value.formulaCode, asset, group)),
    empty: value.inputs.length ? null : (EMPTY[value.formulaCode] ?? null),
    account: account(value, asset),
    explanation: estimated
      ? `${texts.explanation} ${EXPLAINER_TEXTS.estimatedNote}`
      : texts.explanation,
    notes: (texts.notes ?? []).map((note) => EXPLAINER_TEXTS.notes[note]),
    footer: texts.footer
      ? EXPLAINER_TEXTS.footers[texts.footer](asOf)
      : EXPLAINER_TEXTS.footer(asOf),
  };
}

/** Name of the ⓘ (microcopy, section 1): "Como foi calculado: {Rótulo}". */
export const triggerLabel = (value: DerivedValue, preview = false, group?: string | null): string =>
  EXPLAINER_TEXTS.trigger(labelOf(value, preview, group ?? null));
