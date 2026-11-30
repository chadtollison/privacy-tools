// Writes tests/fixtures/deid/from-js.*: a file de-identified by the web page's code and
// its key, which python/tests/test_deid.py opens with scrubpii. (scripts/make_deid_fixtures.py
// writes from-python.* the other way round.)   node scripts/make_deid_fixtures.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { detectRules } from '../engine.js?v=pt4';
import { mkdirSync } from 'node:fs';
import { deidentify, deidentifyBatch, reidentify, lockKey } from '../de-identify/core.js';

const dir = new URL('../tests/fixtures/deid/', import.meta.url);
const original = readFileSync(new URL('original.txt', dir));
const detect = async (t) => detectRules(t).map((s) => ({ start: s.start, end: s.end, text: s.text, type: s.type }));
const r = await deidentify('from-js.txt', original, { detect });
writeFileSync(new URL('from-js.deidentified.txt', dir), r.bytes);
writeFileSync(new URL('from-js.key.json', dir), await lockKey(r.payload, 'fixture passphrase'));
console.log(`from-js: ${r.entries.length} values`);

// A batch in health mode (dates shifted per person, ZIPs and ages cut): from-js-batch/.
// expected.* is what re-identifying gives back (the one-way cuts stay). Names are fixed for the test.
const NAMES = ['Maria Lopez', 'Tom Baker'];
const detect2 = async (t) => {
  const s = await detect(t);
  for (const n of NAMES) for (const m of t.matchAll(new RegExp(n, 'g'))) s.push({ start: m.index, end: m.index + n.length, text: n, type: 'PERSON' });
  return s;
};
const files = ['health.csv', 'letter.txt'].map((name) => ({ name, bytes: readFileSync(new URL(name, dir)) }));
const b = await deidentifyBatch(files, { detect: detect2, health: { dates: 'shift' }, now: 2026 });
const bdir = new URL('from-js-batch/', dir);
mkdirSync(bdir, { recursive: true });
for (const r of b.results) {
  writeFileSync(new URL(r.outName, bdir), r.bytes);
  writeFileSync(new URL(r.name.replace(/^/, 'expected.'), dir), (await reidentify(r.outName, r.bytes, b.payload)).bytes);
}
writeFileSync(new URL('from-js-batch.key.json', dir), await lockKey(b.payload, 'fixture passphrase'));
console.log(`from-js-batch: ${b.results.length} files, ${b.entries.length} values`);
