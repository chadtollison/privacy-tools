// De-Identifier core: no DOM, so the same code runs in the page and in Node tests.
//
//   pieces  = await readFile(name, bytes)          the words of a file, piece by piece
//   plan    = await findAll(pieces, detect)         what to hide (detector + every repeat of it)
//   result  = assign(pieces, plan, { style })       stand-ins, the new file's pieces and the key entries
//   bytes   = await writeFile(pieces, result.texts) the de-identified file
//   locked  = await lockKey(payload, passphrase)    the key, encrypted (PBKDF2 + AES-256-GCM)
//   payload = await unlockKey(locked, passphrase)
//   back    = restorePieces(pieces, entries)         stand-ins back to real values
//
// The key file format is shared with `scrubpii deidentify` / `scrubpii reidentify`,
// so a key made here opens on the command line and the other way round.
import { readZip } from '../leak-scanner/zip.js?v=pt3';

export const TEXT_RE = /\.(txt|md|log|text|csv|tsv|json|jsonl|xml|html?|ya?ml|ini|cfg|conf|env|out|err)$/i;
export const OFFICE_RE = /\.(docx|docm|xlsx|xlsm|pptx|pptm)$/i;
export const PDF_RE = /\.pdf$/i;
export const KEY_FORMAT = 'scrubpii-key';
export const PAYLOAD_FORMAT = 'scrubpii-deidentify';
export const ITERATIONS = 600000;    // OWASP's 2023 figure for PBKDF2-HMAC-SHA256

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
export const unxml = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e] ?? m));
export const toxml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// ---------------------------------------------------------------- reading files
// Word, Excel and PowerPoint: the same parts and the same per-paragraph joining as
// scrubpii.files, so a name split over two runs ("Sar" in bold, "ah" not) is still found.
const NODE = {
  w: /(<w:(?:t|delText|instrText)\b[^>]*(?<!\/)>)([\s\S]*?)(<\/w:(?:t|delText|instrText)>)|(<\/w:p>)/g,
  a: /(<a:t\b[^>]*(?<!\/)>)([\s\S]*?)(<\/a:t>)|(<\/a:p>)/g,
  x: /(<t\b[^>]*(?<!\/)>)([\s\S]*?)(<\/t>)|(<\/si>|<\/is>)/g,
};
export function partKind(name, xml = '') {
  if (/^word\/(document|header\d*|footer\d*|footnotes|endnotes|comments\w*)\.xml$/.test(name)) return 'w';
  if (/^ppt\/(slides\/slide|notesSlides\/notesSlide|slideMasters\/slideMaster|slideLayouts\/slideLayout)\d*\.xml$/.test(name)) return 'a';
  if (/^ppt\/comments\/.*\.xml$/.test(name)) return xml.includes('<a:t') ? 'a' : null;
  if (name === 'xl/sharedStrings.xml') return 'x';
  if (/^xl\/worksheets\/sheet\d+\.xml$/.test(name)) return xml.includes('<is>') ? 'x' : null;   // only inline strings live in sheets
  if (/^xl\/comments\d*\.xml$/.test(name) || /^xl\/threadedComments\/.*\.xml$/.test(name)) return 'x';
  if (/^(word|xl|ppt)\/(charts\/chart\d+|drawings\/drawing\d+|diagrams\/data\d+)\.xml$/.test(name)) return 'a';
  return null;
}

function segments(xml, kind) {
  const segs = [];
  let cur = [];
  for (const m of xml.matchAll(NODE[kind])) {
    if (m[4]) { if (cur.length) segs.push(cur); cur = []; continue; }
    const a = m.index + m[1].length;
    cur.push([a, a + m[2].length]);
  }
  if (cur.length) segs.push(cur);
  return segs.map((nodes) => ({ nodes, texts: nodes.map(([a, b]) => unxml(xml.slice(a, b))) }));
}

const LINES_PER_PIECE = 60;
function textPieces(text) {
  const lines = text.split('\n'), pieces = [];
  for (let i = 0; i < lines.length; i += LINES_PER_PIECE) {
    const last = i + LINES_PER_PIECE >= lines.length;
    pieces.push({ texts: [lines.slice(i, i + LINES_PER_PIECE).join('\n') + (last ? '' : '\n')] });
  }
  return pieces;
}

// A file's words as pieces: { kind, ext, pieces: [{ texts: [...], part?, nodes? }], ... }.
// Joining a piece's texts gives the words a detector reads; writeFile() puts new texts back.
export async function readFile(name, bytes, { pdfText } = {}) {
  const ext = (name.match(/\.[^.]+$/)?.[0] || '').toLowerCase();
  if (OFFICE_RE.test(name)) {
    let entries;
    try { entries = await readZip(new Blob([bytes])); } catch { throw new Error('this document is password-protected or damaged (it is not a zip package)'); }
    const parts = new Map(), pieces = [];
    for (const e of entries) {
      if (!/\.xml$/.test(e.name)) continue;
      const peek = /^(ppt\/comments|xl\/worksheets)\//.test(e.name) ? new TextDecoder().decode(await e.bytes()) : '';
      const kind = partKind(e.name, peek);
      if (!kind) continue;
      const xml = peek || new TextDecoder().decode(await e.bytes());
      parts.set(e.name, xml);
      for (const s of segments(xml, kind)) pieces.push({ part: e.name, ...s });
    }
    if (!parts.size) throw new Error('no text found in this document');
    return { kind: 'office', ext, name, entries, parts, pieces };
  }
  if (PDF_RE.test(name)) {
    if (!pdfText) throw new Error('PDF reading is not available here');
    const pages = await pdfText(bytes);
    if (!pages.join('').trim()) throw new Error('this PDF has no text layer (a scanned image?). The Image Redactor can read scans.');
    return { kind: 'pdf', ext: '.txt', name, pieces: textPieces(pages.join('\n\f\n')), pages: pages.length };
  }
  let bom = false, text;
  try {
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    bom = b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf;
    text = new TextDecoder('utf-8', { fatal: true }).decode(bom ? b.subarray(3) : b);
  } catch { throw new Error('this is not a UTF-8 text file'); }
  if (text.includes('\0')) throw new Error("this looks like a binary file, which can't be de-identified");
  return { kind: 'text', ext, name, bom, pieces: textPieces(text) };
}

export const joined = (p) => p.texts.join('');
export const fileText = (file) => file.pieces.map(joined).join(file.kind === 'office' ? '\n' : '');

// ---------------------------------------------------------------- finding
// detect(text) -> [{ start, end, text, type }]. Pieces are read in chunks of about
// 2,000 characters. Then every other place a found value appears is hidden too, even
// where the detector missed it, so a name caught once is caught everywhere.
export async function findAll(file, detect, { onProgress = () => {}, chunk = 2000 } = {}) {
  const found = file.pieces.map(() => []);
  let i = 0;
  while (i < file.pieces.length) {
    const group = [];
    let len = 0;
    while (i < file.pieces.length && (group.length === 0 || len + joined(file.pieces[i]).length < chunk)) { group.push(i); len += joined(file.pieces[i]).length + 1; i++; }
    const texts = group.map((g) => joined(file.pieces[g]));
    const text = texts.join('\n');
    const spans = text.trim() ? await detect(text) : [];
    let off = 0;
    group.forEach((g, k) => {
      const end = off + texts[k].length;
      for (const s of spans) {
        if (s.start >= off && s.start < end) {
          const e = Math.min(s.end, end);   // nothing crosses into the next paragraph
          found[g].push({ start: s.start - off, end: e - off, text: text.slice(s.start, e), type: s.type });
        }
      }
      off = end + 1;
    });
    onProgress(i / file.pieces.length);
  }
  if (file.kind === 'text' && /^\.(csv|tsv)$/.test(file.ext)) columns(file, found);
  return spread(file, found);
}

// CSV and TSV: a column of names is a column of names. When the header says so
// ("patient", "email") or most of its cells were found as one kind, every cell in the
// column is hidden whole, so "Maria Lopez" isn't left half done when only "Maria" was found.
const HEADER_TYPES = [
  [/e-?mail/i, 'EMAIL'], [/phone|mobile|cell|fax|tel\b/i, 'PHONE'], [/\b(ssn|social)/i, 'SSN'], [/dob|birth/i, 'DATE_OF_BIRTH'],
  [/address|street/i, 'ADDRESS'],
  [/^(?!.*(product|file|company|item|org|business|brand|street|city|state|country|host|domain|table|column|field|plan|drug|test|type)).*(name|patient|client|customer|clinician|doctor|physician|provider|contact|owner|employee|member|person|author|nurse|agent|guardian)/i, 'PERSON'],
];
export function csvCells(text, delim) {
  const rows = [];
  let row = [], i = 0;
  const n = text.length;
  while (i <= n) {
    if (i === n) { if (row.length) rows.push(row); break; }
    let a = i, b, quoted = false;
    if (text[i] === '"') {
      quoted = true; i++;
      while (i < n && !(text[i] === '"' && text[i + 1] !== '"')) i += text[i] === '"' ? 2 : 1;
      a = a + 1; b = i; i++;
    } else {
      while (i < n && text[i] !== delim && text[i] !== '\n' && text[i] !== '\r') i++;
      b = i;
    }
    row.push({ start: a, end: b, quoted });
    while (i < n && text[i] !== delim && text[i] !== '\n' && text[i] !== '\r') i++;   // junk after a closing quote
    if (i >= n) { rows.push(row); break; }
    if (text[i] === delim) { i++; continue; }
    if (text[i] === '\r' && text[i + 1] === '\n') i++;
    i++; rows.push(row); row = [];
  }
  return rows;
}
function columns(file, found) {
  const text = file.pieces.map(joined).join(''), delim = file.ext === '.tsv' ? '\t' : ',';
  const rows = csvCells(text, delim);
  if (rows.length < 2) return;
  const starts = [];
  let off = 0;
  for (const p of file.pieces) { starts.push(off); off += joined(p).length; }
  const pieceOf = (pos) => { let k = starts.length - 1; while (k > 0 && starts[k] > pos) k--; return k; };
  const all = found.flatMap((list, k) => list.map((s) => ({ ...s, gs: s.start + starts[k], ge: s.end + starts[k] })));
  const header = rows[0].map((c) => text.slice(c.start, c.end));
  for (let j = 0; j < header.length; j++) {
    const cells = rows.slice(1).map((r) => r[j]).filter((c) => c && text.slice(c.start, c.end).trim());
    if (!cells.length) continue;
    let type = HEADER_TYPES.find(([re]) => re.test(header[j]))?.[1];
    if (!type) {
      const votes = {};
      for (const c of cells) {
        const len = text.slice(c.start, c.end).trim().length;
        const hit = all.find((s) => s.gs >= c.start && s.ge <= c.end && (s.ge - s.gs) >= 0.6 * len);
        if (hit) votes[hit.type] = (votes[hit.type] || 0) + 1;
      }
      const best = Object.entries(votes).sort((a, b) => b[1] - a[1])[0];
      if (best && best[1] >= Math.max(2, cells.length * 0.5)) type = best[0];
    }
    if (!type) continue;
    for (const c of cells) {
      const raw = text.slice(c.start, c.end);
      if (c.quoted && raw.includes('""')) continue;           // an escaped quote inside: leave it to the detector
      const lead = raw.length - raw.trimStart().length, a = c.start + lead, b = c.end - (raw.length - raw.trimEnd().length);
      const k = pieceOf(a);
      if (pieceOf(b - 1) !== k) continue;                      // a cell over a piece boundary
      const pa = a - starts[k], pb = b - starts[k];
      // Keep a found item of another kind that is the whole cell (an email in a "contact" column).
      const own = found[k].find((s) => s.start === pa && s.end === pb);
      if (own) continue;
      found[k] = found[k].filter((s) => s.end <= pa || s.start >= pb);
      found[k].push({ start: pa, end: pb, text: text.slice(a, b), type, column: header[j] });
    }
  }
}

const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function spread(file, found) {
  const known = new Map();
  for (const list of found) for (const s of list) if (s.text.trim().length >= 3 && !known.has(s.text)) known.set(s.text, s.type);
  // First and last names on their own too ("Thanks, Priya"), with their capital letter.
  for (const [v, type] of [...known]) {
    if (!/PERSON|NAME/i.test(type) || !/\s/.test(v)) continue;
    for (const part of v.split(/\s+/)) if (part.length > 3 && /^\p{Lu}\p{Ll}/u.test(part) && !known.has(part)) known.set(part, type);
  }
  if (!known.size) return found.map(clean);
  const vals = [...known.keys()].sort((a, b) => b.length - a.length);
  const re = new RegExp(`(?<![\\p{L}\\p{N}_@.-])(?:${vals.map(escRe).join('|')})(?![\\p{L}\\p{N}_@-])`, 'gu');
  return file.pieces.map((p, k) => {
    const text = joined(p);
    let spans = found[k].slice();
    for (const m of text.matchAll(re)) {
      const a = m.index, b = a + m[0].length, over = spans.filter((x) => x.start < b && x.end > a);
      // A longer known value wins over shorter finds inside it ("Maria" -> "Maria Lopez").
      if (over.some((x) => x.start < a || x.end > b || (x.start === a && x.end === b))) continue;
      if (over.length) spans = spans.filter((x) => !over.includes(x));
      spans.push({ start: a, end: b, text: m[0], type: known.get(m[0]), repeat: !over.length });
    }
    return clean(spans);
  });
}

// Sorted, no overlaps (the longer span wins), nothing empty.
function clean(spans) {
  const out = [];
  for (const s of spans.filter((x) => x.end > x.start && x.text.trim()).sort((a, b) => a.start - b.start || (b.end - b.start) - (a.end - a.start))) {
    const last = out[out.length - 1];
    if (last && s.start < last.end) continue;
    out.push(s);
  }
  return out;
}

// ---------------------------------------------------------------- stand-ins
// style 'token': PERSON_001, EMAIL_002... numbered in order of appearance, so the
// stand-in says nothing about the value. style 'realistic': a fake value in the same
// format, from fakeFor() with a random per-file seed (so nobody can recompute it).
// Either way: one real value -> one stand-in, two real values never share one, and no
// stand-in appears anywhere in the original file, so putting values back is exact.
export const tokenName = (type) => String(type).toUpperCase().replace(/'/g, '').replace(/[^A-Z]+/g, '_').replace(/^_|_$/g, '') || 'VALUE';

export function assign(file, plan, { style = 'token', fakeFor, tokName = tokenName, seed = '' } = {}) {
  const original = fileText(file);
  const byReal = new Map(), taken = new Set(), counts = {}, entries = [];
  const pick = (s) => {
    if (byReal.has(s.text)) return byReal.get(s.text);
    let stand = null;
    if (style === 'realistic' && fakeFor) {
      for (let salt = 0; salt < 80 && !stand; salt++) {
        const f = fakeFor({ type: s.type, text: s.text }, `${seed}|${salt}`);
        if (f && f !== s.text && !taken.has(f) && !original.includes(f) && f.trim() === f) stand = f;
      }
    }
    if (!stand) {
      const n = tokName(s.type);
      do { counts[n] = (counts[n] || 0) + 1; stand = `${n}_${String(counts[n]).padStart(3, '0')}`; } while (taken.has(stand) || original.includes(stand));
    }
    taken.add(stand); byReal.set(s.text, stand);
    entries.push({ standIn: stand, real: s.text, type: s.type });
    return stand;
  };
  const texts = file.pieces.map((p, k) => rewrite(p.texts, plan[k].map((s) => ({ start: s.start, end: s.end, to: pick(s) }))));
  const byType = {};
  let total = 0;
  for (const list of plan) for (const s of list) { byType[s.type] = (byType[s.type] || 0) + 1; total++; }
  return { texts, entries, byType, total };
}

// New text for each node of a piece: each replacement goes in the node where its item
// starts; the rest of the item is cut from the nodes it spills into.
export function rewrite(texts, edits) {
  if (!edits.length) return texts.slice();
  const starts = [];
  let pos = 0;
  for (const t of texts) { starts.push(pos); pos += t.length; }
  const out = texts.slice();
  for (const e of edits.slice().sort((a, b) => b.start - a.start)) {
    let first = true;
    for (let i = 0; i < texts.length; i++) {
      const a = starts[i], b = a + texts[i].length, lo = Math.max(a, e.start), hi = Math.min(b, e.end);
      if (lo >= hi) continue;
      out[i] = out[i].slice(0, lo - a) + (first ? e.to : '') + out[i].slice(hi - a);
      first = false;
    }
  }
  return out;
}

// ---------------------------------------------------------------- putting values back
// One pass over the text, longest stand-in first, so a value that was put back is never
// rewritten again (a real "Alex Brooks" can't be turned into someone else).
export function restorer(entries) {
  const map = new Map(entries.map((e) => [e.standIn, e.real]));
  if (!map.size) return { re: null, map };
  const keys = [...map.keys()].sort((a, b) => b.length - a.length);
  return { re: new RegExp(keys.map(escRe).join('|'), 'g'), map };
}
export function restoreText(text, entries, counter) {
  const { re, map } = restorer(entries);
  if (!re) return text;
  return text.replace(re, (m) => { if (counter) counter.set(m, (counter.get(m) || 0) + 1); return map.get(m); });
}

// Stand-ins back to real values in each piece (same per-paragraph joining as reading).
export function restorePieces(file, entries) {
  const { re, map } = restorer(entries);
  const counter = new Map();
  const texts = file.pieces.map((p) => {
    if (!re) return p.texts.slice();
    const t = joined(p), edits = [];
    for (const m of t.matchAll(re)) { edits.push({ start: m.index, end: m.index + m[0].length, to: map.get(m[0]) }); counter.set(m[0], (counter.get(m[0]) || 0) + 1); }
    return rewrite(p.texts, edits);
  });
  return { texts, counter };
}

// ---------------------------------------------------------------- writing files
export async function writeFile(file, texts, { coreXml } = {}) {
  if (file.kind === 'text' || file.kind === 'pdf') {
    const out = new TextEncoder().encode(texts.map((t) => t.join('')).join(''));
    if (!file.bom) return out;
    const b = new Uint8Array(out.length + 3); b.set([0xef, 0xbb, 0xbf]); b.set(out, 3); return b;
  }
  // Office: change only the text between tags; every other byte of every part stays.
  const edits = new Map();
  file.pieces.forEach((p, k) => {
    p.nodes.forEach(([a, b], i) => {
      if (texts[k][i] !== p.texts[i]) { if (!edits.has(p.part)) edits.set(p.part, []); edits.get(p.part).push([a, b, toxml(texts[k][i])]); }
    });
  });
  const files = [];
  for (const e of file.entries) {
    let data;
    if (edits.has(e.name)) {
      let xml = file.parts.get(e.name);
      for (const [a, b, s] of edits.get(e.name).sort((x, y) => y[0] - x[0])) xml = xml.slice(0, a) + s + xml.slice(b);
      data = new TextEncoder().encode(xml);
    } else if (e.name === 'docProps/core.xml' && coreXml !== undefined) {
      data = new TextEncoder().encode(coreXml(new TextDecoder().decode(await e.bytes())));
    } else data = await e.bytes();
    files.push({ name: e.name, data });
  }
  return writeZip(files);
}

// The author names in a document's properties: removed from the copy, kept in the key.
export const PROP_TAGS = ['dc:creator', 'cp:lastModifiedBy'];
export function scrubProps(xml) {
  const removed = {};
  let out = xml;
  for (const tag of PROP_TAGS) {
    out = out.replace(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`), (m, v) => { if (v.trim()) removed[tag] = v; return m.replace(`>${v}<`, '><'); });
  }
  return { xml: out, removed };
}
export function putProps(xml, removed = {}) {
  let out = xml;
  for (const [tag, v] of Object.entries(removed)) out = out.replace(new RegExp(`(<${tag}\\b[^>]*>)(</${tag}>)`), (m, a, b) => a + v + b);
  return out;
}

// A small zip writer: deflates with the built-in CompressionStream.
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
export function crc32(b) { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
async function deflate(b) {
  const s = new Blob([b]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}
export async function writeZip(files) {
  const enc = new TextEncoder(), chunks = [], central = [];
  let off = 0;
  // A fixed timestamp (1 Jan 2000): the copy doesn't record when it was made.
  const time = 0, date = ((2000 - 1980) << 9) | (1 << 5) | 1;
  for (const f of files) {
    const name = enc.encode(f.name), raw = f.data, crc = crc32(raw);
    const packed = await deflate(raw), method = packed.length < raw.length ? 8 : 0, data = method ? packed : raw;
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, method, true);
    h.setUint16(10, time, true); h.setUint16(12, date, true); h.setUint32(14, crc, true); h.setUint32(18, data.length, true);
    h.setUint32(22, raw.length, true); h.setUint16(26, name.length, true);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, method, true);
    c.setUint16(12, time, true); c.setUint16(14, date, true); c.setUint32(16, crc, true); c.setUint32(20, data.length, true);
    c.setUint32(24, raw.length, true); c.setUint16(28, name.length, true); c.setUint32(42, off, true);
    chunks.push(new Uint8Array(h.buffer), name, data); central.push(new Uint8Array(c.buffer), name);
    off += 30 + name.length + data.length;
  }
  const cdSize = central.reduce((s, x) => s + x.length, 0);
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true);
  e.setUint32(12, cdSize, true); e.setUint32(16, off, true);
  const parts = [...chunks, ...central, new Uint8Array(e.buffer)], out = new Uint8Array(off + cdSize + 22);
  let p = 0;
  for (const x of parts) { out.set(x, p); p += x.length; }
  return out;
}

// ---------------------------------------------------------------- the key
const b64 = (b) => { let s = ''; for (const x of b) s += String.fromCharCode(x); return btoa(s); };
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export async function sha256(bytes) {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return [...d].map((x) => x.toString(16).padStart(2, '0')).join('');
}
async function aesKey(passphrase, salt, iterations, usage) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(passphrase.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base, { name: 'AES-GCM', length: 256 }, false, [usage]);
}

// The key file: everything needed to re-identify, encrypted with the passphrase.
// The visible header holds no values: only the format, the KDF settings and the cipher.
export async function lockKey(payload, passphrase, { iterations = ITERATIONS } = {}) {
  if (!passphrase || passphrase.length < 8) throw new Error('the passphrase must be at least 8 characters');
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const header = { format: KEY_FORMAT, version: 1, kdf: { name: 'PBKDF2-HMAC-SHA256', iterations, salt: b64(salt) }, cipher: { name: 'AES-256-GCM', iv: b64(iv) } };
  const aad = new TextEncoder().encode(KEY_FORMAT + '/1');
  const key = await aesKey(passphrase, salt, iterations, 'encrypt');
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad }, key, new TextEncoder().encode(JSON.stringify(payload))));
  return JSON.stringify({ ...header, note: 'Re-identification key from the De-Identifier (scrubpii). Keep it apart from the de-identified file. Open it with the passphrase at https://chadtollison.github.io/privacy-tools/de-identify/ or with `scrubpii reidentify`.', data: b64(data) }, null, 2) + '\n';
}

export async function unlockKey(text, passphrase) {
  let k;
  try { k = typeof text === 'string' ? JSON.parse(text) : text; } catch { throw new Error("this isn't a key file (it isn't JSON)"); }
  if (k?.format !== KEY_FORMAT || !k.kdf || !k.cipher || !k.data) throw new Error("this isn't a De-Identifier key file");
  if (k.version !== 1) throw new Error(`this key file is version ${k.version}; this page reads version 1`);
  const key = await aesKey(passphrase, unb64(k.kdf.salt), k.kdf.iterations, 'decrypt');
  let plain;
  try {
    plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(k.cipher.iv), additionalData: new TextEncoder().encode(KEY_FORMAT + '/1') }, key, unb64(k.data));
  } catch { throw new Error('wrong passphrase, or the key file was changed'); }
  const payload = JSON.parse(new TextDecoder().decode(plain));
  if (payload.format !== PAYLOAD_FORMAT) throw new Error('the key file holds something other than a De-Identifier key');
  return payload;
}

// A passphrase that is easy to type: 6 groups of 4 letters and digits (about 124 bits).
export function makePassphrase() {
  const A = 'abcdefghjkmnpqrstuvwxyz23456789', b = crypto.getRandomValues(new Uint8Array(24));
  return [...b].map((x, i) => A[x % A.length] + ((i % 4 === 3 && i < 23) ? '-' : '')).join('');
}

// Output names: report.docx -> report.deidentified.docx and report.docx.key.json.
export function outName(name, kind) {
  const base = name.replace(/\.[^.]+$/, ''), ext = kind === 'pdf' ? '.txt' : (name.match(/\.[^.]+$/)?.[0] || '.txt');
  return `${base}.deidentified${ext}`;
}
export function restoredName(name) {
  if (/\.deidentified(\.[^.]+)$/.test(name)) return name.replace(/\.deidentified(\.[^.]+)$/, '.reidentified$1');
  const m = /^(.*?)(\.[^.]+)?$/.exec(name);
  return `${m[1]}.reidentified${m[2] || ''}`;
}

// ---------------------------------------------------------------- whole jobs
// De-identify one file. Checks the round trip before anything is offered: putting the
// values back must give exactly the original words, or the job stops.
export async function deidentify(name, bytes, { detect, style = 'token', fakeFor, tokName, pdfText, seed, onProgress } = {}) {
  const file = await readFile(name, bytes, { pdfText });
  const plan = await findAll(file, detect, { onProgress });
  seed ??= b64(crypto.getRandomValues(new Uint8Array(12)));
  const res = assign(file, plan, { style, fakeFor, tokName, seed });
  let removedProps = {};
  const outBytes = await writeFile(file, res.texts, { coreXml: (xml) => { const r = scrubProps(xml); removedProps = r.removed; return r.xml; } });
  // Round trip: read the new file back, put the values back, compare with the original.
  const again = await readFile(outName(name, file.kind), outBytes, { pdfText: async () => [] });
  const back = restorePieces(again, res.entries);
  const want = fileText(file), got = again.pieces.map((p, k) => back.texts[k].join('')).join(file.kind === 'office' ? '\n' : '');
  if (got !== want) throw new Error("the round-trip check failed (putting the values back didn't give the original), so nothing was made. Try the other stand-in style.");
  const payload = {
    format: PAYLOAD_FORMAT, version: 1, created: new Date().toISOString(), style,
    source: { name, kind: file.kind, sha256: await sha256(bytes) },
    output: { name: outName(name, file.kind), sha256: await sha256(outBytes) },
    entries: res.entries,
    ...(Object.keys(removedProps).length ? { properties: removedProps } : {}),
  };
  return { file, plan, ...res, bytes: outBytes, payload, removedProps, outName: payload.output.name };
}

// Re-identify: the de-identified file plus the opened key -> the original values back.
export async function reidentify(name, bytes, payload) {
  const file = await readFile(name, bytes);
  const { texts, counter } = restorePieces(file, payload.entries);
  const outBytes = await writeFile(file, texts, { coreXml: payload.properties ? (xml) => putProps(xml, payload.properties) : undefined });
  const hash = await sha256(bytes);
  const matches = hash === payload.output?.sha256;
  // A text file comes back byte for byte. Office files are re-zipped, so only their words can match.
  const restoredOriginal = matches && file.kind === 'text' && payload.source?.kind === 'text' ? (await sha256(outBytes)) === payload.source?.sha256 : null;
  const missing = payload.entries.filter((e) => !counter.has(e.standIn)).length;
  const restored = [...counter.values()].reduce((s, x) => s + x, 0);
  return { bytes: outBytes, matches, restoredOriginal, restored, missing, outName: restoredName(name) };
}
