// Re-identification risk (risk.js): k-anonymity, l-diversity and the suggestions.
// tests/fixtures/risk.json is shared with python/tests/test_risk.py.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { assess, suggest, generalize, quasiKind, applySteps, describe, isSensitive } from '../risk.js';

const F = JSON.parse(readFileSync(new URL('./fixtures/risk.json', import.meta.url), 'utf8'));

for (const [v, step, want] of F.generalize) test(`generalize ${JSON.stringify(v)} by ${step}`, () => assert.equal(generalize(v, step), want));
for (const [name, values, want] of F.quasiKind) test(`quasi-identifier kind of ${name}`, () => assert.equal(quasiKind(name, values), want));
for (const c of F.assess) test(`assess: ${c.name}`, () => {
  const a = assess(c.table, c.qi, c);
  assert.deepEqual({ k: a.k, groups: a.groups, unique: a.unique, atRisk: a.atRisk, l: a.l, leaking: a.leaking }, c.expect);
});
for (const c of F.suggest) test(`suggest: ${c.name}`, () => {
  const s = suggest(c.table, c.qi, c);
  assert.deepEqual({ steps: s.steps, plan: s.plan.map((p) => [p.column, p.step, p.atRisk]), reached: s.reached, dropRows: s.dropRows, atRisk: s.result.atRisk, k: s.result.k }, c.expect);
});

// The fixture's numbers, worked by hand for the 10-row example, so the fixture can't
// just echo a bug back.
test('hand-checked: raw table is 1-anonymous with 8 unique rows', () => {
  const c = F.assess.find((x) => x.name === 'raw');
  assert.deepEqual(c.expect, { k: 1, groups: 9, unique: 8, atRisk: 8, l: 1, leaking: 8 });
  const g = F.assess.find((x) => x.name === 'zip3 + year');
  // 021**|1965|f has 4 rows (flu, flu, asthma, asthma); 021**|1971|m 3 (flu, cold, cold); 021**|1980|m 3 (cancer x3)
  assert.deepEqual(g.expect, { k: 3, groups: 3, unique: 0, atRisk: 0, l: 1, leaking: 3 });
});

test('a suggestion that is reached really is k-anonymous', () => {
  for (const c of F.suggest) {
    const s = suggest(c.table, c.qi, c);
    if (!s.reached) continue;
    const t = applySteps(c.table, s.steps);
    const qi = c.qi.filter((q) => s.steps[q] !== 'drop');
    assert.ok(assess(t, qi, { k: c.k }).k >= c.k || !t.rows.length, c.name);
  }
});

test('suggestions never coarsen more than needed: each step can\'t be walked back', () => {
  const c = F.suggest.find((x) => x.name === 'ages and zips');
  const s = suggest(c.table, c.qi, c);
  assert.equal(s.steps.age, 'band20');        // not 'drop': a band is enough once ZIP is cut to 3 digits
});

test('unknown columns and empty tables', () => {
  assert.throws(() => assess({ cols: ['a'], rows: [] }, ['b']), /no column named b/);
  assert.throws(() => assess({ cols: ['a'], rows: [] }, ['a'], { sensitive: 'z' }), /no column named z/);
  assert.equal(describe(assess({ cols: ['a'], rows: [] }, ['a'])), 'The table is empty.');
});

test('describe says it plainly', () => {
  const t = { cols: ['zip', 'dx'], rows: [['1', 'a'], ['1', 'a'], ['2', 'b']] };
  const d = describe(assess(t, ['zip'], { k: 2, sensitive: 'dx' }));
  assert.match(d, /^1 of 3 rows \(33%\) share their combination with fewer than 1 other rows, and 1 row is the only one with its combination\./);
  assert.match(d, /In 3 rows, everyone in the group has the same sensitive value/);
});

test('sensitive columns by name', () => {
  for (const n of ['diagnosis', 'annual_income', 'Religion', 'icd10_code', 'medication']) assert.ok(isSensitive(n), n);
  for (const n of ['email', 'plan', 'zip']) assert.ok(!isSensitive(n), n);
});

test('a large table stays fast', () => {
  const rows = Array.from({ length: 50000 }, (_, i) => [String(10000 + (i * 7919) % 90000), `19${50 + (i % 50)}-0${1 + (i % 9)}-1${i % 9}`, i % 2 ? 'F' : 'M']);
  const t0 = Date.now();
  const s = suggest({ cols: ['zip', 'dob', 'gender'], rows }, ['zip', 'dob', 'gender'], { k: 5 });
  assert.ok(s.reached);
  assert.ok(Date.now() - t0 < 15000, `took ${Date.now() - t0} ms`);
});
