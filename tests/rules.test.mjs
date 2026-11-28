// Browser engine tests: node --test tests/*.test.mjs
// Runs the rules-only engine exactly as the Paste Guard extension ships it
// (extension/detector.js, built from engine.js by extension/build.py) against the
// fixtures the Python package also runs (tests/fixtures/rules.json).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../', import.meta.url);
const ctx = {}; ctx.globalThis = ctx; vm.createContext(ctx);
vm.runInContext(readFileSync(new URL('extension/detector.js', root), 'utf8'), ctx);
const PG = ctx.PasteGuard;
const { cases } = JSON.parse(readFileSync(new URL('tests/fixtures/rules.json', root), 'utf8'));

for (const c of cases) {
  test(`rules: ${c.text.slice(0, 50)}`, () => {
    // JSON round trip so the values compare across the vm boundary.
    const got = JSON.parse(JSON.stringify(PG.detectRules(c.text).map((s) => [s.type, s.text])));
    assert.deepEqual(got, c.expect);
  });
}

test('apply: labels, masks and reversible tokens', () => {
  const t = 'Mail jo@acme.io and jo@acme.io again';
  const spans = PG.detectRules(t);
  assert.equal(PG.apply(t, spans, 'label').text, 'Mail [EMAIL] and [EMAIL] again');
  assert.equal(PG.apply(t, spans, 'mask').text, `Mail ${'█'.repeat(10)} and ${'█'.repeat(10)} again`);
  const { text, key } = PG.apply(t, spans, 'token');
  assert.equal(text, 'Mail <EMAIL_1> and <EMAIL_1> again');
  assert.equal(key.get('<EMAIL_1>'), 'jo@acme.io');
});

test('the extension bundle is built from the current engine', () => {
  const engine = readFileSync(new URL('engine.js', root), 'utf8');
  const bundle = readFileSync(new URL('extension/detector.js', root), 'utf8');
  // Every rule regex in the engine must be in the bundle (run python extension/build.py after editing engine.js).
  for (const m of engine.matchAll(/^const ([A-Z0-9_]+_RE) = (.+);$/gm)) assert.ok(bundle.includes(m[2]), `${m[1]} is stale in detector.js`);
});

test('Paste Guard: a paste it cannot check is never treated as clean', () => {
  const c = { PASTE_GUARD_DEMO: true, addEventListener() {}, location: { hostname: 'example.com' } };
  c.window = c; c.globalThis = c; c.document = { addEventListener() {} };
  vm.createContext(c);
  vm.runInContext(readFileSync(new URL('extension/detector.js', root), 'utf8'), c);
  vm.runInContext(readFileSync(new URL('extension/content.js', root), 'utf8'), c);
  const check = c.__pasteGuardCheck;
  assert.equal(check('hello world').clean, true);
  assert.equal(check('mail jo@acme.io').spans.length, 1);
  const huge = check('a'.repeat(2_000_001));
  assert.equal(huge.clean, undefined);
  assert.equal(huge.spans, null);
  assert.match(huge.why, /2,000,001 characters/);
  // Big but checkable pastes are still checked, and the last line still counts.
  assert.equal(check('x '.repeat(500_000) + 'jo@acme.io').spans.length, 1);
  // If the detector throws, the paste is reported as unchecked, not clean.
  const real = c.PasteGuard.detectRules;
  c.PasteGuard.detectRules = () => { throw new Error('boom'); };
  assert.equal(check('anything').spans, null);
  c.PasteGuard.detectRules = real;
});

test('long inputs stay fast (no regex backtracking blow-ups)', () => {
  const D = ctx.PasteGuard;
  const time = (t) => { const t0 = performance.now(); const r = D.detectRules(t); return [performance.now() - t0, r]; };
  for (const fill of ['x', '1', 'a=', 'a:', 'A-1', '"']) {
    const [ms, r] = time(fill.repeat(200_000 / fill.length) + ' jo@acme.io');
    assert.ok(ms < 3000, `${JSON.stringify(fill)} x200k took ${Math.round(ms)} ms`);
    assert.equal(r.filter((s) => s.type === 'EMAIL').length, 1);
  }
  const rows = Array.from({ length: 10_000 }, (_, i) => `${i},Ann Lee${i},ann.lee${i}@mail.com,312-555-${String(i % 10000).padStart(4, '0')}`).join('\n');
  const [ms, r] = time(rows);
  assert.ok(ms < 3000, `10,000-row CSV took ${Math.round(ms)} ms`);
  assert.ok(r.length >= 20_000);
});
