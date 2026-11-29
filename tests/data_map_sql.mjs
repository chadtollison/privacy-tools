// node tests/data_map_sql.mjs <salt> <name=file.csv>...  prints the Data Map's
// safe-view SQL and map as JSON, for tests/test_data_map_sql.py.
import { readFileSync } from 'node:fs';
import { parseCsv } from '../fake-data/related/core.js?v=pt4';
import { mapDataset, safeSql } from '../data-map/core.js?v=pt4';
const [salt, ...files] = process.argv.slice(2);
const tables = files.map((a) => { const [name, f] = a.split('='); return { name, ...parseCsv(readFileSync(f, 'utf8')) }; });
const map = mapDataset(tables);
const cols = Object.fromEntries(map.tables.map((t) => [t.name, Object.fromEntries(t.columns.map((c) => [c.name, { category: c.category, type: c.type, action: c.action, step: c.step }]))]));
console.log(JSON.stringify({ sql: safeSql(map, { salt }), relations: map.relations, cols }));
