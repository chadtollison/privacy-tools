// De-Identifier: stand-ins, round trips, Office files and the encrypted key.
// The detector here is the rules engine plus a fixed name list, so results are exact.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { detectRules, fakeFor as engineFake, setFakeSeed } from '../engine.js?v=pt4';
import { readZip } from '../leak-scanner/zip.js?v=pt3';
import {
  deidentify, reidentify, lockKey, unlockKey, readFile, restoreText, rewrite, writeZip, crc32, makePassphrase, outName, restoredName, scrubProps, putProps,
} from '../de-identify/core.js';

const NAMES = ['Maria Lopez', 'Tom Baker', 'Priya Raman'];
async function detect(text) {
  const spans = detectRules(text).map((s) => ({ start: s.start, end: s.end, text: s.text, type: s.type }));
  for (const n of NAMES) for (const m of text.matchAll(new RegExp(n, 'g'))) spans.push({ start: m.index, end: m.index + n.length, text: n, type: 'PERSON' });
  return spans.sort((a, b) => a.start - b.start);
}
const fakeFor = (s, seed) => { setFakeSeed(seed); try { return engineFake(s); } finally { setFakeSeed(''); } };
const enc = (s) => new TextEncoder().encode(s);
const dec = (b) => new TextDecoder().decode(b);

const NOTE = `Patient: Maria Lopez, email maria.lopez@gmail.com, phone 312-555-0147.
Seen by Tom Baker. Maria called back on 312-555-0147.
Follow-up: Lopez prefers email. Maria Lopez SSN 123-45-6789.
Unrelated: PERSON_001 is literal text in the original.`;

test('tokens: the same value gets the same token everywhere, numbered in order', async () => {
  const r = await deidentify('note.txt', enc(NOTE), { detect });
  const out = dec(r.bytes);
  assert.doesNotMatch(out, /Maria Lopez|maria\.lopez@|312-555-0147|123-45-6789|Tom Baker/);
  const maria = r.entries.find((e) => e.real === 'Maria Lopez');
  assert.match(maria.standIn, /^PERSON_\d{3}$/);
  assert.equal(out.split(maria.standIn).length - 1, 2, 'both mentions of Maria Lopez use one token');
  const phone = r.entries.find((e) => e.real === '312-555-0147');
  assert.equal(out.split(phone.standIn).length - 1, 2);
  // "Lopez" on its own is caught too, as its own value (it is not merged with "Maria Lopez").
  assert.ok(r.entries.some((e) => e.real === 'Lopez'));
  // A token already in the text is never handed out, so putting values back can't touch it.
  assert.ok(!r.entries.some((e) => e.standIn === 'PERSON_001'));
  assert.match(out, /PERSON_001 is literal text/);
  assert.equal(new Set(r.entries.map((e) => e.standIn)).size, r.entries.length, 'no two values share a stand-in');
});

test('realistic stand-ins keep the format, differ per file, and never appear in the original', async () => {
  const a = await deidentify('note.txt', enc(NOTE), { detect, style: 'realistic', fakeFor, seed: 'one' });
  const b = await deidentify('note.txt', enc(NOTE), { detect, style: 'realistic', fakeFor, seed: 'two' });
  const pa = a.entries.find((e) => e.real === '312-555-0147').standIn;
  assert.match(pa, /^\d{3}-\d{3}-\d{4}$/);
  assert.notEqual(a.entries.find((e) => e.real === 'Maria Lopez').standIn, b.entries.find((e) => e.real === 'Maria Lopez').standIn, 'a random seed per file');
  for (const e of a.entries) assert.ok(!NOTE.includes(e.standIn), e.standIn);
});

test('round trip: re-identifying gives back the exact original bytes', async () => {
  for (const style of ['token', 'realistic']) {
    const bom = new Uint8Array([0xef, 0xbb, 0xbf, ...enc(NOTE + '\r\n')]);
    const r = await deidentify('note.txt', bom, { detect, style, fakeFor });
    const back = await reidentify(r.outName, r.bytes, r.payload);
    assert.deepEqual([...back.bytes], [...bom], style);
    assert.equal(back.matches, true);
    assert.equal(back.restoredOriginal, true);
    assert.equal(back.missing, 0);
  }
});

test('an edited de-identified file still re-identifies, and says it changed', async () => {
  const r = await deidentify('note.txt', enc(NOTE), { detect });
  const tok = r.entries.find((e) => e.real === 'Tom Baker').standIn;
  const edited = dec(r.bytes) + `\nAnalyst: ${tok} saw 3 patients.\n`;
  const back = await reidentify('note.deidentified.txt', enc(edited), r.payload);
  assert.equal(back.matches, false);
  assert.match(dec(back.bytes), /Analyst: Tom Baker saw 3 patients/);
});

test('putting values back is one pass: a restored value is never rewritten', () => {
  // "Alex" is the stand-in for Sam; the real "Alex Rivera" must not become "Sam Rivera".
  const entries = [{ standIn: 'Jordan Brooks', real: 'Alex Rivera' }, { standIn: 'Alex', real: 'Sam' }];
  assert.equal(restoreText('Jordan Brooks met Alex.', entries), 'Alex Rivera met Sam.');
});

test('rewrite puts a replacement in the node where the item starts', () => {
  assert.deepEqual(rewrite(['Call Sar', 'ah Lee', ' now'], [{ start: 5, end: 14, to: 'PERSON_001' }]), ['Call PERSON_001', '', ' now']);
});

test('zip writer: valid CRCs, readable by the zip reader, deflate where it helps', async () => {
  assert.equal(crc32(enc('hello')), 0x3610a686);
  const z = await writeZip([{ name: '[Content_Types].xml', data: enc('<Types/>') }, { name: 'word/document.xml', data: enc('<w:t>hi</w:t>'.repeat(200)) }]);
  const entries = await readZip(new Blob([z]));
  assert.deepEqual(entries.map((e) => e.name), ['[Content_Types].xml', 'word/document.xml']);
  assert.equal(dec(await entries[1].bytes()), '<w:t>hi</w:t>'.repeat(200));
  assert.ok(z.length < 2600 * 0.5);
});

const DOCX = () => writeZip([
  { name: '[Content_Types].xml', data: enc('<?xml version="1.0"?><Types/>') },
  { name: 'docProps/core.xml', data: enc('<cp:coreProperties><dc:creator>Maria Lopez</dc:creator><cp:lastModifiedBy>Tom Baker</cp:lastModifiedBy></cp:coreProperties>') },
  { name: 'word/document.xml', data: enc('<w:document><w:body><w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Mar</w:t></w:r><w:r><w:t xml:space="preserve">ia Lopez &amp; co</w:t></w:r></w:p>'
    + '<w:p><w:r><w:t>Mail maria.lopez@gmail.com</w:t></w:r></w:p></w:body></w:document>') },
  { name: 'word/footer1.xml', data: enc('<w:ftr><w:p><w:r><w:t>Prepared for Maria Lopez</w:t></w:r></w:p></w:ftr>') },
  { name: 'word/media/image1.png', data: new Uint8Array([137, 80, 78, 71, 1, 2, 3]) },
]);

test('Word: split runs, footers and author names; the layout bytes stay', async () => {
  const src = await DOCX();
  const r = await deidentify('letter.docx', src, { detect });
  assert.equal(r.outName, 'letter.deidentified.docx');
  const files = Object.fromEntries(await Promise.all((await readZip(new Blob([r.bytes]))).map(async (e) => [e.name, await e.bytes()])));
  const doc = dec(files['word/document.xml']);
  const tok = r.entries.find((e) => e.real === 'Maria Lopez').standIn;
  assert.match(doc, new RegExp(`<w:b/></w:rPr><w:t>${tok}</w:t></w:r><w:r><w:t xml:space="preserve"> &amp; co</w:t>`));
  assert.match(dec(files['word/footer1.xml']), new RegExp(`Prepared for ${tok}`));
  assert.doesNotMatch(dec(files['docProps/core.xml']), /Maria|Tom/);
  assert.deepEqual([...files['word/media/image1.png']], [137, 80, 78, 71, 1, 2, 3]);
  const back = await reidentify(r.outName, r.bytes, r.payload);
  const again = Object.fromEntries(await Promise.all((await readZip(new Blob([back.bytes]))).map(async (e) => [e.name, dec(await e.bytes())])));
  assert.match(again['word/document.xml'], /<w:t>Maria Lopez<\/w:t><\/w:r><w:r><w:t xml:space="preserve"> &amp; co/);
  assert.match(again['docProps/core.xml'], /<dc:creator>Maria Lopez<\/dc:creator><cp:lastModifiedBy>Tom Baker</);
  assert.equal(back.restoredName ?? back.outName, 'letter.reidentified.docx');
});

test('Excel shared strings and PowerPoint text are de-identified', async () => {
  const xlsx = await writeZip([{ name: 'xl/sharedStrings.xml', data: enc('<sst><si><t>Priya Raman</t></si><si><t>priya@raman.io</t></si></sst>') },
    { name: 'xl/worksheets/sheet1.xml', data: enc('<worksheet><sheetData><row><c t="s"><v>0</v></c><c><v>42</v></c></row></sheetData></worksheet>') }]);
  const rx = await deidentify('people.xlsx', xlsx, { detect });
  assert.equal(rx.total, 2);
  const pptx = await writeZip([{ name: 'ppt/slides/slide1.xml', data: enc('<p:sld><a:p><a:r><a:t>Owner: Tom Baker</a:t></a:r></a:p></p:sld>') },
    { name: 'ppt/notesSlides/notesSlide1.xml', data: enc('<p:notes><a:p><a:r><a:t>Ask Tom Baker</a:t></a:r></a:p></p:notes>') }]);
  const rp = await deidentify('deck.pptx', pptx, { detect });
  assert.equal(rp.entries.length, 1);
  assert.equal(rp.total, 2);
});

test('PDF text comes back as a de-identified .txt', async () => {
  const r = await deidentify('scan.pdf', new Uint8Array([37, 80, 68, 70]), { detect, pdfText: async () => ['Page one: Maria Lopez', 'Page two: 312-555-0147'] });
  assert.equal(r.outName, 'scan.deidentified.txt');
  assert.doesNotMatch(dec(r.bytes), /Maria|312-555/);
  await assert.rejects(deidentify('blank.pdf', new Uint8Array(4), { detect, pdfText: async () => ['', ' '] }), /no text layer/);
});

test('the key: encrypted, opens with the passphrase only, and holds no values in the clear', async () => {
  const r = await deidentify('note.txt', enc(NOTE), { detect });
  const locked = await lockKey(r.payload, 'correct horse battery', { iterations: 1000 });
  assert.doesNotMatch(locked, /Maria|312-555|PERSON_0/);
  const k = JSON.parse(locked);
  assert.equal(k.format, 'scrubpii-key'); assert.equal(k.kdf.name, 'PBKDF2-HMAC-SHA256'); assert.equal(k.cipher.name, 'AES-256-GCM');
  assert.deepEqual((await unlockKey(locked, 'correct horse battery')).entries, r.payload.entries);
  await assert.rejects(unlockKey(locked, 'wrong horse battery'), /wrong passphrase/);
  const tampered = JSON.stringify({ ...k, data: k.data.slice(0, -6) + 'AAAAA=' });
  await assert.rejects(unlockKey(tampered, 'correct horse battery'), /wrong passphrase|changed/);
  await assert.rejects(lockKey(r.payload, 'short'), /at least 8/);
  await assert.rejects(unlockKey('{"a":1}', 'x'), /isn't a De-Identifier key/);
});

test('a key made by `scrubpii deidentify` opens here and re-identifies its file', async () => {
  const dir = new URL('./fixtures/deid/', import.meta.url);
  const payload = await unlockKey(readFileSync(new URL('from-python.key.json', dir), 'utf8'), 'fixture passphrase');
  const back = await reidentify('from-python.deidentified.txt', readFileSync(new URL('from-python.deidentified.txt', dir)), payload);
  assert.equal(back.matches, true);
  assert.equal(dec(back.bytes), readFileSync(new URL('original.txt', dir), 'utf8'));
});

test('names, passphrases and the props helpers', () => {
  assert.equal(outName('a.b.csv', 'text'), 'a.b.deidentified.csv');
  assert.equal(outName('scan.pdf', 'pdf'), 'scan.deidentified.txt');
  assert.equal(restoredName('a.deidentified.csv'), 'a.reidentified.csv');
  assert.equal(restoredName('renamed.csv'), 'renamed.reidentified.csv');
  assert.match(makePassphrase(), /^([a-z2-9]{4}-){5}[a-z2-9]{4}$/);
  const { xml, removed } = scrubProps('<x><dc:creator>A B</dc:creator><cp:lastModifiedBy></cp:lastModifiedBy></x>');
  assert.equal(xml, '<x><dc:creator></dc:creator><cp:lastModifiedBy></cp:lastModifiedBy></x>');
  assert.equal(putProps(xml, removed), '<x><dc:creator>A B</dc:creator><cp:lastModifiedBy></cp:lastModifiedBy></x>');
});

test('files that can\'t be read say why', async () => {
  await assert.rejects(readFile('x.docx', new Uint8Array(100)), /password-protected or damaged/);
  await assert.rejects(readFile('x.txt', new Uint8Array([0xff, 0xfe, 0x00])), /not a UTF-8/);
});

test('CSV: a column of names is hidden whole, from its header or from most of its cells', async () => {
  const csv = 'id,patient,doctor,notes,amount\n1,Maria Lopez,"Dr. Ann Lee",Maria Lopez says hi,10\n2,Tom Baker,Dr. Ann Lee,"note, with comma",20\n3,"Priya Raman",Dr. Bo Wu,,30\n';
  // A weak detector: only first names.
  const weak = async (t) => [...t.matchAll(/\b(Maria|Tom|Priya)\b/g)].map((m) => ({ start: m.index, end: m.index + m[0].length, text: m[0], type: 'PERSON' }));
  const r = await deidentify('v.csv', enc(csv), { detect: weak });
  const out = dec(r.bytes);
  assert.doesNotMatch(out, /Lopez|Baker|Raman|Ann Lee|Bo Wu/);
  assert.match(out, /^id,patient,doctor,notes,amount\n1,PERSON_\d{3},"PERSON_\d{3}",PERSON_\d{3} says hi,10\n/);
  assert.match(out, /"note, with comma",20/);
  const back = await reidentify(r.outName, r.bytes, r.payload);
  assert.equal(dec(back.bytes), csv);
});

test('Excel numbers: phones, SSNs, IDs and birth dates stored as numbers, the same cells as scrubpii', async () => {
  const { numberCells } = await import('../de-identify/xlsx-numbers.js?v=d3');
  const bytes = readFileSync(new URL('./fixtures/deid/numbers.xlsx', import.meta.url));
  const parts = new Map();
  for (const e of await readZip(new Blob([bytes]))) if (/\.xml$/.test(e.name)) parts.set(e.name, dec(await e.bytes()));
  const want = JSON.parse(readFileSync(new URL('./fixtures/deid/numbers.expected.json', import.meta.url), 'utf8'));
  const got = numberCells(parts, detectRules).map((c) => ({ part: c.part, display: c.display, type: c.type }));
  assert.deepEqual(got, want, 'the browser and scrubpii agree cell for cell');

  const r = await deidentify('numbers.xlsx', bytes, { detect });
  const sheet = dec(await (await readZip(new Blob([r.bytes]))).find((e) => e.name === 'xl/worksheets/sheet1.xml').bytes());
  assert.doesNotMatch(sheet, /3125550147|78051120|219099999|12345678|>31120</);
  assert.match(sheet, /<v>2024010112<\/v>/, 'an order number is not a phone number');
  assert.match(sheet, /<f>E2\*2<\/f>/, 'formulas are left alone');
  assert.ok(r.entries.some((e) => e.real === '078-05-1120' && e.type === 'SSN'));
  assert.ok(r.entries.some((e) => e.real === '219099999' && e.type === 'SSN'), 'a bare 9-digit SSN under an SSN header');
  const back = await reidentify('numbers.deidentified.xlsx', r.bytes, r.payload);
  const sheet2 = dec(await (await readZip(new Blob([back.bytes]))).find((e) => e.name === 'xl/worksheets/sheet1.xml').bytes());
  assert.match(sheet2, />078-05-1120</);
  assert.match(sheet2, />\(212\) 555-0199</);
});
