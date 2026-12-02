// Segmento de cada FII pela regra da D67, a partir do informe mensal de FII da CVM (data/raw, fora do Git).
// Lê inf_mensal_fii_geral_<ano>.csv e inf_mensal_fii_ativo_passivo_<ano>.csv (latin1, ";") das pastas informadas e,
// para cada CNPJ pedido, usa o informe mais recente (maior Data_Referencia, depois maior Versao).
// Uso: node database/scripts/fii-segments.mjs <cnpj,cnpj,...> <pasta> [<pasta>...]
//   ex.: node database/scripts/fii-segments.mjs 97521225000125,11728688000147 data/raw/cvm-fii/inf_mensal_fii_2026
// Saída (TSV): cnpj, Data_Referencia, Versao, Segmento_Atuacao, % Papel, % FOF, % outros, item da regra, segmento.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

// (a) Composição primeiro: mais da metade do ativo total em Papel → Papel; em FOF → FOF.
// Ativo total = liquidez + investido + a receber (os três totais do informe; os itens já estão dentro deles). Sem ativo total positivo, a composição não decide.
const TOTAL = ["Total_Necessidades_Liquidez", "Total_Investido", "Valores_Receber"];
// Títulos de crédito imobiliário. CRI_CRA e LCI_LCA são colunas únicas no layout da CVM 175 (desde 08/2025): o CRA e
// a LCA vêm somados e não há como separá-los.
const PAPER = ["CRI", "CRI_CRA", "Letras_Hipotecarias", "LCI", "LCI_LCA", "LIG"];
const FOF = ["FII"];
// (b) Segmento_Atuacao específico → segmento ("Escritórios" entra em Lajes Corporativas).
const SPECIFIC = new Map([
  ["Logística", "Logística"], ["Shoppings", "Shoppings"], ["Varejo", "Varejo"],
  ["Lajes Corporativas", "Lajes Corporativas"], ["Escritórios", "Lajes Corporativas"], ["Residencial", "Residencial"],
  ["Hospital", "Hospital"], ["Hotel", "Hotel"], ["Educacional", "Educacional"],
]);
// (c) Valores genéricos → Híbrido. Valor fora de SPECIFIC e GENERIC é erro: a CVM mudou o domínio, e a D67 decide
// onde ele entra.
const GENERIC = new Set(["Multicategoria", "Outros", "Híbrido", "Títulos e Val. Mob.", ""]);
const KEY = ["CNPJ_Fundo_Classe", "Data_Referencia", "Versao"];
// (d) Correção manual dos FIIs de tijolo do seed: declaram "Multicategoria" ou "Outros", e a CVM não permite separar
// o tipo de uso do imóvel (o informe trimestral não o traz). Vale depois de (a) e antes de (b).
const MANUAL = new Map([
  ["11728688000147", "Logística"], // HGLG11 (Pátria Log): galpões logísticos
  ["11839593000109", "Logística"], // BTLG11 (BTG Pactual Logística): galpões logísticos
  ["29641226000153", "Varejo"], // HGRU11 (Pátria Renda Urbana): imóveis de varejo
]);

const [cnpjArg, ...dirs] = process.argv.slice(2);
if (!cnpjArg || dirs.length === 0) {
  console.error("uso: node database/scripts/fii-segments.mjs <cnpj,cnpj,...> <pasta> [<pasta>...]");
  process.exit(2);
}
const digits = (cnpj) => cnpj.replace(/\D/g, "");
const wanted = new Set(cnpjArg.split(",").map(digits));

// Linhas dos CSV cujo nome casa com o padrão, só dos CNPJs pedidos, indexadas por "cnpj|data|versão". Nenhum arquivo,
// arquivo sem alguma coluna exigida ou linha com número de campos diferente do cabeçalho: erro.
function readRows(pattern, required) {
  const rows = new Map();
  let files = 0;
  for (const dir of dirs) {
    for (const file of readdirSync(dir).filter((name) => pattern.test(name))) {
      files++;
      const path = join(dir, file);
      const [header, ...lines] = readFileSync(path, "latin1").split(/\r?\n/);
      const columns = header.split(";");
      const missing = required.filter((column) => !columns.includes(column));
      if (missing.length > 0) throw new Error(`${path}: sem as colunas ${missing.join(", ")}`);
      for (const [index, line] of lines.entries()) {
        if (!line) continue;
        const values = line.split(";");
        if (values.length !== columns.length) {
          throw new Error(`${path}, linha ${index + 2}: ${values.length} campos, cabeçalho com ${columns.length}`);
        }
        const row = Object.fromEntries(values.map((value, i) => [columns[i], value]));
        const cnpj = digits(row.CNPJ_Fundo_Classe);
        if (wanted.has(cnpj)) rows.set(`${cnpj}|${row.Data_Referencia}|${row.Versao}`, { ...row, cnpj });
      }
    }
  }
  if (files === 0) throw new Error(`nenhum arquivo ${pattern} em ${dirs.join(", ")}`);
  return rows;
}

const general = readRows(/^inf_mensal_fii_geral_\d{4}\.csv$/, [...KEY, "Codigo_ISIN", "Segmento_Atuacao"]);
const assets = readRows(/^inf_mensal_fii_ativo_passivo_\d{4}\.csv$/, [...KEY, ...TOTAL, ...PAPER, ...FOF]);

const latest = new Map();
for (const row of general.values()) {
  const current = latest.get(row.cnpj);
  if (!current || row.Data_Referencia > current.Data_Referencia
      || (row.Data_Referencia === current.Data_Referencia && Number(row.Versao) > Number(current.Versao))) {
    latest.set(row.cnpj, row);
  }
}

// Valor não numérico daria NaN e cairia em outro segmento sem aviso: recusa.
const sum = (row, columns) => columns.reduce((total, column) => {
  const value = Number(row[column] || 0);
  if (Number.isNaN(value)) throw new Error(`${row.cnpj} ${row.Data_Referencia}: ${column} = "${row[column]}"`);
  return total + value;
}, 0);
const pct = (part, total) => (total > 0 ? ((100 * part) / total).toFixed(1) : "");

console.log(["cnpj", "data_referencia", "versao", "segmento_atuacao", "papel_pct", "fof_pct", "outros_pct", "regra", "segmento"].join("\t"));
for (const cnpj of [...wanted].sort()) {
  const report = latest.get(cnpj);
  if (!report) {
    console.log([cnpj, "", "", "", "", "", "", "", "(sem informe mensal: sem setor)"].join("\t"));
    continue;
  }
  const key = `${cnpj}|${report.Data_Referencia}|${report.Versao}`;
  const balance = assets.get(key);
  if (!balance) throw new Error(`${key}: sem linha no inf_mensal_fii_ativo_passivo`);
  const total = sum(balance, TOTAL), paper = sum(balance, PAPER), fof = sum(balance, FOF);
  const declared = report.Segmento_Atuacao;
  if (!SPECIFIC.has(declared) && !GENERIC.has(declared)) {
    throw new Error(`${key}: Segmento_Atuacao desconhecido "${declared}"`);
  }
  const [rule, segment] = total > 0 && 2 * paper > total ? ["a", "Papel"]
    : total > 0 && 2 * fof > total ? ["a", "FOF"]
    : MANUAL.has(cnpj) ? ["d", MANUAL.get(cnpj)]
    : SPECIFIC.has(declared) ? ["b", SPECIFIC.get(declared)]
    : ["c", "Híbrido"];
  console.log([cnpj, report.Data_Referencia, report.Versao, declared, pct(paper, total), pct(fof, total),
    pct(total - paper - fof, total), rule, segment].join("\t"));
}
