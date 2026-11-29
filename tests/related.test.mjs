// The related-files workspace (fake-data/related/core.js): one swap map across
// files, keys and joins kept, date gaps kept, nothing real left behind.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv, toCsv, guessRole, suggestRelations, transform, validate, zip, parseDate } from '../fake-data/related/core.js';
import { SAMPLES } from '../fake-data/related/samples.js';
import { detectRules } from '../engine.js';

const load = () => Object.entries(SAMPLES).map(([n, s]) => ({ name: n.replace(/\.csv$/, ''), file: n, ...parseCsv(s) }));
const setup = () => {
  const tables = load(), roles = {};
  for (const t of tables) { roles[t.name] = {}; t.cols.forEach((c, j) => { roles[t.name][c] = guessRole(c, t.rows.map((r) => r[j])); }); }
  return { tables, roles, relations: suggestRelations(tables, roles) };
};

test('CSV round trip keeps quotes, commas and newlines', () => {
  const src = 'a,b\r\n"x, y","say ""hi""\nthere"\r\n';
  const t = parseCsv(src);
  assert.deepEqual(t.rows, [['x, y', 'say "hi"\nthere']]);
  assert.equal(toCsv(t), src);
});

test('finds the customer -> orders and customer -> tickets links', () => {
  const { relations } = setup();
  const s = relations.map((r) => `${r.from.join('.')}>${r.to.join('.')}`).join(' ');
  assert.match(s, /orders\.customer_id>customers\.customer_id|customers\.customer_id>orders\.customer_id/);
  assert.match(s, /support_tickets\.\w+>customers\.\w+|customers\.\w+>support_tickets\.\w+/);
});

for (const mode of ['off', 'global', 'entity']) {
  test(`every check passes with date shift "${mode}"`, async () => {
    const { tables, roles, relations } = setup();
    const cfg = { roles, relations, seed: 'test', rekeyIds: mode !== 'off', dateShift: mode, root: 'customers' };
    const res = await transform(tables, cfg, async (t) => detectRules(t));
    const checks = validate(tables, res.tables, relations, res, cfg);
    assert.ok(checks.length >= 3);
    for (const c of checks) assert.ok(c.ok, c.label);
    const out = res.tables.map(toCsv).join('\n');
    for (const real of ['Maria Lopez', 'maria.lopez@', '4111 1111 1111 1111']) assert.ok(!out.includes(real), real);
  });
}

test('same seed gives the same output; another seed does not', async () => {
  const run = async (seed) => { const { tables, roles, relations } = setup(); return (await transform(tables, { roles, relations, seed, rekeyIds: true, dateShift: 'global', root: 'customers' }, async (t) => detectRules(t))).tables.map(toCsv).join(); };
  assert.equal(await run('a'), await run('a'));
  assert.notEqual(await run('a'), await run('b'));
});

test('dates parse in the usual formats', () => {
  for (const s of ['2024-03-05', '03/05/2024', '2024-03-05T10:20:00Z']) assert.ok(parseDate(s), s);
  assert.equal(parseDate('not a date'), null);
});

test('zip starts with a local file header and ends with the directory record', async () => {
  const z = new Uint8Array(await zip([{ name: 'a.csv', data: 'x\n' }]).arrayBuffer());
  assert.deepEqual([...z.slice(0, 4)], [0x50, 0x4b, 3, 4]);
  assert.ok([...z].join(',').includes([0x50, 0x4b, 5, 6].join(',')));
});

// ---------- from the November 2026 review ----------
import { blockingFailures, rekeyAll, sniffDelimiter, uniqueHeaders } from '../fake-data/related/core.js';

const idTable = (name, col, ids) => ({ name, file: `${name}.csv`, ...parseCsv(`${col}\n${ids.join('\n')}\n`) });
async function rekeyRun(tables, roles, relations, seed) {
  const cfg = { roles, relations, seed, rekeyIds: true, dateShift: 'off' };
  const res = await transform(tables, cfg, async (t) => detectRules(t));
  return { res, checks: validate(tables, res.tables, relations, res, cfg) };
}

test('re-keying 0-9 keeps ten distinct IDs (the review case)', async () => {
  const t = idTable('customers', 'id', [...Array(10).keys()].map(String));
  const { res, checks } = await rekeyRun([t], { customers: { id: 'id' } }, [], 'test');
  const out = res.tables[0].rows.map((r) => r[0]);
  assert.equal(new Set(out).size, 10, out.join(','));
  assert.ok(out.every((v, i) => /^\d$/.test(v) && v !== String(i)), out.join(','));
  assert.deepEqual(blockingFailures(checks), []);
});

test('re-keying never merges IDs in dense one- and two-digit ranges, any seed', () => {
  const cases = [[...Array(10).keys()], [...Array(100).keys()].map((n) => String(n).padStart(2, '0')), [...Array(90).keys()].map((n) => n + 10), [...Array(200).keys()], [...Array(50).keys()]];
  for (const ids of cases) for (const seed of ['test', 'demo', '', 'x7', 'seed-42']) {
    const vals = ids.map(String);
    const { map } = rekeyAll(vals, 'g', seed);
    const out = vals.map((v) => map.get(v));
    assert.equal(new Set(out).size, vals.length, `${vals.length} ids, seed ${seed}`);
    for (const [i, v] of vals.entries()) {
      assert.notEqual(out[i], v, `${v} kept its value`);
      assert.equal(out[i].length, v.length);
      if (v.length > 1) assert.equal(out[i][0] === '0', v[0] === '0', `${v} -> ${out[i]} changed its leading zero`);
    }
  }
});

test('re-keying handles all-zero and punctuation-only IDs without merging', () => {
  const vals = ['0', '00', '000', '0000', '-', '--', '#', 'A-0', 'A-00'];
  const { map, kept } = rekeyAll(vals, 'g', 'test');
  assert.equal(new Set(vals.map((v) => map.get(v))).size, vals.length);
  assert.deepEqual(kept.sort(), ['#', '-', '--']);
  for (const v of ['0', '00', '000', 'A-0']) assert.notEqual(map.get(v), v);
  assert.match(map.get('A-00'), /^A-0\d$/);
});

test('re-keyed parent and child tables still join row for row', async () => {
  for (const seed of ['test', 'demo', 'other']) {
    const ids = [...Array(10).keys()].map(String);
    const parent = idTable('customers', 'customer_id', ids);
    const child = idTable('orders', 'customer_id', [...ids, '3', '3', '7', '0', '9']);
    const relations = [{ from: ['orders', 'customer_id'], to: ['customers', 'customer_id'] }];
    const roles = { customers: { customer_id: 'id' }, orders: { customer_id: 'id' } };
    const { res, checks } = await rekeyRun([parent, child], roles, relations, seed);
    assert.deepEqual(blockingFailures(checks).map((c) => c.label), []);
    const map = new Map(parent.rows.map((r, i) => [r[0], res.tables[0].rows[i][0]]));
    child.rows.forEach((r, i) => assert.equal(res.tables[1].rows[i][0], map.get(r[0])));
  }
});

test('an export with a failed check is blocked', async () => {
  const t = idTable('customers', 'id', [...Array(10).keys()].map(String));
  const cfg = { roles: { customers: { id: 'id' } }, relations: [], seed: 'test', rekeyIds: true, dateShift: 'off' };
  const res = await transform([t], cfg, async (x) => detectRules(x));
  res.tables[0].rows[9][0] = res.tables[0].rows[0][0];            // two IDs merged, as before the fix
  const bad = blockingFailures(validate([t], res.tables, [], res, cfg));
  assert.ok(bad.some((c) => /10 distinct values became 9/.test(c.label)), bad.map((c) => c.label).join(' | '));
});

test('delimiter sniffing ignores delimiters inside quotes (the review case)', () => {
  const t = parseCsv('"last, first, middle";email\n"Whitcombe, Eleanor, A";eleanor@example.org\n');
  assert.equal(t.delim, ';');
  assert.deepEqual(t.cols, ['last, first, middle', 'email']);
  assert.deepEqual(t.rows, [['Whitcombe, Eleanor, A', 'eleanor@example.org']]);
  assert.equal(t.ragged, 0);
});

test('comma, tab, semicolon and pipe files keep their columns and values', () => {
  for (const d of [',', '\t', ';', '|']) {
    const others = [',', '\t', ';', '|'].filter((x) => x !== d).join('');
    const cells = [[`head ${others} one`, 'two\nlines', 'three'], [`a${d}b`, `x ${others}`, 'say "hi"'], ['1', '', `${d}${d}`]];
    const src = cells.map((r) => r.map((v) => `"${v.replace(/"/g, '""')}"`).join(d)).join('\r\n') + '\r\n';
    assert.equal(sniffDelimiter(src), d, JSON.stringify(d));
    const t = parseCsv(src);
    assert.deepEqual([t.cols, ...t.rows], cells);
    assert.equal(t.ragged, 0);
    assert.deepEqual(parseCsv(src, { delim: d }).rows, cells.slice(1));       // picked by hand
  }
});

test('repeated headers get names no other column has', () => {
  assert.deepEqual(uniqueHeaders(['name', 'name', 'name_2']), ['name', 'name_3', 'name_2']);
  assert.deepEqual(uniqueHeaders(['constructor', 'constructor', '__proto__', '__proto__', 'toString']), ['constructor', 'constructor_2', '__proto__', '__proto___2', 'toString']);
  assert.deepEqual(uniqueHeaders(['', 'column_1', '']), ['column_1', 'column_1_2', 'column_3']);
  for (const h of [['a', 'a', 'a', 'a_2', 'a_3'], ['x_2', 'x', 'x', 'x']]) assert.equal(new Set(uniqueHeaders(h)).size, h.length, h.join(','));
});
