// Gera database/entrega/ (Parte 2 de BD) a partir de um banco migrado e semeado: os dois .sql e o relatório em PDF.
// As listagens e os resultados do relatório saem de um banco vazio em que o próprio .sql da entrega acabou de ser
// carregado, para baterem com o que a professora obtém ao rodar os arquivos.
// Uso: npm run db:delivery. Precisa do Docker, do pdftotext e de um Chromium (BROWSER; padrão: o Edge do Windows).
import "dotenv/config";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const OUT = "database/entrega";
const DELIVERY_DB = "carteira_delivery"; // temporário: criado e apagado aqui
const BROWSER = process.env.BROWSER || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const url = new URL(process.env.DATABASE_URL);
const sourceDb = url.pathname.slice(1), user = decodeURIComponent(url.username);

function psql(db, sql, extra = []) {
  return execFileSync("docker", ["exec", "-i", "-e", "PGTZ=America/Sao_Paulo", process.env.PG_CONTAINER || "carteira-b3-db",
    "psql", "-X", "-q", "-v", "ON_ERROR_STOP=1", "-U", user, "-d", db, ...extra], { input: sql, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
}
/** Linhas do resultado, cada uma com as células em texto; a primeira é o cabeçalho. */
const rows = (db, sql) => psql(db, sql, ["-A", "-P", "footer=off", "-F", "\x1f", "-R", "\x1e"])
  .replace(/\n$/, "").split("\x1e").map((r) => r.split("\x1f"));

// ============================================================ DDL: o ddl.sql (pg_dump) com as restrições dentro de cada CREATE TABLE
const dump = readFileSync("database/sql/ddl.sql", "utf8");
const enums = [...dump.matchAll(/^CREATE TYPE public\.(\w+) AS ENUM \(([^)]*)\);/gm)];
const castable = ["text", "regclass", ...enums.map((m) => m[1])].join("|");
const clean = (sql) => sql.replace(/\s+/g, " ").replace(/public\./g, "")
  .replace(new RegExp(`('[^']*')::(${castable})\\b`, "g"), "$1")
  .replace(/\('(-\d)'::integer\)::numeric/g, "$1")
  .replace(/\((\w+)\)::(numeric|text|timestamp with time zone)/g, "$1")
  .replace(/\( CASE/g, "(CASE")
  .replace(/character varying/g, "varchar").replace(/character\(/g, "char(")
  .replace(/timestamp\((\d)\) with time zone/g, "timestamptz($1)")
  .replace(/^(CONSTRAINT \w+ CHECK) \(\((.*)\)\)$/, (all, head, body) => {
    let depth = 0;
    for (const c of body) if ((depth += (c === "(") - (c === ")")) < 0) return all;
    return `${head} (${body})`;
  });

const tables = new Map([...dump.matchAll(/^CREATE TABLE public\.(\w+) \(\n([\s\S]*?)\n\);/gm)].map(([, name, body]) => {
  const parts = body.split(/,\n(?= {4}\w)/).map((p) => clean(p.trim()));
  return [name, { columns: parts.filter((p) => !p.startsWith("CONSTRAINT")), constraints: parts.filter((p) => p.startsWith("CONSTRAINT")) }];
}));
for (const [, name, t, cols] of dump.matchAll(/^CREATE UNIQUE INDEX (\w+) ON public\.(\w+) USING btree (\(.*\));$/gm)) {
  tables.get(t).constraints.push(`CONSTRAINT ${name} UNIQUE ${cols}`);
}
for (const [, t, def] of dump.matchAll(/^ALTER TABLE ONLY public\.(\w+)\n {4}ADD (CONSTRAINT .*);$/gm)) {
  tables.get(t).constraints.push(clean(def));
}
const sequence = tables.get("operations").columns.findIndex((c) => c.startsWith("sequence "));
tables.get("operations").columns[sequence] = "sequence bigserial NOT NULL"; // no dump, a sequência e o DEFAULT são comandos à parte

const order = [];
const visit = (t) => {
  if (order.includes(t)) return;
  for (const c of tables.get(t).constraints) {
    const ref = c.match(/REFERENCES (\w+)/)?.[1];
    if (ref && ref !== t) visit(ref);
  }
  order.push(t);
};
[...tables.keys()].forEach(visit);

const rank = (c) => ["PRIMARY KEY", "UNIQUE", "FOREIGN KEY", "CHECK"].findIndex((k) => c.includes(` ${k} (`));
const ddl = [
  "CREATE EXTENSION IF NOT EXISTS citext; -- e-mail sem diferenciar maiúsculas",
  enums.map(([, name, values]) => `CREATE TYPE ${name} AS ENUM (${values.trim().replace(/\s+/g, " ")});`).join("\n"),
  ...order.map((t) => {
    const { columns, constraints } = tables.get(t);
    return `CREATE TABLE ${t} (\n  ${[...columns, ...constraints.sort((a, b) => rank(a) - rank(b))].join(",\n  ")}\n);`;
  }),
  [...dump.matchAll(/^CREATE INDEX .*;$/gm)].map(([s]) => clean(s).replace(" USING btree", "")).join("\n"),
].join("\n\n");

// ============================================================ INSERTs: um por tabela, com o conteúdo do seed
// A aplicação usa quase dois anos de histórico; a entrega leva uma amostra, para a listagem completa caber no relatório.
const sample = {
  quotes: `quote_date IN ('2026-10-30', '2026-11-12')
    OR EXISTS (SELECT FROM price_alerts p WHERE p.asset_id = t.asset_id AND p.triggered_quote_date = t.quote_date)`,
  saved_screens: `EXISTS (SELECT FROM screen_criteria c WHERE c.saved_screen_id = t.id)`, // o ER exige 1 ou mais critérios
  index_values: `reference_date IN (SELECT v.reference_date FROM index_values v
    WHERE v.economic_index_id = t.economic_index_id ORDER BY 1 DESC LIMIT 10)`,
};
const pk = (t) => tables.get(t).constraints.find((c) => c.includes("PRIMARY KEY")).match(/\((.*)\)/)[1];
const inserts = order.map((t) => {
  const cols = rows(sourceDb, `SELECT attname, atttypid::regtype FROM pg_attribute
    WHERE attrelid = 'public.${t}'::regclass AND attnum > 0 AND NOT attisdropped ORDER BY attnum`).slice(1);
  const literal = ([c, type]) => {
    if (type === "numeric") return `coalesce(trim_scale(${c})::text, 'NULL')`;
    if (/^(integer|bigint|boolean)$/.test(type)) return `coalesce(${c}::text, 'NULL')`;
    return `quote_nullable(${c}::text)`;
  };
  const values = psql(sourceDb, `SELECT string_agg('(' || concat_ws(', ', ${cols.map(literal).join(", ")}) || ')', E',\\n' ORDER BY ${pk(t)})
    FROM ${t} t WHERE ${sample[t] ?? "true"}`, ["-At"]).trimEnd();
  return `INSERT INTO ${t} (${cols.map(([c]) => c).join(", ")}) VALUES\n${values};`;
}).join("\n\n");

// O seed só usa ids 00000000-...; outro id é dado criado na aplicação (inclusive conta real), que não pode ir para a entrega.
if (/'(?!0{8}-)[0-9a-f]{8}-[0-9a-f]{4}-/.test(inserts)) throw new Error("o banco tem dados fora do seed: use um banco recém-semeado");

const blocks = readFileSync("database/sql/queries.sql", "utf8").split(/^(?=-- Consulta \d+\.|-- =+)/m).slice(1);
const ddlFile = `-- Carteira B3: trabalho de Banco de Dados, Parte 2. PostgreSQL 16.
-- Criação das relações e inserção dos dados. Uso, num banco vazio:
-- psql -v ON_ERROR_STOP=1 -d <banco> -f parte2-ddl-inserts.sql

SET client_encoding = 'UTF8'; -- acentos certos também no psql do Windows
SET timezone = 'America/Sao_Paulo';

-- ============================================================ Criação das relações

${ddl}

-- ============================================================ Inserção dos dados

${inserts}

-- A próxima operação continua a numeração das inseridas acima.
SELECT setval('operations_sequence_seq', (SELECT max(sequence) FROM operations));
`;
writeFileSync(`${OUT}/parte2-ddl-inserts.sql`, ddlFile);
writeFileSync(`${OUT}/parte2-consultas.sql`, `-- Carteira B3: trabalho de Banco de Dados, Parte 2. PostgreSQL 16.
-- As 18 consultas, sobre os dados de parte2-ddl-inserts.sql. Uso: psql -d <banco> -f parte2-consultas.sql

SET client_encoding = 'UTF8';
SET timezone = 'America/Sao_Paulo';

${blocks.join("")}`);

// ============================================================ Relatório (HTML)
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const cell = (v) => esc(v.replace(/^0{8}-0{4}-0{4}-0{4}-0+(?=\d+$)/, "").replace(/^(-?\d+\.\d\d\d*?)0+$/, "$1"));
const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/\*(.+?)\*/g, "<i>$1</i>");
const toc = [];
const h = (level, text) => {
  if (level < 3) toc.push({ level, text });
  return `<h${level}>${esc(text)}</h${level}>`;
};

/** Tabela estreita sai em 2 a 4 partes lado a lado (largura estimada em caracteres). */
function grid([head, ...body]) {
  const width = head.reduce((w, name, i) => w + 2 + Math.max(name.length, ...body.map((r) => cell(r[i]).length)), 0);
  const parts = body.length < 8 ? 1 : Math.max(1, Math.min(4, Math.floor(130 / width)));
  const size = Math.ceil(body.length / parts);
  // Valor sem espaço (ou data e hora) não quebra de linha; só hash, URL e outros longos quebram em qualquer ponto.
  const kind = (v) => {
    if (v.length > 40 && !v.includes(" ")) return " class=long";
    return /^\S*$|^\d{4}-/.test(v) && v.length < 30 ? " class=short" : "";
  };
  const table = (part) => `<table><thead><tr>${head.map((c) => `<th>${esc(c).replace(/_/g, "_<wbr>")}</th>`).join("")}</tr></thead>
<tbody>${part.map((r) => `<tr>${r.map((v) => `<td${kind(cell(v))}>${cell(v)}</td>`).join("")}</tr>`).join("\n")}</tbody></table>`;
  return `<div class="grid${size < 20 || parts > 1 ? " whole" : ""}">${Array.from({ length: parts }, (_, p) => table(body.slice(p * size, (p + 1) * size))).join("")}</div>`;
}

/** Markdown de descricao-problema.md: um parágrafo, item ou linha de tabela por linha; a seção N vira 3.N. */
function markdown(md) {
  const html = md.replace(/(seção )(\d)/g, "$13.$2").split("\n").map((line) => {
    const head = line.match(/^(##+) ([\d.]+?)\.? (.*)/);
    if (head) return h(head[1].length, `3.${head[2]} ${head[3]}`);
    const item = line.match(/^( *)- (.*)/);
    if (item) return `<li class="l${item[1].length / 4}">${inline(item[2])}</li>`;
    if (line.startsWith("|---")) return "";
    if (line.startsWith("|")) return `<tr>${line.slice(2, -2).split(" | ").map((c) => `<td>${inline(c.replace(/^\d\./, "3.$&"))}</td>`).join("")}</tr>`;
    return line && `<p>${inline(line)}</p>`;
  }).join("\n");
  return html.replace(/(<tr>.*<\/tr>\n*)+/g, "<table class=text>$&</table>");
}

const [text, references] = readFileSync("database/docs/descricao-problema.md", "utf8").replace(/^# .*\n/, "").split("## Referências\n");
const labels = new Map([...readFileSync("database/docs/glossario.md", "utf8")
  .matchAll(/^\| \d+ \| (.+?)(?: \(N:N\))? \(`\w+`\) \| `(\w+)` \|/gm)].map(([, label, t]) => [t, label]));
if (labels.size !== tables.size || ![...tables.keys()].every((t) => labels.has(t))) throw new Error("glossario.md não cobre as tabelas do DDL");
const img = (file) => `<img src="${pathToFileURL(resolve(`database/docs/${file}`))}" alt="">`;

function listings() {
  return [...labels].map(([t, label], i) => {
    const data = rows(DELIVERY_DB, `SELECT * FROM ${t} ORDER BY ${pk(t)}`);
    return `${h(3, `5.${i + 1} ${t} (${label})`)}<p class=n>${data.length - 1} linhas</p>${grid(data)}`;
  }).join("\n");
}
function queries() {
  return blocks.map((block) => {
    const section = block.match(/^-- =+ (.*?) \(/)?.[1];
    if (section) return h(2, { "Junção": "6.1 Consultas com junção", "LEFT JOIN": "6.2 Consultas com LEFT JOIN", "Agregação": "6.3 Consultas com agregação, GROUP BY, HAVING e ORDER BY" }[section]);
    const comment = block.match(/^(?:-- .*\n)+/)[0], sql = block.slice(comment.length).trim();
    const [, n, statement] = comment.replace(/\n?-- /g, " ").trim().match(/^Consulta (\d+)\. ([\s\S]*)/);
    const data = rows(DELIVERY_DB, sql);
    return `${h(3, `Consulta ${n}`)}<p class=ask><b>Enunciado:</b> ${esc(statement)}</p><pre>${esc(sql)}</pre>
<p class=n><b>Resultado</b> (${data.length - 1} linhas)</p>${grid(data)}`;
  }).join("\n");
}

const css = `
@page { size: A4; margin: 20mm 16mm 18mm; @bottom-right { content: counter(page); font: 9pt Arial } }
@page cover { @bottom-right { content: none } }
@page wide { size: A4 landscape; margin: 12mm }
body { font: 11pt/1.35 Arial; margin: 0 } .cover { page: cover; text-align: center; height: 250mm; position: relative }
.cover img { width: 60mm; margin: 0 0 12mm } .cover h4 { font-size: 13pt; margin: 2mm } .cover .title { margin-top: 45mm; font-size: 16pt }
.cover .note { margin: 25mm 0 0 50%; text-align: justify; font-size: 10pt } .cover .place { position: absolute; bottom: 0; width: 100% }
h1 { font-size: 14pt; margin: 8mm 0 3mm } h1.new { break-before: page; margin-top: 0 } h2 { font-size: 12pt; margin: 5mm 0 2mm } h3 { font-size: 10.5pt; margin: 4mm 0 1mm }
h1, h2, h3, .n, .ask { break-after: avoid } p, li { text-align: justify; margin: 0 0 2mm } li { margin-left: 6mm } li.l1 { margin-left: 12mm }
.toc { break-before: page; break-after: page } .toc div { display: flex } .toc i { flex: 1; border-bottom: 1px dotted; margin: 0 2mm 1mm } .toc .t2 { padding-left: 6mm }
.wide { page: wide; text-align: center } .wide img { max-width: 100%; max-height: 160mm } .wide p { text-align: center; font-size: 9pt }
pre { font: 7.5pt/1.25 Consolas, monospace; white-space: pre-wrap; margin: 0 0 2mm; background: #f5f5f5; padding: 1.5mm } .code { font-size: 7pt; background: none; padding: 0 }
table { border-collapse: collapse; font-size: 7pt; line-height: 1.2 } td, th { border-bottom: .3pt solid #bbb; padding: .3mm 1mm; text-align: left; vertical-align: top }
.long { overflow-wrap: anywhere; min-width: 45mm } .short, .text td:first-child { white-space: nowrap } .whole, .ask, pre:not(.code) { break-inside: avoid } .grid { display: flex; justify-content: space-between; align-items: flex-start }
.grid:not(.whole) { display: block }
th { border-bottom: .8pt solid; white-space: normal } tr { break-inside: avoid } .text { font-size: 9pt; margin-top: 2mm } .n { font-size: 8pt; margin: 0 0 1mm }
.ref p { text-align: left; overflow-wrap: anywhere }`;

function report() {
  const h1 = (t) => h(1, t).replace("<h1", "<h1 class=new");
  return [
    `${h(1, "1 Título do trabalho e integrantes")}<p><b>Título:</b> Carteira B3: gestão gratuita de investimentos na bolsa brasileira</p>
<p><b>Integrantes:</b> Miguel Veloso Garcia e Fernanda Italiano de Almeida</p>`,
    `${h(1, "2 Nome e fabricante do SGBD")}<p>PostgreSQL 16, do PostgreSQL Global Development Group.</p>`,
    h(1, "3 Texto e diagrama ER"), markdown(text),
    `<section class=wide>${h(2, "3.9 Diagrama ER")}${img("diagrama-er.svg")}<p>Figura 1 – Modelo conceitual. Círculo preenchido = identificador; (0, 1) após o nome = atributo opcional; traço grosso = relacionamento identificador de entidade fraca. Fonte: os autores, no brModelo Web (2026).</p></section>`,
    `<section class=wide>${h(2, "3.10 Diagrama do modelo lógico")}${img("diagrama-logico.svg")}<p>Figura 2 – As ${tables.size} tabelas geradas pelo mapeamento ER → relacional. Fonte: os autores, no brModelo Web (2026).</p></section>`,
    h1("4 DDL e inserção de dados"),
    `<p>O arquivo <b>parte2-ddl-inserts.sql</b> tem todos os comandos de criação e de inserção e roda do zero num banco vazio. Abaixo, a criação das relações. Os comandos INSERT estão no arquivo, um por tabela, e os dados que eles inserem estão na seção 5.</p><pre class=code>${esc(ddl)}</pre>`,
    h1("5 Listagem das tabelas"),
    `<p>Conteúdo completo das ${tables.size} tabelas depois de executar parte2-ddl-inserts.sql. Para a leitura, os identificadores aparecem só pelos últimos dígitos (1101 é 00000000-0000-0000-0000-000000001101) e os zeros à direita dos decimais são omitidos. Célula vazia é NULL.</p>`, listings(),
    h1("6 Consultas"), "<p>As 18 consultas estão no arquivo <b>parte2-consultas.sql</b>.</p>", queries(),
    h1("Referências"), `<div class=ref>${markdown(references)}</div>`,
  ].join("\n");
}

const page = (body, pages) => `<!DOCTYPE html><html lang="pt-BR"><meta charset="utf-8"><title>Carteira B3: Banco de Dados, Parte 2</title><style>${css}</style>
<section class=cover>${img("logo-unifesp.png")}<h4>UNIVERSIDADE FEDERAL DE SÃO PAULO</h4><h4>INSTITUTO DE CIÊNCIA E TECNOLOGIA</h4>
<h4 class=title>TRABALHO DE BANCO DE DADOS – PARTE 2</h4><h4>GESTÃO GRATUITA DE INVESTIMENTOS NA BOLSA BRASILEIRA</h4>
<p class=note>Relatório referente à disciplina Banco de Dados, turma N, do Instituto de Ciência e Tecnologia da Universidade Federal de São Paulo, como avaliação parcial da disciplina. Profa. Daniela Leal Musa.</p>
<p class=place style="text-align:center">São José dos Campos<br>Dezembro/2026</p></section>
<section class=toc><h4>SUMÁRIO</h4>${toc.map((e, i) => `<div class=t${e.level}>${esc(e.text)}<i></i>${pages[i] ?? "00"}</div>`).join("")}</section>${body}</html>`;

psql(sourceDb, `DROP DATABASE IF EXISTS ${DELIVERY_DB}`);
psql(sourceDb, `CREATE DATABASE ${DELIVERY_DB}`);
const tmp = mkdtempSync(join(tmpdir(), "delivery-"));
try {
  psql(DELIVERY_DB, ddlFile);
  // O DDL reescrito cria o mesmo schema do ddl.sql? Compara colunas, restrições e índices com o banco migrado.
  const schema = (db) => psql(db, `SELECT conrelid::regclass || ' ' || conname || ' ' || pg_get_constraintdef(oid) FROM pg_constraint
      WHERE connamespace = 'public'::regnamespace AND contype <> 'u' AND conrelid::regclass::text <> '_prisma_migrations'
    UNION ALL SELECT indexdef FROM pg_indexes WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'
    UNION ALL SELECT concat_ws(' ', table_name, ordinal_position, column_name, udt_name, character_maximum_length, numeric_precision, numeric_scale, datetime_precision, is_nullable, column_default)
      FROM information_schema.columns WHERE table_schema = 'public' AND table_name <> '_prisma_migrations'
    UNION ALL SELECT enumtypid::regtype || ' ' || enumlabel || ' ' || row_number() OVER (PARTITION BY enumtypid ORDER BY enumsortorder) FROM pg_enum
      JOIN pg_type ON pg_type.oid = enumtypid AND typnamespace = 'public'::regnamespace
    ORDER BY 1`, ["-At"]);
  const actual = schema(DELIVERY_DB), expected = schema(sourceDb);
  if (actual !== expected) {
    const known = new Set(expected.split("\n"));
    throw new Error(`schema da entrega difere do banco migrado:\n${actual.split("\n").filter((l) => !known.has(l)).join("\n")}`);
  }

  const body = report(), html = join(tmp, "report.html"), pdf = resolve(`${OUT}/BD_Parte2_CarteiraB3.pdf`);
  const print = (pages) => {
    writeFileSync(html, page(body, pages));
    execFileSync(BROWSER, ["--headless", "--disable-gpu", `--user-data-dir=${join(tmp, "profile")}`, "--no-pdf-header-footer",
      "--generate-pdf-document-outline", `--print-to-pdf=${pdf}`, pathToFileURL(html).href], { stdio: "ignore" });
    return execFileSync("pdftotext", ["-enc", "UTF-8", pdf, "-"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 })
      .split("\f").map((p) => p.replace(/\s+/g, " "));
  };
  // Primeira impressão só para achar a página de cada título do sumário (a página 2 é o próprio sumário).
  const printed = print([]);
  let from = 2;
  const pages = toc.map(({ text: t }) => {
    from = printed.findIndex((p, i) => i >= from && p.includes(t));
    if (from < 0) throw new Error(`título do sumário não encontrado no PDF: ${t}`);
    return from + 1;
  });
  print(pages);
  console.log(`${OUT}: ${printed.length - 1} páginas, ${tables.size} tabelas, ${blocks.length - 3} consultas`);
} finally {
  psql(sourceDb, `DROP DATABASE ${DELIVERY_DB}`);
  rmSync(tmp, { recursive: true, force: true, maxRetries: 5 });
}
