// Writes tests/fixtures/deid/from-js.*: a file de-identified by the web page's code and
// its key, which python/tests/test_deid.py opens with scrubpii. (scripts/make_deid_fixtures.py
// writes from-python.* the other way round.)   node scripts/make_deid_fixtures.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { detectRules } from '../engine.js?v=pt4';
import { deidentify, lockKey } from '../de-identify/core.js';

const dir = new URL('../tests/fixtures/deid/', import.meta.url);
const original = readFileSync(new URL('original.txt', dir));
const detect = async (t) => detectRules(t).map((s) => ({ start: s.start, end: s.end, text: s.text, type: s.type }));
const r = await deidentify('from-js.txt', original, { detect });
writeFileSync(new URL('from-js.deidentified.txt', dir), r.bytes);
writeFileSync(new URL('from-js.key.json', dir), await lockKey(r.payload, 'fixture passphrase'));
console.log(`from-js: ${r.entries.length} values`);
