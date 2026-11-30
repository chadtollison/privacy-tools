// Every tool, one detector: the same document (tests/fixtures/all-pii.json, one of
// every type in ENTITY_TYPES) goes through each tool's own code path with the AI
// model off, and no tool may leave any of the values showing. The Python package
// runs the same file in python/tests/test_all_tools.py.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import vm from 'node:vm';
import { detect, detectRules, detectAll, apply, ENTITY_TYPES } from '../engine.js?v=pt4';
import { applyRecipe } from '../recipe.js?v=pt4';
import { profileColumn, classify } from '../data-map/core.js?v=pt4';
import { deidentify } from '../de-identify/core.js?v=d1';
import { findForSend } from '../ai-chat/gate.js?v=pt4';

const root = new URL('../', import.meta.url);
const F = JSON.parse(readFileSync(new URL('tests/fixtures/all-pii.json', root), 'utf8'));
const values = Object.entries(F.values);
const leaks = (out) => values.filter(([, v]) => out.includes(v)).map(([t, v]) => `${t} "${v}"`);
const covers = (spans, text, v) => { const i = text.indexOf(v); return spans.some((s) => s.start <= i && s.end >= i + v.length); };

test('the fixture has one of every type the detector knows', () => {
  assert.deepEqual(Object.keys(F.values).sort(), [...ENTITY_TYPES].sort());
});

test('engine (Prompt Shield, Log Scrubber, Leak Scanner, Image redactor, Fake Data, Redact me): every value, every mode', async () => {
  for (const spans of [await detect(F.text, { fast: true }), detectRules(F.text), await detectAll(F.text, { fast: true })]) {
    for (const [t, v] of values) assert.ok(covers(spans, F.text, v), `missed ${t} "${v}"`);
    for (const how of ['label', 'mask', 'fake', 'token']) assert.deepEqual(leaks(apply(F.text, spans, how).text), [], `left showing with "${how}"`);
  }
});

test('the same type comes back for each value', () => {
  const spans = detectRules(F.text);
  for (const [t, v] of values) assert.equal(spans.find((s) => covers([s], F.text, v))?.type, t, v);
});

test('every way of writing an SSN', () => {
  for (const line of F.more_ssn_forms) assert.ok(detectRules(line).some((s) => s.type === 'SSN'), line);
});

test('Paste Guard (the extension bundle) finds and hides all of it', () => {
  const ctx = {}; ctx.globalThis = ctx; vm.createContext(ctx);
  vm.runInContext(readFileSync(new URL('extension/detector.js', root), 'utf8'), ctx);
  const spans = ctx.PasteGuard.detectRules(F.text);
  for (const [t, v] of values) assert.ok(covers(spans, F.text, v), `missed ${t} "${v}"`);
  assert.deepEqual(leaks(ctx.PasteGuard.apply(F.text, spans, 'label').text), []);
});

test('scrubpii recipes and the Data Map exports scrub every value', async () => {
  const table = { name: 'notes', cols: ['note'], rows: F.lines.map((l) => [l]) };
  const recipe = { scrubpii_recipe: 1, tables: { notes: { columns: { note: { action: 'scrub' } } } } };
  const out = await applyRecipe(recipe, table);
  assert.deepEqual(leaks(out.rows.map((r) => r[0]).join('\n')), []);
});

test('Data Map sees personal data in every line', () => {
  const p = profileColumn('notes', F.lines);
  const c = classify(p);
  assert.equal(c.category, 'text');
  const seen = new Set([...Object.keys(p.contains), ...Object.keys(p.whole)]);
  for (const t of ENTITY_TYPES.filter((x) => x !== 'PRIVATE_KEY')) assert.ok(seen.has(t), `Data Map missed ${t}`);
});

test('De-Identifier replaces every value', async () => {
  const r = await deidentify('note.txt', new TextEncoder().encode(F.text), { detect: async (t) => detectRules(t) });
  assert.deepEqual(leaks(new TextDecoder().decode(r.bytes)), []);
});

test('AI chat masks every value before a message is sent', async () => {
  const r = await findForSend(F.text, { brain: 'local', detectorReady: Promise.resolve(false), detect: (t) => detect(t, { fast: true }) });
  assert.deepEqual(leaks(apply(F.text, r.spans, 'token').text), []);
});

// No tool keeps a detector of its own: each one imports engine.js.
test('every tool page detects with engine.js and nothing else', () => {
  const files = [];
  const walk = (d) => { for (const n of readdirSync(d)) { const p = `${d}/${n}`; if (/node_modules|^\.|models|python|training|benchmarks|tests/.test(n)) continue; if (statSync(p).isDirectory()) walk(p); else if (p.endsWith('.js')) files.push(p); } };
  walk(new URL('.', root).pathname.replace(/\/$/, ''));
  const own = files.filter((f) => !/\/(engine|names)\.js$|extension\/detector\.js$/.test(f) && /function mergeSpans|const SSN_RE|const CARD_RE|function luhn\(/.test(readFileSync(f, 'utf8')));
  assert.deepEqual(own, [], 'these files carry their own PII rules');
  for (const page of ['redact.js', 'prompt-shield/app.js', 'log-scrubber/app.js', 'leak-scanner/app.js', 'fake-data/app.js', 'fake-data/related/app.js',
    'image-redact/app.js', 'ai-chat/app.js', 'data-map/app.js', 'de-identify/app.js']) {
    assert.match(readFileSync(new URL(page, root), 'utf8'), /from '\.{1,2}\/(?:\.\.\/)?engine\.js/, `${page} doesn't use engine.js`);
  }
});
