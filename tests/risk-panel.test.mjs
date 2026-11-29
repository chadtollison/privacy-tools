// risk-panel.js: which columns the re-identification check uses in the test-data tools.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findRisk } from '../risk-panel.js?v=pt4';

const rows = Array.from({ length: 40 }, (_, i) => [`Person ${i}`, String(60600 + (i % 7)), String(20 + i), i % 2 ? 'F' : 'M', ['Asthma', 'Migraine'][i % 2]]);
const table = { cols: ['name', 'zip', 'age', 'gender', 'diagnosis'], rows };

test('kept quasi-identifiers are checked, with the sensitive column', () => {
  const r = findRisk(table);
  assert.deepEqual(r.qi, ['zip', 'age', 'gender']);
  assert.equal(r.sensitive, 'diagnosis');
  assert.ok(r.assessment.atRisk > 0);
  assert.equal(r.suggestion.reached, true);
});
test('columns swapped for fakes are left out', () => {
  const r = findRisk(table, { kept: (c) => c !== 'age' });
  assert.deepEqual(r.qi, ['zip', 'gender']);
});
test('no quasi-identifiers, no check', () => {
  const r = findRisk({ cols: ['name', 'email'], rows: [['a', 'b'], ['c', 'd']] });
  assert.equal(r.assessment, null);
});
