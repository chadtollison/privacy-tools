// Leak Scanner file readers: zips and Office documents, read with Node's own
// Blob and DecompressionStream (the same APIs the browser uses).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { readZip } from '../leak-scanner/zip.js';
import { docText, DOC_RE } from '../leak-scanner/office.js';

// A minimal zip writer for test files: [name, text, deflate?]
function zip(files) {
  const enc = new TextEncoder(), locals = [], central = [];
  let off = 0;
  const crc = () => 0;   // readZip doesn't check CRCs
  for (const [name, text, deflate] of files) {
    const raw = enc.encode(text), data = deflate ? deflateRawSync(raw) : raw, n = enc.encode(name);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(deflate ? 8 : 0, 8);
    h.writeUInt32LE(crc(), 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(deflate ? 8 : 0, 10);
    c.writeUInt32LE(data.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(off, 42);
    locals.push(h, n, data); central.push(c, n); off += 30 + n.length + data.length;
  }
  const cd = Buffer.concat(central), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  return new Uint8Array(Buffer.concat([...locals, cd, e]));
}

test('zip: stored and deflated entries', async () => {
  const entries = await readZip(new Blob([zip([['a.txt', 'hello', false], ['dir/b.log', 'mail jo@acme.io '.repeat(50), true]])]));
  assert.deepEqual(entries.map((e) => e.name), ['a.txt', 'dir/b.log']);
  assert.equal(new TextDecoder().decode(await entries[1].bytes()).slice(0, 15), 'mail jo@acme.io');
});

test('Word and Excel files give up their words, one line per paragraph or row', async () => {
  assert.ok(DOC_RE.test('x.docx') && DOC_RE.test('x.XLSX') && DOC_RE.test('x.pdf') && !DOC_RE.test('x.zip'));
  const docx = zip([['word/document.xml', '<w:document><w:body><w:p><w:r><w:t>Maria &amp; Lopez</w:t></w:r></w:p><w:p><w:r><w:t>SSN 123-45-6789</w:t></w:r></w:p></w:body></w:document>', true]]);
  assert.equal((await docText('hr.docx', docx)).trim(), 'Maria & Lopez\nSSN 123-45-6789');
  const xlsx = zip([['xl/sharedStrings.xml', '<sst><si><t>Tom Baker</t></si></sst>', true],
    ['xl/worksheets/sheet1.xml', '<worksheet><sheetData><row><c t="s"><v>0</v></c><c><v>3125550147</v></c></row></sheetData></worksheet>', true]]);
  const t = await docText('c.xlsx', xlsx);
  assert.match(t, /Tom Baker/); assert.match(t, /3125550147/); assert.doesNotMatch(t, /\b0\b/);
  await assert.rejects(docText('locked.docx', new Uint8Array(600)), /not a zip/);
});
