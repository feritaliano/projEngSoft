// Histórico de cotações sem desdobramento no meio (D71): o COTAHIST não é ajustado, e o gráfico mostraria uma queda que
// não existiu. Lê os COTAHIST anuais pela entrada padrão, em ordem, e escreve um só, até 2024, com cada ativo do catálogo
// a partir do seu último desdobramento, grupamento ou salto parecido. Uso em claude/deploy-azure.md.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';

/** O site já tem as cotações a partir deste ano (first-load.sh). */
const LOADED_FROM = '2025';

/** Data a partir da qual o preço não salta. `quotes` em ordem de data; `mark` é o fim do campo ESPECI (EB, EG, EDB…). */
function splitFreeFrom(quotes) {
  let from = quotes[0].date;
  for (let i = 1; i < quotes.length; i++) {
    const ratio = quotes[i].close / quotes[i - 1].close;
    const marked = /^E[A-Z]*[BG]/.test(quotes[i].mark);
    // shortcut: bonificação de até uns 15% fica no meio do histórico, como variação de preço, até o ajuste da D71.
    if (marked ? ratio < 0.85 || ratio > 1.18 : ratio < 0.67 || ratio > 1.5) {
      from = quotes[i].date;
    }
  }
  return from;
}

const days = (...quotes) =>
  quotes.map(([close, mark = ''], i) => ({ date: `${i + 1}`, close, mark }));
assert.equal(splitFreeFrom(days([10], [9], [11])), '1');
assert.equal(splitFreeFrom(days([10], [5, 'EB  NM'], [5.1])), '2');
assert.equal(splitFreeFrom(days([10], [8], [8.1])), '1');
assert.equal(splitFreeFrom(days([10], [8, 'EDB N1'], [8.1], [81, 'EG'])), '4');

const catalog = new Map(
  readFileSync(process.argv[2], 'utf8')
    .trim()
    .split(/\r?\n/)
    .map((line) => line.split(',')),
);
const byTicker = new Map();
const years = [];
let header;
for await (const line of createInterface({
  input: process.stdin.setEncoding('latin1'),
})) {
  header ??= line;
  if (line.startsWith('00COTAHIST.')) years.push(Number(line.slice(11, 15)));
  // Posições do leiaute do COTAHIST, as mesmas do cotahist-file.ts.
  if (!line.startsWith('01') || line.slice(24, 27) !== '010') continue;
  const ticker = line.slice(12, 24).trim();
  const close = Number(line.slice(108, 121)) / Number(line.slice(210, 217));
  if (catalog.get(ticker) !== line.slice(230, 242) || !(close > 0)) continue;
  const date = line.slice(2, 10);
  const quote = { date, close, mark: line.slice(42, 49).trim() };
  if (date < LOADED_FROM) quote.line = line;
  if (byTicker.has(ticker)) byTicker.get(ticker).push(quote);
  else byTicker.set(ticker, [quote]);
}

// Sem os anos recentes, um desdobramento deles ficaria no meio do histórico.
assert.deepEqual(
  years,
  Array.from({ length: new Date().getFullYear() - 2015 }, (_, i) => 2016 + i),
  `Faltam ou sobram anos de COTAHIST: ${years}`,
);
const out = [header];
for (const quotes of byTicker.values()) {
  quotes.sort((a, b) => a.date.localeCompare(b.date));
  const from = splitFreeFrom(quotes);
  for (const { date, line } of quotes) if (line && date >= from) out.push(line);
}
out.push('99COTAHIST');
process.stdout.setDefaultEncoding('latin1');
for (let i = 0; i < out.length; i += 10000) {
  process.stdout.write(out.slice(i, i + 10000).join('\n') + '\n');
}
console.error(`${out.length - 2} cotações de ${byTicker.size} ativos`);
