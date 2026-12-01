// node scripts/make_recipe_fixtures.mjs  writes tests/fixtures/recipe.json: recipe
// cases with the browser's output (recipe.js, rules only), which the Python runner
// (python/tests/test_recipe.py) must match exactly.
import { writeFileSync } from 'node:fs';
import { applyRecipe } from '../recipe.js?v=pt4';

const table = {
  name: 'customers',
  cols: ['id', 'name', 'email', 'phone', 'card', 'ip', 'zip', 'dob', 'age', 'notes', 'plan', 'ssn'],
  rows: [
    ['C-1001', 'Maria Lopez', 'Maria.Lopez@Example.com ', '(415) 555-0137', '4111 1111 1111 1111', '203.0.113.42', '94110', '1957-01-14', '67', 'Call back at 415-555-0137 or maria@example.com.', 'pro', '123-45-6789'],
    ['C-1002', 'Émile Zola', 'emile@example.org', '+1 617 555 0182', '5500-0000-0000-0004', '2001:db8::1', '02139-4307', '03/15/1971', '34.5', '', 'free', ''],
    ['C-1003', '', '', '', '', '', '', 'not a date', 'n/a', 'No personal data here.', 'team', '987-65-4320'],
    ['  ', 'O', 'a@b@c', '12', '1', '10.0.0.1', '9', '1999', '-3', 'Key is AKIAIOSFODNN7EXAMPLE ok', '', '000-00-0000'],
    // Two IDs that differ only in case stay two IDs; the email column ignores case.
    ['c-1001', '', 'MARIA.LOPEZ@EXAMPLE.COM', '', '', '', '', '', '', '', '', ''],
  ],
};
const full = {
  scrubpii_recipe: 1, unlisted: 'error',
  tables: { customers: { columns: {
    id: { action: 'hash' }, name: { action: 'mask', type: 'PERSON' }, email: { action: 'hash', normalize: 'lower' }, phone: { action: 'mask', type: 'PHONE' },
    card: { action: 'mask', type: 'CREDIT_CARD' }, ip: { action: 'mask', type: 'IP_ADDRESS' }, zip: { action: 'generalize', step: 'zip3' },
    dob: { action: 'generalize', step: 'year' }, age: { action: 'generalize', step: 'band10' }, notes: { action: 'scrub' }, plan: { action: 'keep' }, ssn: { action: 'drop' },
  } } },
};
const variant = (patch) => JSON.parse(JSON.stringify({ ...full, ...patch }));
const masks = { ...full, tables: { customers: { columns: Object.fromEntries(table.cols.map((c) => [c, { action: 'mask', type: { email: 'EMAIL', ssn: 'SSN', plan: null }[c] ?? full.tables.customers.columns[c].type ?? null }])) } } };
const decade = variant({}); decade.tables.customers.columns.dob = { action: 'generalize', step: 'decade' }; decade.tables.customers.columns.zip = { action: 'generalize', step: 'zip2' };
const month = variant({}); month.tables.customers.columns.dob = { action: 'generalize', step: 'month' }; month.tables.customers.columns.age = { action: 'generalize', step: 'band5' };
const partial = variant({}); delete partial.tables.customers.columns.notes; delete partial.tables.customers.columns.plan;
const renamed = variant({}); renamed.tables = { people: renamed.tables.customers };
const two = variant({}); two.tables.orders = { columns: { id: { action: 'keep' } } };

const cases = [
  ['every action', full, 'salt-1'],
  ['every column masked', masks, ''],
  ['decade and zip2', decade, 's'],
  ['month and 5-year bands', month, 's'],
  ['unlisted columns are an error', partial, 's'],
  ['unlisted columns kept', { ...partial, unlisted: 'keep' }, 's'],
  ['unlisted columns dropped', { ...partial, unlisted: 'drop' }, 's'],
  ['unlisted columns scrubbed', { ...partial, unlisted: 'scrub' }, 's'],
  ['the only table is used whatever its name', renamed, 's'],
  ['two tables and no match is an error', { ...two, tables: { orders: two.tables.orders, people: two.tables.customers } }, 's'],
  ['bad action', variant({ tables: { customers: { columns: { id: { action: 'encrypt' } } } } }), 's'],
  ['generalize without a step', variant({ tables: { customers: { columns: { id: { action: 'generalize' } } } } }), 's'],
  ['normalize on a column that is not hashed', variant({ tables: { customers: { columns: { ...full.tables.customers.columns, id: { action: 'keep', normalize: 'lower' } } } } }), 's'],
  ['unknown normalize', variant({ tables: { customers: { columns: { ...full.tables.customers.columns, id: { action: 'hash', normalize: 'upper' } } } } }), 's'],
  ['wrong version', variant({ scrubpii_recipe: 2 }), 's'],
];
const out = [];
for (const [name, recipe, salt] of cases) {
  try {
    const r = await applyRecipe(recipe, table, { salt });
    out.push({ name, recipe, salt, expect: { cols: r.cols, rows: r.rows } });
  } catch (e) {
    out.push({ name, recipe, salt, error: e.message.split(':')[0] });
  }
}
writeFileSync(new URL('../tests/fixtures/recipe.json', import.meta.url), JSON.stringify({ table, cases: out }, null, 1) + '\n');
console.log(out.map((c) => `${c.name}: ${c.error || c.expect.rows[0].join(' | ')}`).join('\n'));
