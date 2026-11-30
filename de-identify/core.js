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
import { generalize as generalizeValue } from '../risk.js?v=pt4';
import { ssnSpans } from './ssn.js?v=d2';
import { numbersToText } from './xlsx-numbers.js?v=d3';
import { findDates, shiftDate, offsetFor, oneWayEdits, zip3, ZIP_COL, AGE_COL, BIRTH_COL, personColumn } from './health.js?v=d2';
export { ssnSpans };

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
// numberRules(text) -> spans: for Excel, number cells that hold personal data (a phone,
// SSN, ID or birth date stored as a number) become text cells first (xlsx-numbers.js).
// Defaults to the shared detector's rules.
let defaultRules = null;
async function engineRules() {
  defaultRules ??= (await import('../engine.js?v=pt4')).detectRules;
  return defaultRules;
}
export async function readFile(name, bytes, { pdfText, numberRules } = {}) {
  const ext = (name.match(/\.[^.]+$/)?.[0] || '').toLowerCase();
  if (OFFICE_RE.test(name)) {
    let entries;
    try { entries = await readZip(new Blob([bytes])); } catch { throw new Error('this document is password-protected or damaged (it is not a zip package)'); }
    let raw = new Map();
    const xlsx = /\.xls[xm]$/.test(ext);
    for (const e of entries) {
      if (!/\.xml$/.test(e.name)) continue;
      if (/^(ppt\/comments|xl\/worksheets)\//.test(e.name) || partKind(e.name) || (xlsx && /^xl\/(styles|workbook|sharedStrings)\.xml$/.test(e.name))) raw.set(e.name, new TextDecoder().decode(await e.bytes()));
    }
    let numbers = new Map();
    if (xlsx && numberRules !== false) ({ parts: raw, numbers } = numbersToText(raw, numberRules || await engineRules()));
    const parts = new Map(), pieces = [];
    for (const [pname, xml] of raw) {
      const kind = partKind(pname, xml);
      if (!kind) continue;
      parts.set(pname, xml);
      for (const s of segments(xml, kind)) pieces.push({ part: pname, ...s });
    }
    if (!parts.size) throw new Error('no text found in this document');
    return { kind: 'office', ext, name, entries, parts, pieces, numbers };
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
// 2,000 characters. Social Security numbers are also found by ssn.js on top of the
// detector, in every common way of writing them. Returns what was found per piece,
// before repeats are spread (planAll does that, over every file of a batch at once).
const DATEISH = /DATE|DOB|BIRTH|AGE|ZIP|POSTAL/i;
const HEALTH_KEPT = /^(\d{4}|\d{3}\*\*|90\+|\d{4} or earlier)$/;
export async function detectAll(file, detect, { onProgress = () => {}, chunk = 2000, health = null, pivot } = {}) {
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
  // SSNs: the SSN pass wins over a detector find it overlaps, unless that find holds it whole.
  file.pieces.forEach((p, k) => {
    const ssn = ssnSpans(joined(p));
    if (!ssn.length) return;
    found[k] = found[k].filter((s) => !ssn.some((x) => s.start < x.end && s.end > x.start && !(s.start <= x.start && s.end >= x.end && s.end - s.start > x.end - x.start)));
    for (const x of ssn) if (!found[k].some((s) => s.start <= x.start && s.end >= x.end)) found[k].push(x);
  });
  // Excel numbers made text: the shown value alone ("219099999") lacks the header that said SSN.
  if (file.numbers?.size) {
    file.pieces.forEach((p, k) => {
      const t = joined(p), type = file.numbers.get(t);
      if (type && !found[k].some((s) => s.start <= 0 && s.end >= t.length)) found[k] = [{ start: 0, end: t.length, text: t, type }];
    });
  }
  if (file.kind === 'text' && /^\.(csv|tsv)$/.test(file.ext)) columns(file, found);
  // Health mode: dates are shifted or cut to the year, ZIPs and ages are cut, so a date,
  // ZIP or age find over them is left to those rules rather than given a stand-in.
  if (health) {
    file.pieces.forEach((p, k) => {
      const dates = findDates(joined(p), { pivot });
      found[k] = found[k].filter((s) => !(DATEISH.test(s.type) && (HEALTH_KEPT.test(s.text.trim()) || dates.some((d) => s.start < d.end && s.end > d.start))));
    });
  }
  return found;
}

// One file's plan (detector + every repeat of what it found). Kept for the single-file API.
export async function findAll(file, detect, opts = {}) {
  return planAll([{ file, found: await detectAll(file, detect, opts) }])[0];
}

// CSV and TSV: a column of names is a column of names. When the header says so
// ("patient", "email") or most of its cells were found as one kind, every cell in the
// column is hidden whole, so "Maria Lopez" isn't left half done when only "Maria" was found.
const HEADER_TYPES = [
  [/e-?mail/i, 'EMAIL'], [/phone|mobile|cell|fax|tel\b/i, 'PHONE'], [/(^|[^a-z])(ssn|social)/i, 'SSN'], [/dob|birth/i, 'DATE_OF_BIRTH'],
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
// Every other place a found value appears is hidden too, even where the detector missed
// it, so a name caught once is caught everywhere, in every file of a batch.
// Review: reject (a Set of real values) are left as they are; add ([{ text, type }]) are
// values the detector missed, replaced everywhere they appear.
export function planAll(scans, { reject = new Set(), add = [] } = {}) {
  const known = new Map();
  for (const a of add) if (a.text && a.text.trim() && !known.has(a.text)) known.set(a.text, a.type || 'OTHER');
  for (const { found } of scans) for (const list of found) for (const s of list) if (!s.last4 && s.text.trim().length >= 3 && !known.has(s.text)) known.set(s.text, s.type);
  for (const v of reject) known.delete(v);
  // First and last names on their own too ("Thanks, Priya"), with their capital letter.
  for (const [v, type] of [...known]) {
    if (!/PERSON|NAME/i.test(type) || !/\s/.test(v)) continue;
    for (const part of v.split(/\s+/)) if (part.length > 3 && /^\p{Lu}\p{Ll}/u.test(part) && !known.has(part) && !reject.has(part)) known.set(part, type);
  }
  const added = new Set(add.map((a) => a.text).filter((v) => v && v.trim() && !reject.has(v)));
  const reOf = (vals) => (vals.length ? new RegExp(`(?<![\\p{L}\\p{N}_@.-])(?:${vals.sort((a, b) => b.length - a.length).map(escRe).join('|')})(?![\\p{L}\\p{N}_@-])`, 'gu') : null);
  const addRe = reOf([...added]), re = reOf([...known.keys()].filter((v) => !added.has(v)));
  return scans.map(({ file, found }) => file.pieces.map((p, k) => {
    const text = joined(p);
    let spans = found[k].filter((s) => !reject.has(s.text));
    // A value added in review wins over whatever it overlaps.
    if (addRe) {
      for (const m of text.matchAll(addRe)) {
        const a = m.index, b = a + m[0].length;
        spans = spans.filter((x) => !(x.start < b && x.end > a));
        spans.push({ start: a, end: b, text: m[0], type: known.get(m[0]), added: true });
      }
    }
    if (re) {
      for (const m of text.matchAll(re)) {
        const a = m.index, b = a + m[0].length, over = spans.filter((x) => x.start < b && x.end > a);
        // A longer known value wins over shorter finds inside it ("Maria" -> "Maria Lopez").
        if (over.some((x) => x.added || x.start < a || x.end > b || (x.start === a && x.end === b))) continue;
        if (over.length) spans = spans.filter((x) => !over.includes(x));
        spans.push({ start: a, end: b, text: m[0], type: known.get(m[0]), repeat: !over.length });
      }
    }
    return clean(spans);
  }));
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

// state is shared by every file of a batch, so one person gets one stand-in in all of them.
export const newState = (original = '') => ({ byReal: new Map(), taken: new Set(), counts: {}, entries: [], original });
export function assign(file, plan, { style = 'token', fakeFor, tokName = tokenName, seed = '', health = null } = {}, state = newState(fileText(file))) {
  const { byReal, taken, counts, entries, original } = state;
  const pick = (s) => {
    if (byReal.has(s.text)) return byReal.get(s.text);
    let stand = null;
    // Health mode keeps dates as tokens: a fake date could be moved by the date shift.
    if (style === 'realistic' && fakeFor && !(health && DATEISH.test(s.type))) {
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
  // Version 2 marks a key that needs this release to be read right (a batch, or shifted
  // dates), so an older reader refuses it instead of leaving dates moved.
  const version = payload.batch || payload.health?.secret ? 2 : 1;
  const header = { format: KEY_FORMAT, version, kdf: { name: 'PBKDF2-HMAC-SHA256', iterations, salt: b64(salt) }, cipher: { name: 'AES-256-GCM', iv: b64(iv) } };
  const aad = new TextEncoder().encode(KEY_FORMAT + '/1');
  const key = await aesKey(passphrase, salt, iterations, 'encrypt');
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad }, key, new TextEncoder().encode(JSON.stringify(payload))));
  return JSON.stringify({ ...header, note: 'Re-identification key from the De-Identifier (scrubpii). Keep it apart from the de-identified file. Open it with the passphrase at https://chadtollison.github.io/privacy-tools/de-identify/ or with `scrubpii reidentify`.', data: b64(data) }, null, 2) + '\n';
}

export async function unlockKey(text, passphrase) {
  let k;
  try { k = typeof text === 'string' ? JSON.parse(text) : text; } catch { throw new Error("this isn't a key file (it isn't JSON)"); }
  if (k?.format !== KEY_FORMAT || !k.kdf || !k.cipher || !k.data) throw new Error("this isn't a De-Identifier key file");
  if (k.version !== 1 && k.version !== 2) throw new Error(`this key file is version ${k.version}; this page reads versions 1 and 2`);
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

// ---------------------------------------------------------------- health mode and table fixes
const fileWith = (file, texts) => ({ ...file, pieces: file.pieces.map((p, k) => ({ ...p, texts: texts[k] })) });
const isTable = (file) => file.kind === 'text' && /^\.(csv|tsv)$/.test(file.ext);
const delimOf = (file) => (file.ext === '.tsv' ? '\t' : ',');
const pieceStarts = (texts) => { const st = []; let o = 0; for (const t of texts) { st.push(o); o += t.join('').length; } return st; };
// Whole-text edits [{ start, end, to }] of a text file, put into its pieces.
function editPieces(texts, edits) {
  const starts = pieceStarts(texts), per = texts.map(() => []);
  for (const e of edits) {
    let k = starts.length - 1;
    while (k > 0 && starts[k] > e.start) k--;
    const len = texts[k].join('').length;
    if (e.end - starts[k] > len) continue;        // crosses into the next piece
    per[k].push({ start: e.start - starts[k], end: e.end - starts[k], to: e.to });
  }
  return texts.map((t, k) => rewrite(t, per[k]));
}
// The table of a CSV/TSV text: header names and every row's cells, as offsets.
export function tableCells(text, delim) {
  const rows = csvCells(text, delim);
  return { header: (rows[0] || []).map((c) => text.slice(c.start, c.end)), rows: rows.slice(1) };
}
export function tableOf(file, texts) {
  const text = (texts || file.pieces.map((p) => p.texts)).map((t) => t.join('')).join('');
  const { header, rows } = tableCells(text, delimOf(file));
  return { cols: header, rows: rows.filter((r) => r.some((c) => c.end > c.start)).map((r) => header.map((_, j) => (r[j] ? text.slice(r[j].start, r[j].end) : ''))) };
}

// The one-way changes, made before anything is found: health mode's ZIP, age and
// date-to-year rules, and the generalizing the risk check suggests for a table
// (fix: { column: step } from risk.js). counts says what changed.
export async function prepare(file, { health = null, fix = null, now = new Date().getUTCFullYear(), pivot = now } = {}) {
  const counts = {};
  const hasFix = fix && Object.keys(fix).length;
  if (!health && !hasFix) return { file, counts };
  let texts = file.pieces.map((p) => p.texts);
  if (isTable(file)) {
    const text = texts.map((t) => t.join('')).join('');
    const { header, rows } = tableCells(text, delimOf(file)), edits = [];
    for (const r of rows) {
      r.forEach((c, j) => {
        const v = text.slice(c.start, c.end), name = (header[j] || '').trim();
        if (!v.trim()) return;
        if (hasFix && fix[name]) {
          const to = generalizeValue(v, fix[name]);
          if (to !== v) { edits.push({ start: c.start, end: c.end, to }); counts.generalized = (counts.generalized || 0) + 1; }
          return;
        }
        if (!health) return;
        if (ZIP_COL.test(name) && /^\s*\d{5}(-\d{4})?\s*$/.test(v)) { edits.push({ start: c.start, end: c.end, to: zip3(v.trim()) }); counts.zip = (counts.zip || 0) + 1; return; }
        if (AGE_COL.test(name) && /^\s*\d{2,3}\s*$/.test(v)) { if (+v >= 90) { edits.push({ start: c.start, end: c.end, to: '90+' }); counts.age = (counts.age || 0) + 1; } return; }
        for (const e of oneWayEdits(v, { dates: health.dates, now, pivot, counts, birthContext: BIRTH_COL.test(name) ? () => true : undefined })) edits.push({ start: c.start + e.start, end: c.start + e.end, to: e.to });
      });
    }
    texts = editPieces(texts, edits);
  } else if (health) {
    texts = file.pieces.map((p) => rewrite(p.texts, oneWayEdits(joined(p), { dates: health.dates, now, pivot, counts })));
  }
  if (!Object.keys(counts).length) return { file, counts };
  if (file.kind === 'office') {
    const again = await readFile(file.name, await writeFile(file, texts));
    for (const [v, t] of file.numbers || []) again.numbers.set(v, t);
    return { file: again, counts };
  }
  return { file: fileWith(file, texts), counts };
}

// Date shifting. One offset per person: in a table, the person is the row's patient ID or
// name column; in a document, the person it names most. Rows or documents with no
// person use the file's own random offset. dir -1 moves the dates back.
async function shiftTexts(file, texts, { meta, entries, secret, pivot, dir = 1 }) {
  const cache = new Map(), days = async (person) => {
    if (!person || !person.trim()) return meta.docOffset;
    if (!cache.has(person)) cache.set(person, await offsetFor(secret, person));
    return cache.get(person);
  };
  let shifted = 0;
  if (isTable(file)) {
    const text = texts.map((t) => t.join('')).join('');
    const { header, rows } = tableCells(text, delimOf(file));
    const pc = meta.personColumn != null ? header.findIndex((h) => h.trim() === meta.personColumn) : -1;
    const edits = [];
    for (const r of rows) {
      const cell = pc >= 0 && r[pc] ? text.slice(r[pc].start, r[pc].end) : '';
      const d = await days(restoreText(cell, entries));
      for (const c of r) {
        for (const dt of findDates(text.slice(c.start, c.end), { pivot })) {
          edits.push({ start: c.start + dt.start, end: c.start + dt.end, to: shiftDate(dt, dir * d) }); shifted++;
        }
      }
    }
    return { texts: editPieces(texts, edits), shifted };
  }
  const d = meta.docPerson ? await days(meta.docPerson) : meta.docOffset;
  const out = texts.map((t) => {
    const e = findDates(t.join(''), { pivot }).map((dt) => ({ start: dt.start, end: dt.end, to: shiftDate(dt, dir * d) }));
    shifted += e.length;
    return rewrite(t, e);
  });
  return { texts: out, shifted };
}
function shiftMeta(file, plan) {
  const docOffset = ((crypto.getRandomValues(new Uint32Array(1))[0] % 731) - 365) || 1;
  if (isTable(file)) {
    const { header } = tableCells(fileText(file), delimOf(file));
    const j = personColumn(header);
    return { ...(j >= 0 ? { personColumn: header[j].trim() } : {}), docOffset };
  }
  const n = new Map();
  for (const list of plan) for (const s of list) if (/PERSON|NAME/i.test(s.type) && /\s/.test(s.text.trim())) n.set(s.text, (n.get(s.text) || 0) + 1);
  const top = [...n].sort((a, b) => b[1] - a[1])[0];
  return { ...(top ? { docPerson: top[0] } : {}), docOffset };
}

// ---------------------------------------------------------------- whole jobs
// Three steps, so the page can let you review between them without finding again:
//   scan = await scanFile(name, bytes, opts)      read, one-way rules, find
//   plans = planAll(scans, { reject, add })        repeats, and your review
//   out = await build(scans, plans, opts)          stand-ins, date shift, round trip, the key
// health: null, or { dates: 'shift' | 'year' }. fix: { column: step } for a table.
export async function scanFile(name, bytes, { detect, pdfText, health = null, fix = null, onProgress, now = new Date().getUTCFullYear() } = {}) {
  const original = await readFile(name, bytes, { pdfText });
  const { file, counts } = await prepare(original, { health, fix, now, pivot: now });
  const found = await detectAll(file, detect, { onProgress, health, pivot: now });
  return { name, bytes, original, file, found, counts };
}

export async function build(scans, plans, { style = 'token', fakeFor, tokName, seed, health = null, secret, now = new Date().getUTCFullYear(), batch = scans.length > 1 } = {}) {
  seed ??= b64(crypto.getRandomValues(new Uint8Array(12)));
  const shift = health?.dates === 'shift';
  if (shift) secret ??= b64(crypto.getRandomValues(new Uint8Array(32)));
  const state = newState(scans.map((s) => fileText(s.file)).join('\u0000'));
  const results = [];
  for (let i = 0; i < scans.length; i++) {
    const sc = scans[i], plan = plans[i], file = sc.file;
    const res = assign(file, plan, { style, fakeFor, tokName, seed, health }, state);
    let texts = res.texts, meta = null, shifted = 0;
    if (shift) {
      meta = shiftMeta(file, plan);
      ({ texts, shifted } = await shiftTexts(file, texts, { meta, entries: state.entries, secret, pivot: now }));
    }
    let removedProps = {};
    const outBytes = await writeFile(file, texts, { coreXml: (xml) => { const r = scrubProps(xml); removedProps = r.removed; return r.xml; } });
    // Round trip: read the new file back, move dates back, put the values back, compare.
    const again = await readFile(outName(sc.name, file.kind), outBytes, { pdfText: async () => [] });
    let back = again.pieces.map((p) => p.texts);
    if (shift) back = (await shiftTexts(again, back, { meta, entries: state.entries, secret, pivot: now, dir: -1 })).texts;
    const restored = restorePieces(fileWith(again, back), state.entries);
    const got = restored.texts.map((t) => t.join('')).join(file.kind === 'office' ? '\n' : '');
    if (got !== fileText(file)) throw new Error(`${sc.name}: the round-trip check failed (putting the values back didn't give the original), so nothing was made. Try the other stand-in style.`);
    const fileMeta = {
      source: { name: sc.name, kind: file.kind, sha256: await sha256(sc.bytes) },
      output: { name: outName(sc.name, file.kind), sha256: await sha256(outBytes) },
      ...(Object.keys(removedProps).length ? { properties: removedProps } : {}),
      ...(meta ? { shift: meta } : {}),
      ...(Object.keys(sc.counts).length ? { oneWay: sc.counts } : {}),
    };
    results.push({ name: sc.name, file, plan, texts, byType: res.byType, total: res.total, bytes: outBytes, removedProps, outName: fileMeta.output.name, counts: sc.counts, shifted, meta: fileMeta });
  }
  const healthInfo = health ? { health: { dates: health.dates, pivot: now, ...(shift ? { secret } : {}) } } : {};
  const head = { format: PAYLOAD_FORMAT, version: batch || shift ? 2 : 1, created: new Date().toISOString(), style };
  const payload = batch
    ? { ...head, batch: true, files: results.map((r) => r.meta), entries: state.entries, ...healthInfo }
    : { ...head, ...results[0].meta, entries: state.entries, ...healthInfo };
  return { results, entries: state.entries, payload };
}

// De-identify one file. Checks the round trip before anything is offered: putting the
// values back must give exactly the original words (after the one-way rules), or the job stops.
export async function deidentify(name, bytes, { detect, style = 'token', fakeFor, tokName, pdfText, seed, onProgress, health = null, fix = null, reject, add, secret, now } = {}) {
  const scan = await scanFile(name, bytes, { detect, pdfText, health, fix, onProgress, now });
  const plans = planAll([scan], { reject, add });
  const { results, entries, payload } = await build([scan], plans, { style, fakeFor, tokName, seed, health, secret, now, batch: false });
  const r = results[0];
  return { ...r, entries, payload, scan };
}

// Many files, one key: the same value gets the same stand-in in every file.
// files: [{ name, bytes }] (name may hold a folder path). A file that can't be read is
// skipped and listed in failed; the rest go ahead.
export async function deidentifyBatch(files, { detect, pdfText, health = null, fix = {}, onProgress, reject, add, now, ...opts } = {}) {
  const scans = [], failed = [];
  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    try {
      scans.push(await scanFile(f.name, f.bytes, { detect, pdfText, health, fix: fix[f.name], now, onProgress: (x) => onProgress?.((i + x) / files.length, f.name) }));
    } catch (e) { failed.push({ name: f.name, error: e.message }); }
  }
  if (!scans.length) return { scans, results: [], entries: [], payload: null, failed };
  const plans = planAll(scans, { reject, add });
  return { scans, ...(await build(scans, plans, { ...opts, health, now, batch: true })), failed };
}

// The part of a key that is about one file: the key itself for a one-file key, or the
// batch entry for this file (by its fingerprint, then its name).
export function fileMetaFor(payload, name, hash) {
  if (!payload.files) return payload;
  const base = (n) => String(n).split('/').pop();
  return payload.files.find((f) => f.output?.sha256 === hash)
    || payload.files.find((f) => f.output?.name === name)
    || payload.files.find((f) => base(f.output?.name) === base(name)) || null;
}

// Re-identify: the de-identified file plus the opened key -> the original values back
// (and shifted dates moved back). Values the one-way rules changed can't come back.
export async function reidentify(name, bytes, payload) {
  const file = await readFile(name, bytes);
  const hash = await sha256(bytes);
  const meta = fileMetaFor(payload, name, hash);
  let texts = file.pieces.map((p) => p.texts), unshifted = 0, shiftUnknown = false;
  if (payload.health?.secret) {
    if (meta?.shift) ({ texts, shifted: unshifted } = await shiftTexts(file, texts, { meta: meta.shift, entries: payload.entries, secret: payload.health.secret, pivot: payload.health.pivot, dir: -1 }));
    else shiftUnknown = true;
  }
  const { texts: back, counter } = restorePieces(fileWith(file, texts), payload.entries);
  const outBytes = await writeFile(file, back, { coreXml: meta?.properties ? (xml) => putProps(xml, meta.properties) : undefined });
  const matches = !!meta && hash === meta.output?.sha256;
  // A text file comes back byte for byte. Office files are re-zipped, so only their words can match.
  const restoredOriginal = matches && file.kind === 'text' && meta.source?.kind === 'text' ? (await sha256(outBytes)) === meta.source?.sha256 : null;
  // In a batch key, only this file's stand-ins count as missing.
  const missing = payload.files ? null : payload.entries.filter((e) => !counter.has(e.standIn)).length;
  const restored = [...counter.values()].reduce((s, x) => s + x, 0);
  return { bytes: outBytes, matches, restoredOriginal, restored, missing, outName: restoredName(name), unshifted, shiftUnknown, oneWay: meta?.oneWay || null };
}
