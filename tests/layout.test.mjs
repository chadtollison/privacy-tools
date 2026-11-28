// Image Redactor geometry (image-redact/layout.js): OCR words to text and back to boxes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { layout, spansToBoxes, reorder, wordsFromPdfText } from '../image-redact/layout.js';
import { imagePdf } from '../image-redact/pdf-writer.js';

const W = (text, x0, y0, line, cw = 8, h = 14) => ({ text, x0, y0, x1: x0 + text.length * cw, y1: y0 + h, line });
const span = (text, laid, type = 'NAME') => { const start = laid.text.indexOf(text); return { type, text, start, end: start + text.length, rule: false }; };

test('a sidebar, a message and a details panel read as separate columns', () => {
  // One OCR line runs straight across three columns.
  const words = [W('Inbox', 10, 100, 1), W('Card', 200, 100, 1), W('4111', 240, 100, 1), W('Name:', 600, 100, 1), W('Maria', 650, 100, 1),
    W('1111', 200, 118, 2), W('1111', 240, 118, 2), W('1111', 280, 118, 2), W('Phone:', 600, 118, 2)];
  const { text } = layout(reorder(words));
  assert.match(text, /Card 4111 1111 1111 1111/);
  // Lines of one column flow together; columns never mix.
  assert.deepEqual(text.split('\n'), ['Inbox', 'Card 4111 1111 1111 1111', 'Name: Maria Phone:']);
});

test('a hyphenated word split over two lines rejoins', () => {
  const words = [W('mail', 10, 10, 1), W('lopez@harbor-', 50, 10, 1), W('line.com', 10, 28, 2)];
  assert.match(layout(reorder(words)).text, /lopez@harbor-line\.com/);
});

test('a find over two lines gets one box per line, both padded', () => {
  const laid = layout(reorder([W('Card', 0, 0, 1), W('4111', 40, 0, 1), W('1111', 0, 20, 2), W('1111', 40, 20, 2), W('1111', 80, 20, 2)]));
  const boxes = spansToBoxes([span('4111 1111 1111 1111', laid, 'CARD_NUMBER')], laid.words, { pad: 3 });
  assert.equal(boxes.length, 2);
  assert.deepEqual(boxes.map((b) => [b.x, b.y, b.part, b.parts]), [[37, 0, 1, 2], [0, 17, 2, 2]]);
  assert.equal(boxes[0].w, 32 + 6);
});

test('an email inside brackets trims the word but keeps a safety margin', () => {
  const laid = layout([W('<maria@x.co>', 100, 0, 1)]);
  const [b] = spansToBoxes([span('maria@x.co', laid, 'EMAIL')], laid.words, { pad: 0 });
  assert.equal(b.x, 100); // one stray character outside the find: not trimmed
  const laid2 = layout([W('Email:maria@x.co', 100, 0, 1)]);
  const [b2] = spansToBoxes([span('maria@x.co', laid2, 'EMAIL')], laid2.words, { pad: 0 });
  assert.equal(b2.x, 100 + 8 * 5); // "Email:" is 6 chars; trimmed by 5, one char of margin
  assert.equal(b2.x + b2.w, 100 + 16 * 8);
});

test('a letter that OCR split off a word is still covered', () => {
  const words = [W('Name:', 700, 100, 1), W('aria', 768, 100, 1), W('Lopez', 804, 100, 1), { ...W('M', 757, 99, 2), x1: 767 }];
  const laid = layout(words);
  const [b] = spansToBoxes([span('aria Lopez', laid)], laid.words, { pad: 0 });
  assert.equal(b.x, 757);
});

test('boxes never leave the image', () => {
  const laid = layout([W('Maria', 1, 1, 1)]);
  const [b] = spansToBoxes([span('Maria', laid)], laid.words, { pad: 5, maxW: 40, maxH: 15 });
  assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.w <= 40 && b.y + b.h <= 15);
});

test('PDF text items map into page pixels, top-down', () => {
  // viewport.transform for a 612x792 page at scale 1: flip y.
  const words = wordsFromPdfText([{ str: 'SSN 123-45-6789', transform: [12, 0, 0, 12, 72, 700], width: 90, height: 12, hasEOL: true }], [1, 0, 0, -1, 0, 792]);
  assert.deepEqual(words.map((w) => w.text), ['SSN', '123-45-6789']);
  assert.ok(words[0].y0 < words[0].y1 && Math.abs(words[0].y1 - (792 - 700 + 12 * 0.22)) < 0.01);
  assert.ok(words[1].x0 > words[0].x1);
});

test('the image-only PDF has a valid header, xref and one image per page', () => {
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
  const pdf = imagePdf([{ jpeg, width: 10, height: 20 }, { jpeg, width: 10, height: 20 }], 'a (b)');
  const s = new TextDecoder('latin1').decode(pdf);
  assert.ok(s.startsWith('%PDF-1.4'));
  assert.equal((s.match(/\/Subtype \/Image/g) || []).length, 2);
  assert.ok(!/\/Font|BT /.test(s), 'no text layer');
  const xref = +s.match(/startxref\n(\d+)/)[1];
  assert.equal(s.slice(xref, xref + 4), 'xref');
  for (const [, off, n] of s.matchAll(/(\d{10}) 00000 n /g).map((m, i) => [m, m[1], i + 1])) assert.equal(s.slice(+off, +off + String(n).length + 6), `${n} 0 obj`);
});
