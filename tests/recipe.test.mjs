// recipe.js against tests/fixtures/recipe.json (python/tests/test_recipe.py runs the
// same cases), and recipes written by the Data Map.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { applyRecipe, checkRecipe, coverage, hashValue } from '../recipe.js?v=pt4';
import { mapDataset, makeRecipe } from '../data-map/core.js?v=pt4';
import { parseCsv } from '../fake-data/related/core.js?v=pt4';

const F = JSON.parse(readFileSync(new URL('./fixtures/recipe.json', import.meta.url), 'utf8'));
for (const c of F.cases) test(`recipe: ${c.name}`, async () => {
  if (c.error) return assert.rejects(applyRecipe(c.recipe, F.table, { salt: c.salt }), (e) => e.message.startsWith(c.error));
  const r = await applyRecipe(c.recipe, F.table, { salt: c.salt });
  assert.deepEqual({ cols: r.cols, rows: r.rows }, c.expect);
});

test('hashes match the safe-view SQL: sha256(salt || trim(v)), lower() only when asked', async () => {
  const { createHash } = await import('node:crypto');
  assert.equal(await hashValue('  Ann@Example.com ', 's', 'lower'), createHash('sha256').update('sann@example.com').digest('hex'));
  assert.equal(await hashValue('  AbC123 ', 's'), createHash('sha256').update('sAbC123').digest('hex'));
});

// Review finding (Nov 2026): lowercasing every hash merged two case-sensitive IDs, and an
// equality self-join on the hashed column grew from 2 rows to 4.
test('IDs that differ only in case keep different hashes, so joins keep their size', async () => {
  const recipe = { scrubpii_recipe: 1, tables: { t: { columns: { id: { action: 'hash' }, email: { action: 'hash', normalize: 'lower' } } } } };
  const r = await applyRecipe(recipe, { name: 't', cols: ['id', 'email'], rows: [['AbC123', 'Ann@Example.com'], ['abc123', 'ann@example.com']] }, { salt: 's' });
  assert.notEqual(r.rows[0][0], r.rows[1][0]);
  const pairs = r.rows.flatMap((a) => r.rows.filter((b) => b[0] === a[0]));
  assert.equal(pairs.length, 2);
  assert.equal(r.rows[0][1], r.rows[1][1]);          // the email column asked for lower()
  assert.ok(checkRecipe({ ...recipe, tables: { t: { columns: { id: { action: 'keep', normalize: 'lower' } } } } }).length);
});

const customers = { name: 'customers', ...parseCsv(readFileSync(new URL('../data-map/samples/customers.csv', import.meta.url), 'utf8')) };
test('a Data Map recipe is valid, covers every column and protects the sample', async () => {
  const recipe = makeRecipe(mapDataset([customers]));
  assert.deepEqual(checkRecipe(recipe), []);
  assert.deepEqual(coverage(recipe, 'customers', customers.cols), { unlisted: [], missing: [] });
  const r = await applyRecipe(recipe, customers, { salt: 'x' });
  assert.equal(r.rows.length, customers.rows.length);
  assert.ok(!r.cols.includes('ssn'));
  const text = r.rows.flat().join('\n');
  assert.ok(!/@example\.(com|org|net)|\d{3}-\d{2}-\d{4}|\(\d{3}\) \d{3}-\d{4}/.test(text), 'no email, SSN or phone left');
  const raw = JSON.stringify(recipe);
  for (const v of ['Maria', 'example.com', '94110']) assert.ok(!raw.includes(v), `recipe holds no values (${v})`);
});
test('a new column fails a Data Map recipe until it is added', async () => {
  const recipe = makeRecipe(mapDataset([customers]));
  const wider = { ...customers, cols: [...customers.cols, 'passport'], rows: customers.rows.map((r) => [...r, 'X1234567']) };
  await assert.rejects(applyRecipe(recipe, wider, { salt: 'x' }), /columns not in the recipe: passport/);
});
