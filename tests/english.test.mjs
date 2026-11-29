// Plain-English rules (english-rules.js) against the fixtures the Python reader also runs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseRule, ruleSpans } from '../english-rules.js';

const { cases, errors } = JSON.parse(readFileSync(new URL('fixtures/english.json', import.meta.url), 'utf8'));

for (const c of cases) {
  test(`english rule: ${c.rule}`, () => {
    const r = parseRule(c.rule);
    if (c.regex) assert.equal(r.source, c.regex);
    assert.deepEqual(ruleSpans(c.text, [r]).map((s) => c.text.slice(s.start, s.end)), c.matches);
    for (const ex of r.examples) assert.ok(ruleSpans(ex, [r]).length, `example "${ex}" should match its own rule`);
  });
}

for (const e of errors) test(`english rule error: ${e}`, () => assert.throws(() => parseRule(e)));

test('explanations say what was read', () => {
  const r = parseRule('PO then 3 to 9 numbers');
  assert.match(r.explain, /"PO", then 3 to 9 digits/);
  assert.deepEqual(r.examples, ['PO123']);
  assert.deepEqual(parseRule('TIG, optional dash, then 2 digits').examples, ['TIG12', 'TIG-12']);
});
