// DuckDB in the browser (duckdb-wasm), loaded only when a page needs SQL: to read a
// CSV too big to parse in the page, to run the safe views, and to write the safe
// copies. (DuckDB fetches its Parquet support from extensions.duckdb.org on first
// use, so Parquet files are read with hyparquet instead and only the Parquet
// download needs that extension.) It runs in a Web Worker, and like the AI model it is
// fetched from cdn.jsdelivr.net; files are read from memory and never uploaded.
const VERSION = '1.32.0';
const CDN = `https://cdn.jsdelivr.net/npm/@duckdb/duckdb-wasm@${VERSION}`;
export const SAMPLE_ROWS = 20000;

let loading = null;
// Resolves to { db, conn }. onStatus(text) reports progress.
export function duck(onStatus = () => {}) {
  if (loading) return loading;
  loading = (async () => {
    onStatus('Loading DuckDB (about 8 MB, only the first time)…');
    const duckdb = await import(`${CDN}/+esm`);
    const bundle = await duckdb.selectBundle(duckdb.getJsDelivrBundles());
    // A worker can't be started from another origin directly, so start a tiny
    // same-origin (blob) worker that imports DuckDB's worker script.
    const url = URL.createObjectURL(new Blob([`importScripts("${bundle.mainWorker}");`], { type: 'text/javascript' }));
    const worker = new Worker(url);
    const db = new duckdb.AsyncDuckDB(new duckdb.VoidLogger(), worker);
    await db.instantiate(bundle.mainModule, bundle.pthreadWorker);
    URL.revokeObjectURL(url);
    const conn = await db.connect();
    onStatus('DuckDB ready. It runs in your browser.');
    return { db, conn, duckdb };
  })().catch((e) => { loading = null; throw e; });
  return loading;
}
export const isLoaded = () => !!loading;

export const ident = (s) => `"${String(s).replace(/"/g, '""')}"`;
const lit = (s) => `'${String(s).replace(/'/g, "''")}'`;

// Run SQL; every value comes back as a string ('' for NULL), with the column names.
export async function query(sql, { asText = true } = {}) {
  const { conn } = await duck();
  const res = await conn.query(sql);
  const cols = res.schema.fields.map((f) => f.name);
  const rows = res.toArray().map((r) => { const o = r.toJSON(); return cols.map((c) => toText(o[c])); });
  return { cols, rows, asText };
}
function toText(v) {
  if (v == null) return '';
  if (typeof v === 'bigint') return v.toString();
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'object' && typeof v.toString === 'function') return v.toString();
  return String(v);
}

// File names inside DuckDB's in-memory file system are ours to choose: keep them
// simple so a file called "it's.csv" can't break the SQL.
let fileCount = 0;
const vfsName = (ext) => `f${++fileCount}.${ext}`;

// A large CSV: count, per-column stats over every row, and a reservoir sample of
// SAMPLE_ROWS rows as text for the classifier.
export async function readWithDuck(file, name, onStatus) {
  const { db, conn } = await duck(onStatus);
  const vfs = vfsName('csv');
  await db.registerFileBuffer(vfs, new Uint8Array(await file.arrayBuffer()));
  await conn.query(`CREATE OR REPLACE TABLE ${ident(name)} AS SELECT * FROM read_csv(${lit(vfs)}, all_varchar = true, header = true, sample_size = -1)`);
  return describeTable(name, 'csv');
}

// Text columns + stats + a sample of a table already in DuckDB.
export async function describeTable(name, format) {
  const t = ident(name);
  const n = +(await query(`SELECT count(*) FROM ${t}`)).rows[0][0];
  const cols = (await query(`SELECT column_name FROM (DESCRIBE ${t})`)).rows.map((r) => r[0]);
  const stats = {};
  if (cols.length) {
    const parts = cols.map((c, i) => `count(NULLIF(trim(CAST(${ident(c)} AS VARCHAR)), '')) AS ne${i}, approx_count_distinct(${ident(c)}) AS d${i}`);
    const r = (await query(`SELECT ${parts.join(', ')} FROM ${t}`)).rows[0];
    cols.forEach((c, i) => { stats[c] = { rows: n, nonEmpty: +r[2 * i], distinct: +r[2 * i + 1], approx: true }; });
  }
  const sample = n > SAMPLE_ROWS ? ` USING SAMPLE reservoir(${SAMPLE_ROWS} ROWS) REPEATABLE (42)` : '';
  const rows = cols.length ? (await query(`SELECT CAST(COLUMNS(*) AS VARCHAR) FROM ${t}${sample}`)).rows : [];
  return { name, format, cols, rows, totalRows: n, stats: n > rows.length ? stats : undefined, inDuck: true };
}

// A table parsed in the page (CSV, JSON, SQLite) copied into DuckDB as text columns,
// so the safe views can run over it.
export async function loadTable(table) {
  const { db, conn } = await duck();
  const vfs = vfsName('csv');
  const cell = (v) => { v = v ?? ''; return /[",\r\n]/.test(v) || /^\s|\s$/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; };
  const csv = [table.cols, ...table.rows].map((r) => table.cols.map((_, j) => cell(r[j])).join(',')).join('\n') + '\n';
  await db.registerFileText(vfs, csv);
  const types = `{${table.cols.map((c) => `${lit(c)}: 'VARCHAR'`).join(', ')}}`;
  await conn.query(`CREATE OR REPLACE TABLE ${ident(table.name)} AS SELECT * FROM read_csv(${lit(vfs)}, header = true, delim = ',', quote = '"', escape = '"', columns = ${types}, auto_detect = false)`);
  await db.dropFile(vfs);
}

// Run a statement that ends in a SELECT (or a view name) and write the result to a
// file in DuckDB's memory, then hand back its bytes.
export async function exportResult(selectSql, format = 'csv') {
  const { db, conn } = await duck();
  const out = vfsName(format === 'parquet' ? 'parquet' : 'csv');
  await conn.query(`COPY (${selectSql}) TO ${lit(out)} (${format === 'parquet' ? 'FORMAT parquet' : 'FORMAT csv, HEADER true'})`);
  const bytes = await db.copyFileToBuffer(out);
  await db.dropFile(out);
  return bytes;
}

// Statements one at a time (the safe-view SQL is several CREATE VIEW statements).
export async function exec(sql) {
  const { conn } = await duck();
  for (const stmt of splitSql(sql)) await conn.query(stmt);
}
// Split on semicolons outside quotes and comments.
export function splitSql(sql) {
  const out = []; let cur = '', q = null, line = false;
  for (let i = 0; i < sql.length; i++) {
    const c = sql[i];
    if (line) { cur += c; if (c === '\n') line = false; continue; }
    if (q) { cur += c; if (c === q) { if (sql[i + 1] === q) { cur += sql[++i]; } else q = null; } continue; }
    if (c === '-' && sql[i + 1] === '-') { line = true; cur += c; continue; }
    if (c === "'" || c === '"') { q = c; cur += c; continue; }
    if (c === ';') { if (cur.replace(/--[^\n]*/g, '').trim()) out.push(cur.trim()); cur = ''; continue; }
    cur += c;
  }
  if (cur.replace(/--[^\n]*/g, '').trim()) out.push(cur.trim());
  return out;
}
