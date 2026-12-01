// Data Map (data-map/core.js): what each column holds, the actions, and the exports.
// The safe-view SQL itself is run in DuckDB by tests/data_map_sql.py.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseCsv } from '../fake-data/related/core.js?v=pt4';
import {
  mapDataset, profileColumn, classify, contract, dbtSchema, safeSql, markdownReport, summary,
  tableName, parseJson, shapeOf, recommend, columnSql, makeRecipe,
} from '../data-map/core.js?v=pt4';
import { splitSql } from '../data-map/duck.js?v=pt4';

const here = (p) => new URL(p, import.meta.url);
const customers = { name: 'customers', format: 'csv', ...parseCsv(readFileSync(here('../data-map/samples/customers.csv'), 'utf8')) };
const col = (name, values) => classify(profileColumn(name, values));
const byName = (map, table, name) => map.tables.find((t) => t.name === table).columns.find((c) => c.name === name);

// ---------- the sample ----------
const map = mapDataset([customers]);
const expect = {
  customer_id: ['key', 'hash'], full_name: ['direct', 'drop'], email: ['direct', 'hash'], phone: ['direct', 'mask'],
  ssn: ['direct', 'drop'], date_of_birth: ['quasi'], gender: ['quasi'], zip: ['quasi'], city: ['quasi'],
  signup_date: ['quasi'], plan: ['none', 'keep'], lifetime_value: ['none', 'keep'], notes: ['text', 'scrub'],
};
for (const [name, [category, action]] of Object.entries(expect)) test(`customers.${name} is ${category}`, () => {
  const c = byName(map, 'customers', name);
  assert.equal(c.category, category, c.reasons.join('; '));
  if (action) assert.equal(c.action, action);
});
test('customers: types found from values', () => {
  assert.equal(byName(map, 'customers', 'email').type, 'EMAIL');
  assert.equal(byName(map, 'customers', 'ssn').type, 'SSN');
  assert.equal(byName(map, 'customers', 'phone').type, 'PHONE');
  assert.equal(byName(map, 'customers', 'email').confidence, 'high');
});
test('customers: the risk check reaches k on the quasi-identifiers', () => {
  const r = map.tables[0].risk;
  assert.ok(r.qi.includes('zip') && r.qi.includes('date_of_birth') && r.qi.includes('gender'));
  assert.ok(!r.qi.includes('signup_date'), 'event dates are not in the default check');
  assert.ok(r.assessment.atRisk > 0);
  assert.equal(r.suggestion.reached, true);
  assert.ok(r.suggestion.result.k >= 5);
  // the map's actions follow the suggestion
  for (const [c, step] of Object.entries(r.suggestion.steps)) {
    const m = byName(map, 'customers', c);
    assert.equal(m.action, step === 'drop' ? 'drop' : 'generalize');
  }
});

// ---------- single columns ----------
test('an empty column is none, or low confidence when its name says more', () => {
  assert.equal(col('extra', ['', '  ', '', null]).category, 'none');
  const c = col('email', ['', '', '']);
  assert.equal(c.confidence, 'low');
  assert.match(c.reasons[0], /every value is empty/);
});
test('emails under an odd name are found by their values', () => {
  const c = col('field_7', ['ann@example.com', 'bo@example.org', 'cy@example.net', 'di@example.com', 'ed@example.com']);
  assert.equal(c.category, 'direct');
  assert.equal(c.type, 'EMAIL');
  assert.equal(c.confidence, 'high');
});
test('a column named email full of numbers is low confidence', () => {
  const c = col('email', ['1', '2', '3', '4', '5', '6']);
  assert.equal(c.confidence, 'low');
});
test('free text with emails inside is text', () => {
  const c = col('comment', ['Call me back please, my email is ann@example.com thanks', 'Ok, all sorted now.', 'Reached on 415-555-0137 after lunch', 'No answer.']);
  assert.equal(c.category, 'text');
  assert.equal(c.action, undefined);
  assert.equal(recommend(c).action, 'scrub');
});
test('a unique id column is a key', () => {
  const c = col('order_id', Array.from({ length: 50 }, (_, i) => `O-${1000 + i}`));
  assert.equal(c.category, 'key');
});
test('a plain category column is none', () => {
  const c = col('plan', ['free', 'pro', 'free', 'team', 'pro']);
  assert.equal(c.category, 'none');
});
test('secrets are dropped', () => {
  const c = col('api_token', ['ghp_' + 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8', 'ghp_' + 'Z9y8X7w6V5u4T3s2R1q0P9o8N7m6L5k4J3i2']);
  assert.equal(c.category, 'secret');
  assert.equal(recommend(c).action, 'drop');
});
test('shapes', () => {
  assert.equal(shapeOf('C-1001'), 'A-999…');
  assert.equal(shapeOf('ab'), 'aa');
  assert.match(shapeOf('word '.repeat(20)), /^text, 20 words$/);
});

// ---------- joins ----------
test('a join between two tables is found and marked', () => {
  const orders = { name: 'orders', cols: ['order_id', 'customer_id', 'amount'], rows: customers.rows.slice(0, 60).map((r, i) => [`O-${i}`, r[0], String(10 + i)]) };
  const m = mapDataset([customers, orders]);
  assert.ok(m.relations.some((r) => r.from.join('.') === 'orders.customer_id' && r.to.join('.') === 'customers.customer_id'), JSON.stringify(m.relations));
  const fk = byName(m, 'orders', 'customer_id');
  assert.equal(fk.joinKey, true);
  assert.equal(fk.action, 'hash');
  // both sides hash the same way, so the safe views still join
  const sql = safeSql(m, { salt: 's' });
  assert.equal((sql.match(/sha256\('s' \|\| trim\(CAST\("customer_id" AS VARCHAR\)\)\)/g) || []).length, 2);
});

// ---------- nothing from the data leaks into the exports ----------
// Every value of every personal column (plain categories like "free" can be ordinary words).
const personal = customers.cols.map((c, j) => [byName(map, 'customers', c), j]).filter(([c]) => !['none', 'key'].includes(c.category)).map(([, j]) => j);
const values = new Set(customers.rows.flatMap((r) => personal.map((j) => r[j].trim())).filter((v) => v.length >= 4 && !/^\d+(\.\d+)?$/.test(v)));
const exportsOf = (m) => ({
  contract: JSON.stringify(contract(m, { generatedAt: 'x' })), dbt: dbtSchema(m), sql: safeSql(m), report: markdownReport(m),
});
for (const [kind, text] of Object.entries(exportsOf(map))) test(`no values from the data in the ${kind}`, () => {
  const names = new Set(customers.cols);
  for (const v of values) if (!names.has(v)) assert.ok(!text.includes(v), `${kind} contains "${v}"`);
});

// ---------- the contract matches its JSON Schema ----------
const schema = JSON.parse(readFileSync(here('../data-map/contract.schema.json'), 'utf8'));
function validate(v, s, path = '$', errs = []) {
  if (s.$ref) s = s.$ref.split('/').slice(1).reduce((o, k) => o[k], schema);
  const types = s.type ? [].concat(s.type) : null;
  const typeOf = (x) => (x === null ? 'null' : Array.isArray(x) ? 'array' : Number.isInteger(x) ? 'integer' : typeof x);
  if (types && !types.some((t) => t === typeOf(v) || (t === 'number' && typeof v === 'number'))) { errs.push(`${path}: ${typeOf(v)} not ${types}`); return errs; }
  if ('const' in s && v !== s.const) errs.push(`${path}: not ${s.const}`);
  if (s.enum && !s.enum.includes(v)) errs.push(`${path}: ${v} not in enum`);
  if (s.minimum != null && v < s.minimum) errs.push(`${path}: below ${s.minimum}`);
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    for (const r of s.required || []) if (!(r in v)) errs.push(`${path}: missing ${r}`);
    for (const [k, sub] of Object.entries(s.properties || {})) if (k in v) validate(v[k], sub, `${path}.${k}`, errs);
  }
  if (Array.isArray(v) && s.items) v.forEach((x, i) => validate(x, s.items, `${path}[${i}]`, errs));
  return errs;
}
test('the contract validates against contract.schema.json', () => {
  const orders = { name: 'orders', cols: ['order_id', 'customer_id'], rows: customers.rows.slice(0, 40).map((r, i) => [`O-${i}`, r[0]]) };
  const c = contract(mapDataset([customers, orders, { name: 'empty', cols: ['a'], rows: [] }]));
  assert.deepEqual(validate(c, schema), []);
  assert.equal(c.datasets[0].columns.find((x) => x.name === 'email').profile.pattern, null, 'no pattern for personal columns');
});
test('the validator catches a bad contract', () => {
  const c = contract(map);
  c.datasets[0].columns[0].action.kind = 'encrypt';
  delete c.datasets[0].rows;
  assert.equal(validate(c, schema).length, 2);
});

// ---------- odd names and tables ----------
test('column names with quotes and spaces are quoted in SQL and YAML', () => {
  const t = { name: 'weird', cols: ['he said "hi"', 'e mail', '1st'], rows: [['a', 'x@example.com', '1'], ['b', 'y@example.com', '2']] };
  const m = mapDataset([t]);
  const sql = safeSql(m);
  assert.ok(sql.includes('"he said ""hi"""'));
  assert.ok(dbtSchema(m).includes('- name: "e mail"'));
  assert.ok(dbtSchema(m).includes('- name: "1st"'));
});
test('a table with every column dropped still gives valid SQL', () => {
  const m = mapDataset([{ name: 't', cols: ['ssn'], rows: [['123-45-6789'], ['987-65-4320']] }]);
  assert.ok(safeSql(m).includes('NULL AS no_columns_kept'));
});
test('the salt is quoted', () => {
  assert.equal(columnSql({ name: 'e', action: 'hash' }, { salt: "it's" }), `sha256('it''s' || trim(CAST("e" AS VARCHAR)))`);
  // emails ignore case; every other hashed column is exact
  assert.equal(columnSql({ name: 'e', action: 'hash', type: 'EMAIL' }, { salt: 's' }), `sha256('s' || lower(trim(CAST("e" AS VARCHAR))))`);
});
test('summary counts', () => {
  const s = summary(map);
  assert.equal(s.tables, 1);
  assert.equal(s.columns, customers.cols.length);
  assert.equal(s.rows, customers.rows.length);
  assert.equal(s.direct, 4);
});

// ---------- helpers ----------
test('tableName', () => {
  const taken = new Set();
  assert.equal(tableName('Customer Export (May).csv', taken), 'customer_export_may');
  assert.equal(tableName('customer export may.tsv', taken), 'customer_export_may_2');
  assert.equal(tableName('2024.csv', taken), 't_2024');
  assert.equal(tableName('???.csv', taken), 'table');
});
test('parseJson: array, JSON Lines, wrapper object, nesting', () => {
  const a = parseJson('[{"a":1,"b":{"c":"x"}},{"a":2,"d":[1,2]}]');
  assert.deepEqual(a.cols, ['a', 'b.c', 'd']);
  assert.deepEqual(a.rows, [['1', 'x', ''], ['2', '', '[1,2]']]);
  const l = parseJson('{"a":1}\n\n{"a":null}\n');
  assert.deepEqual(l.rows, [['1'], ['']]);
  const w = parseJson('{"meta":{"n":2},"customers":[{"id":1},{"id":2}]}');
  assert.deepEqual(w.cols, ['id']);
  assert.equal(parseJson('﻿{"x":"y"}').rows[0][0], 'y');
  assert.throws(() => parseJson('{"a":1}\n{oops}'), /line 2/);
});
test('splitSql keeps semicolons in strings and comments', () => {
  assert.deepEqual(splitSql("SELECT ';' AS a; -- x; y\nSELECT \"b;\" FROM t;\n-- only a comment;"), ["SELECT ';' AS a", '-- x; y\nSELECT "b;" FROM t']);
  assert.deepEqual(splitSql("SELECT 'it''s; fine'"), ["SELECT 'it''s; fine'"]);
});
test('row numbers that happen to overlap are not a join', () => {
  const patients = { name: 'patients', cols: ['patient_id', 'mrn'], rows: Array.from({ length: 60 }, (_, i) => [String(i + 1), `MRN-${100000 + i * 7}`]) };
  const visits = { name: 'visits', cols: ['visit_id', 'patient_id', 'reason'], rows: Array.from({ length: 150 }, (_, i) => [String(i + 1), String((i * 13) % 60 + 1), 'checkup']) };
  const rel = mapDataset([patients, visits]).relations.map((r) => `${r.from.join('.')}>${r.to.join('.')}`);
  assert.deepEqual(rel, ['visits.patient_id>patients.patient_id']);
});

// ---------- review finding (Nov 2026): one email among ordinary values ----------
// The profile counted EMAIL: 1, then the column was called "nothing personal" and kept.
const statusRows = (n, at, value) => Array.from({ length: n }, (_, i) => [i === at ? value : `Order ${i} shipped and is on its way`]);
for (const [n, at] of [[30, 0], [30, 29], [300, 0], [300, 299]]) {
  test(`a rare email (1 of ${n}, value ${at + 1}) is never a clean keep`, () => {
    const c = mapDataset([{ name: 't', cols: ['status'], rows: statusRows(n, at, 'maria.lopez@example.com') }]).tables[0].columns[0];
    assert.notEqual(c.category, 'none');
    assert.notEqual(c.action, 'keep');
    assert.equal(c.confidence, 'low');
    assert.match(c.reasons.join(' '), /1 of \d+ distinct values .*email/i);
    const r = makeRecipe(mapDataset([{ name: 't', cols: ['status'], rows: statusRows(n, at, 'maria.lopez@example.com') }]));
    assert.equal(r.tables.t.columns.status.action, 'scrub');
  });
}
test('a rare SSN inside a longer value, and a name only the model found, are never a clean keep', () => {
  const rows = statusRows(30, 12, 'Order 12 shipped, SSN 123-45-6789 on file');
  assert.equal(mapDataset([{ name: 't', cols: ['status'], rows }]).tables[0].columns[0].action, 'scrub');
  // the model path: a name in 1 of 300 values, found by the model alone
  const rows2 = statusRows(300, 150, 'Priya Raman');
  const modelSpans = { t: { status: new Map(rows2.map(([v]) => [v, v === 'Priya Raman' ? [{ start: 0, end: 11, type: 'PERSON' }] : []])) } };
  const c = mapDataset([{ name: 't', cols: ['status'], rows: rows2 }], { modelSpans }).tables[0].columns[0];
  assert.equal(c.action, 'scrub');
});
