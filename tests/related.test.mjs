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
