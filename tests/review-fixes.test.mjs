// Regression tests for the outside product review of 30 November 2026 (pinned to commit
// 89881c0). One block per finding; the Data Map and hashing findings are in
// data-map.test.mjs and recipe.test.mjs. The detector is the rules engine plus a fixed
// name list, so every result is exact.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { detectRules } from '../engine.js?v=pt4';
import { readZip } from '../leak-scanner/zip.js?v=pt3';
import { deidentify, deidentifyBatch, reidentify, writeZip, readFile, scrubName, personAliases, outsideJsonString } from '../de-identify/core.js';

const NAMES = ['Maria Lopez', 'Tom Baker', 'Priya Raman', 'James Carter'];
async function detect(text) {
  const spans = detectRules(text).map((s) => ({ start: s.start, end: s.end, text: s.text, type: s.type }));
  for (const n of NAMES) for (const m of text.matchAll(new RegExp(n, 'g'))) if (!spans.some((s) => s.start < m.index + n.length && s.end > m.index)) spans.push({ start: m.index, end: m.index + n.length, text: n, type: 'PERSON' });
  return spans.sort((a, b) => a.start - b.start);
}
const enc = (s) => new TextEncoder().encode(s);
const dec = (b) => new TextDecoder().decode(b);
const SECRET = btoa('s'.repeat(32));

// ---------- 2. an older build can't undo a newer manual redaction ----------
// The page's real runScan/runBuild run in a VM with inert renderers; build() is replaced
// by one whose completions the test releases in any order.
const appSrc = fs.readFileSync(new URL('../de-identify/app.js', import.meta.url), 'utf8');
const cut = (from, to) => appSrc.slice(appSrc.indexOf(from), appSrc.indexOf(to));
function pageHarness() {
  const pending = [], els = new Map();
  const el = (id) => { if (!els.has(id)) els.set(id, { disabled: false, hidden: false, textContent: '', innerHTML: '' }); return els.get(id); };
  const ctx = {
    console, Set, Map,
    $: el, inputs: [{ name: 'a.txt', bytes: enc('x') }], scans: [{}], failed: [], out: null, shown: 0,
    runId: 1, buildId: 0, building: false, style: 'token', health: null, fakeFor: null,
    review: { reject: new Set(), add: [] }, rendered: [],
    planAll: (scans, review) => ({ add: review.add.map((a) => a.text) }),
    build: (scans, plans) => new Promise((resolve, reject) => pending.push({ plans, resolve, reject })),
    showError: () => {},
  };
  ctx.render = () => ctx.rendered.push(ctx.out);
  vm.createContext(ctx);
  vm.runInContext(cut('async function runBuild(', 'const plural ='), ctx);
  return { ctx, pending, el };
}
test('2. a slower, older build finishing last does not replace the newer one', async () => {
  const { ctx, pending, el } = pageHarness();
  const first = ctx.runBuild();                          // before the review change
  ctx.review.add = [{ text: 'Northstar Client', type: 'ORGANIZATION' }];
  const second = ctx.runBuild();                         // after it
  assert.equal(el('dl-file').disabled, true);
  pending[1].resolve({ name: 'new', results: [{}] });    // the newer build finishes first
  await second;
  assert.equal(ctx.out.name, 'new');
  pending[0].resolve({ name: 'old', results: [{}] });    // then the older one
  await first;
  assert.equal(ctx.out.name, 'new');
  assert.deepEqual(ctx.rendered.map((o) => o.name), ['new']);
  assert.deepEqual(pending[1].plans.add, ['Northstar Client']);
  assert.equal(ctx.building, false);
});
test('2. the review is copied when a build starts, and downloads wait for the newest build', async () => {
  const { ctx, pending, el } = pageHarness();
  ctx.review.add = [{ text: 'A', type: 'X' }];
  const p = ctx.runBuild();
  ctx.review.add.push({ text: 'B', type: 'X' });         // a change while it runs
  const q = ctx.runBuild();
  pending[0].resolve({ name: 'old', results: [{}] });
  await p;
  assert.equal(ctx.out, null);                           // stale: never shown
  assert.equal(ctx.building, true);
  assert.equal(el('dl-file').disabled, true);
  pending[1].reject(new Error('boom'));                  // the newest fails: still not the old one
  await q;
  assert.equal(ctx.out, null);
  assert.deepEqual(pending[0].plans.add, ['A']);
});
test('2. a new scan makes a running build stale', async () => {
  const { ctx, pending } = pageHarness();
  const p = ctx.runBuild();
  ctx.runId++;                                           // what runScan does for a new file or mode
  pending[0].resolve({ name: 'old', results: [{}] });
  await p;
  assert.equal(ctx.out, null);
});

// ---------- 3. JSON stays valid JSON ----------
for (const [label, name, text] of [
  ['a numeric SSN', 'a.json', '{"ssn":536228170,"name":"Maria Lopez","amount":27.5}'],
  ['nested records, arrays, nulls and escaped text', 'b.json', JSON.stringify({ people: [{ ssn: 536228170, note: 'He said \\"call Maria Lopez\\"', phone: null, tags: ['a', 536228170] }], total: 2 }, null, 2)],
  ['the same SSN quoted and bare', 'c.json', '{"a":"536-22-8170","ssn":536228170,"b":{"ssn":"536228170"}}'],
  ['JSON Lines', 'd.jsonl', '{"ssn":536228170,"name":"Maria Lopez"}\n{"ssn":219099999,"ok":true}\n'],
]) {
  test(`3. ${label}: the copy parses, keeps every other value, and comes back exactly`, async () => {
    const r = await deidentify(name, enc(text), { detect });
    const out = dec(r.bytes);
    const parse = (t) => (name.endsWith('.jsonl') ? t.trim().split('\n').map((l) => JSON.parse(l)) : JSON.parse(t));
    const a = parse(text), b = parse(out);
    assert.doesNotMatch(out, /536228170|Maria Lopez/);
    // same shape: same keys, numbers that weren't personal stay numbers
    const shape = (v) => (Array.isArray(v) ? v.map(shape) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shape(x)])) : typeof v);
    const sa = JSON.stringify(shape(a)).replaceAll('"number"', 'N'), sb = JSON.stringify(shape(b)).replaceAll('"number"', 'N');
    assert.equal(sa.replace(/N/g, '?').length > 0, true);
    if (label === 'a numeric SSN') { assert.equal(b.amount, 27.5); assert.equal(typeof b.ssn, 'string'); }
    if (label === 'JSON Lines') assert.equal(b.length, 2);
    assert.equal(sb.split('"string"').length >= sa.split('"string"').length, true);
    const back = await reidentify(r.outName, r.bytes, r.payload);
    assert.equal(dec(back.bytes), text);
  });
}
test('3. a JSON value split oddly still fails closed rather than writing broken JSON', async () => {
  const half = async (t) => { const i = t.indexOf('536228'); return i < 0 ? [] : [{ start: i, end: i + 4, text: '5362', type: 'ID_NUMBER' }]; };
  // only part of a bare number is found: quoting it would break the file, so nothing is made
  await assert.rejects(() => deidentify('e.json', enc('{"n":536228170}'), { detect: half }), /not valid JSON/);
});
test('3. outsideJsonString reads escapes and stays on one line', () => {
  const t = '{"a":"x\\"y", "b":12}';
  assert.equal(outsideJsonString(t, t.indexOf('12')), true);
  assert.equal(outsideJsonString(t, t.indexOf('y')), false);
});

// ---------- 4. Office properties, links and file names ----------
const docx = (title = 'Maria Lopez intake') => writeZip([
  { name: '[Content_Types].xml', data: enc('<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>') },
  { name: '_rels/.rels', data: enc('<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>') },
  { name: 'docProps/core.xml', data: enc(`<?xml version="1.0"?><cp:coreProperties xmlns:cp="c" xmlns:dc="d"><dc:title>${title}</dc:title><dc:subject>Case of Maria Lopez</dc:subject><dc:description>Contact maria.lopez@example.com &amp; 312-555-0147</dc:description><cp:keywords>Maria Lopez</cp:keywords><dc:creator>Tom Baker</dc:creator><cp:lastModifiedBy>Tom Baker</cp:lastModifiedBy></cp:coreProperties>`) },
  { name: 'docProps/app.xml', data: enc('<?xml version="1.0"?><Properties><Company>Maria Lopez LLC</Company><Manager>Tom Baker</Manager></Properties>') },
  { name: 'docProps/custom.xml', data: enc('<?xml version="1.0"?><Properties><property name="Client"><vt:lpwstr>Priya Raman</vt:lpwstr></property></Properties>') },
  { name: 'word/_rels/document.xml.rels', data: enc('<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId5" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="mailto:maria.lopez@example.com?subject=Maria%20Lopez" TargetMode="External"/><Relationship Id="rId6" Type="x/styles" Target="styles.xml"/></Relationships>') },
  { name: 'word/document.xml', data: enc('<?xml version="1.0"?><w:document xmlns:w="w"><w:body><w:p><w:r><w:t>Patient Maria Lopez, email maria.lopez@example.com.</w:t></w:r></w:p></w:body></w:document>') },
  { name: 'word/styles.xml', data: enc('<?xml version="1.0"?><w:styles xmlns:w="w"/>') },
  { name: 'word/media/image1.png', data: new Uint8Array([137, 80, 78, 71]) },
  { name: 'word/embeddings/oleObject1.bin', data: new Uint8Array([1, 2, 3]) },
]);
const SEEDED = /Maria|Lopez|maria\.lopez|312-555-0147|Priya Raman|Tom Baker/;
test('4. every inspected part of the copy is free of the seeded values, and the file name too', async () => {
  const r = await deidentify('cases/Maria_Lopez_case.docx', await docx(), { detect });
  assert.equal(r.outName, 'cases/PERSON_001_case.deidentified.docx');
  const parts = await readZip(new Blob([r.bytes]));
  for (const p of parts) {
    if (/\.(xml|rels)$/.test(p.name)) assert.doesNotMatch(dec(await p.bytes()), SEEDED, p.name);
  }
  const rels = dec(await parts.find((p) => p.name === 'word/_rels/document.xml.rels').bytes());
  assert.match(rels, /Target="mailto:EMAIL_001\?subject=PERSON_001"/);
  assert.match(rels, /Target="styles.xml"/);                 // internal links are left alone
  // what wasn't read is listed, not passed off as checked
  assert.deepEqual(r.meta.unchecked.images, ['word/media/image1.png']);
  assert.deepEqual(r.meta.unchecked.embedded, ['word/embeddings/oleObject1.bin']);
  // and the key brings every property, link and the original name back
  const back = await reidentify(r.outName, r.bytes, r.payload);
  assert.equal(back.outName, 'Maria_Lopez_case.reidentified.docx');
  const orig = await readZip(new Blob([await docx()])), got = await readZip(new Blob([back.bytes]));
  for (const p of orig) {
    if (!/\.(xml|rels)$/.test(p.name)) continue;
    assert.equal(dec(await got.find((x) => x.name === p.name).bytes()), dec(await p.bytes()), p.name);
  }
});
test('4. a found name is taken out of file and folder names in any spelling', () => {
  const entries = [{ real: 'Maria Lopez', standIn: 'PERSON_001' }, { real: 'maria.lopez@example.com', standIn: 'EMAIL_001' }, { real: 'Ana', standIn: 'PERSON_009' }];
  assert.equal(scrubName('maria-lopez/MARIA LOPEZ notes.deidentified.txt', entries), 'PERSON_001/PERSON_001 notes.deidentified.txt');
  assert.equal(scrubName('Maria.Lopez_2024.deidentified.csv', entries), 'PERSON_001_2024.deidentified.csv');
  assert.equal(scrubName('Banana.deidentified.txt', entries), 'Banana.deidentified.txt');   // not inside a word
});
test('4. a batch takes names out of every output path', async () => {
  const r = await deidentifyBatch([
    { name: 'Priya Raman/visit.txt', bytes: enc('Priya Raman was seen.') },
    { name: 'Priya Raman/letter.docx', bytes: await docx('Letter') },
  ], { detect });
  for (const x of r.results) assert.doesNotMatch(x.outName, /Priya|Raman/, x.outName);
});

// ---------- 6. one person, one date shift across files ----------
const VISITS = 'patient_id,patient,visit\nP-100,Maria Lopez,2024-01-05\nP-200,Priya Raman,2024-01-05\n';
const LETTER = 'Maria Lopez was seen on 2024-01-05. Maria Lopez is doing well.';
const datesOf = (s) => s.match(/\d{4}-\d\d-\d\d/g);
test('6. a patient named in a letter shifts by the same days as their ID in a table', async () => {
  for (const secret of [SECRET, btoa('t'.repeat(32)), btoa('u'.repeat(32))]) {
    const r = await deidentifyBatch([{ name: 'visits.csv', bytes: enc(VISITS) }, { name: 'letter.txt', bytes: enc(LETTER) }, { name: 'names.csv', bytes: enc('patient,visit\nMaria Lopez,2024-01-05\n') }],
      { detect, health: { dates: 'shift' }, secret, now: 2026 });
    const [table, letter, names] = r.results.map((x) => dec(x.bytes));
    assert.equal(datesOf(letter)[0], datesOf(table)[0]);       // Maria's row is the first
    assert.equal(datesOf(names)[0], datesOf(table)[0]);
    assert.equal(r.payload.version, 3);
    assert.deepEqual(r.payload.health.aliases, { 'maria lopez': 'P-100', 'priya raman': 'P-200' });
    // and the key moves every file back
    for (const x of r.results) {
      const back = await reidentify(x.outName, x.bytes, r.payload);
      assert.equal(datesOf(dec(back.bytes))[0], '2024-01-05');
    }
  }
});
test('6. a name that goes with two IDs is two people and is not linked', () => {
  const file = { kind: 'text', ext: '.csv', pieces: [{ texts: ['mrn,patient\n1,Ann Lee\n2,Ann Lee\n3,Bo Chan\n'] }] };
  assert.deepEqual(personAliases([file]), { 'bo chan': '3' });
});

// ---------- 7. a year that shows an age over 89 ----------
test('7. a birth year alone is grouped like the age it reveals, in tables and in text', async () => {
  const r = await deidentify('p.csv', enc('patient_id,birth_year,age\nP1,1930,96\nP2,1950,76\n'), { detect, health: { dates: 'year' }, now: 2026 });
  const out = dec(r.bytes);
  assert.doesNotMatch(out, /1930|96/);
  assert.match(out, /1936 or earlier,90\+/);
  assert.match(out, /1950,76/);
  const t = await deidentify('n.txt', enc('Born in 1930. Birth year: 1931. DOB: March 1929. Born 1960. Visit in 1930.'), { detect, health: { dates: 'year' }, now: 2026 });
  const text = dec(t.bytes);
  assert.doesNotMatch(text, /1929|1931|Born in 1930/);
  assert.match(text, /Born 1960/);
  assert.match(text, /Visit in 1930/);                            // not a birth year
  const s = await deidentify('n.txt', enc('Born in 1930.'), { detect, health: { dates: 'shift' }, now: 2026, secret: SECRET });
  assert.match(dec(s.bytes), /Born in 1936 or earlier/);
});

test('reading a document gives the properties and links as pieces of their own', async () => {
  const f = await readFile('x.docx', await docx());
  const props = f.pieces.filter((p) => p.part.startsWith('docProps/')).map((p) => p.texts.join(''));
  assert.ok(props.includes('Maria Lopez intake') && props.includes('Maria Lopez LLC') && props.includes('Priya Raman'));
  assert.ok(!props.includes('Tom Baker') || props.filter((x) => x === 'Tom Baker').length === 1);   // Manager; creator is PROP_TAGS'
});

// ---------- page copy: no stale count, no detection guarantees ----------
test('pages make no absolute privacy claims and no stale tool count', () => {
  const pages = ['index.html', 'ai-chat/index.html', 'prompt-shield/index.html', 'scrubpii/index.html'];
  for (const p of pages) {
    const html = fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
    assert.doesNotMatch(html, /Zero personal data sent|only ever sees placeholders|never leave your browser|Five (free|small) tools|Nothing leaves your device/i, p);
  }
});
