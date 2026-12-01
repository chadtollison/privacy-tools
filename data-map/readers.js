// Turn dropped files into tables: { name, format, cols, rows, totalRows?, stats? }.
// CSV and JSON are parsed in the page (CSV over BIG_CSV goes through DuckDB),
// Parquet through hyparquet and SQLite databases through sql.js, all loaded from
// cdn.jsdelivr.net only when needed. Every value becomes text.
import { parseCsv } from '../fake-data/related/core.js?v=pt4';
import { parseJson, tableName } from './core.js?v=dm5';
import { readWithDuck, SAMPLE_ROWS } from './duck.js?v=pt4';
import { readText } from '../ui.js?v=pt4';

export const BIG_CSV = 25 * 1024 * 1024;
export const ACCEPT = '.csv,.tsv,.txt,.json,.jsonl,.ndjson,.parquet,.sqlite,.sqlite3,.db';
const SQLJS = 'https://cdn.jsdelivr.net/npm/sql.js@1.13.0/dist/';
const HYPARQUET = 'https://cdn.jsdelivr.net/npm/hyparquet@1.33.0/+esm';
const COMPRESSORS = 'https://cdn.jsdelivr.net/npm/hyparquet-compressors@1.1.2/+esm';

export function kindOf(file) {
  const ext = file.name.toLowerCase().split('.').pop();
  if (['csv', 'tsv', 'txt'].includes(ext)) return 'csv';
  if (['json', 'jsonl', 'ndjson'].includes(ext)) return 'json';
  if (ext === 'parquet') return 'parquet';
  if (['sqlite', 'sqlite3', 'db'].includes(ext)) return 'sqlite';
  if (['xlsx', 'xls'].includes(ext)) throw new Error('Excel files: save the sheet as CSV first');
  throw new Error(`can't read .${ext} files (CSV, JSON, Parquet and SQLite work)`);
}

export async function readFile(file, taken, onStatus = () => {}) {
  const kind = kindOf(file);
  if (kind === 'csv' && file.size > BIG_CSV) {
    const t = await readWithDuck(file, tableName(file.name, taken), onStatus);
    return [{ ...t, format: kind, file: file.name }];
  }
  if (kind === 'parquet') return [await readParquet(file, tableName(file.name, taken), onStatus)];
  if (kind === 'sqlite') return readSqlite(file, taken, onStatus);
  const text = await readText(file);
  if (!text.trim()) throw new Error('the file is empty');
  const parsed = kind === 'json' ? parseJson(text) : parseCsv(text);
  if (!parsed.cols.length) throw new Error('no columns found');
  return [{ name: tableName(file.name, taken), format: kind, file: file.name, cols: parsed.cols, rows: parsed.rows, ragged: parsed.ragged || 0 }];
}

// ---------- SQLite ----------
let sqljs;
function loadSqlJs(onStatus) {
  if (sqljs) return sqljs;
  sqljs = new Promise((resolve, reject) => {
    onStatus('Loading the SQLite reader (about 1 MB)…');
    const s = document.createElement('script');
    s.src = `${SQLJS}sql-wasm.js`;
    s.onload = () => window.initSqlJs({ locateFile: (f) => SQLJS + f }).then(resolve, reject);
    s.onerror = () => reject(new Error("the SQLite reader couldn't load (offline or blocked)"));
    document.head.appendChild(s);
  }).catch((e) => { sqljs = null; throw e; });
  return sqljs;
}
async function readSqlite(file, taken, onStatus) {
  const SQL = await loadSqlJs(onStatus);
  const db = new SQL.Database(new Uint8Array(await file.arrayBuffer()));
  try {
    const names = (db.exec("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")[0]?.values || []).map((r) => r[0]);
    if (!names.length) throw new Error('no tables in this database');
    const q = (s) => `"${String(s).replace(/"/g, '""')}"`;
    return names.map((n) => {
      const total = db.exec(`SELECT count(*) FROM ${q(n)}`)[0].values[0][0];
      const cols = db.exec(`PRAGMA table_info(${q(n)})`)[0]?.values.map((r) => r[1]) || [];
      const res = db.exec(`SELECT * FROM ${q(n)}${total > SAMPLE_ROWS ? ` ORDER BY random() LIMIT ${SAMPLE_ROWS}` : ''}`)[0];
      const rows = (res?.values || []).map((r) => r.map((v) => (v == null ? '' : v instanceof Uint8Array ? `<${v.length} bytes>` : String(v))));
      return { name: tableName(n, taken), format: 'sqlite', file: file.name, cols, rows, totalRows: total };
    });
  } finally { db.close(); }
}

// ---------- Parquet ----------
// The first SAMPLE_ROWS rows (the row count comes from the file's footer, so it
// covers every row). Snappy is built in; zstd, gzip, brotli and lz4 come from
// hyparquet-compressors.
export function parquetText(v) {
  if (v == null) return '';
  if (typeof v === 'bigint') return v.toString();
  if (v instanceof Date) return isNaN(v) ? '' : v.getUTCHours() || v.getUTCMinutes() || v.getUTCSeconds() || v.getUTCMilliseconds() ? v.toISOString() : v.toISOString().slice(0, 10);
  if (v instanceof Uint8Array) return `<${v.length} bytes>`;
  if (typeof v === 'object') return JSON.stringify(v, (_, x) => (typeof x === 'bigint' ? x.toString() : x));
  return String(v);
}
async function readParquet(file, name, onStatus) {
  onStatus('Loading the Parquet reader…');
  const [{ parquetMetadata, parquetReadObjects }, { compressors }] = await Promise.all([import(HYPARQUET), import(COMPRESSORS)]);
  const buf = await file.arrayBuffer();
  const meta = parquetMetadata(buf);
  const total = Number(meta.num_rows);
  const objs = await parquetReadObjects({ file: buf, rowStart: 0, rowEnd: Math.min(total, SAMPLE_ROWS), compressors });
  const cols = meta.schema.slice(1).filter((s) => !s.num_children).map((s) => s.name);
  const top = objs.length ? Object.keys(objs[0]) : cols;
  onStatus('');
  return { name, format: 'parquet', file: file.name, cols: top, rows: objs.map((o) => top.map((c) => parquetText(o[c]))), totalRows: total, firstRows: total > SAMPLE_ROWS };
}
