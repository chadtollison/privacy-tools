// Fake Data: swap personal data in CSV, JSON or text for consistent stand-ins.
import { detect, fakeUnique, emailLike, setFakeSeed, typeInfo, esc } from '../engine.js?v=pt3';
import { $, loadModel, copy, download, readText } from '../ui.js?v=pt3';

const SAMPLES = [
`customer_id,full_name,email,phone,card_number,signup_ip,notes
1001,Maria Lopez,maria@lopez.co,312-555-8841,4929 1837 4402 1188,73.12.8.201,Prefers email. Husband Carlos Lopez is also on the account.
1002,Daniel Okafor,daniel.okafor@shopmail.com,(415) 555-0198,5500 0000 0000 0004,192.168.4.27,VIP since 2021
1003,Priya Raman,priya.raman88@gmail.com,917-555-0133,4111 1111 1111 1111,10.2.3.4,Called about SSN 123-45-6789 on file
1004,Maria Lopez,maria@lopez.co,312-555-8841,4929 1837 4402 1188,73.12.8.201,Duplicate of 1001`,
`[
  {"order": "A-48213", "customer": {"name": "Daniel Okafor", "email": "daniel.okafor@shopmail.com", "phone": "312-555-0142"},
   "payment": {"card": "5500 0000 0000 0004", "iban": "DE89 3704 0044 0532 0130 00"}, "note": "Leave it with Tina Cho next door"},
  {"order": "A-48214", "customer": {"name": "Priya Raman", "email": "priya.raman88@gmail.com", "phone": "917-555-0133"},
   "payment": {"card": "4111 1111 1111 1111"}, "note": "Gift for Sarah Johnson"}
]`,
`Ticket #4821 from Sarah Johnson (sarah.johnson@example.com, 415-555-0198): charged twice on card 4111 1111 1111 1111.
Agent note: called Sarah back, confirmed SSN ending and her new address. Refund sent to IBAN GB82 WEST 1234 5698 7654 32.`,
];
const HINTS = [[/^(full_?)?name$|first_?name|last_?name|customer$|contact$|person/i, 'PERSON'], [/e-?mail/i, 'EMAIL'], [/phone|mobile|cell|tel/i, 'PHONE'],
  [/ssn|social/i, 'SSN'], [/card|^cc$|pan$/i, 'CREDIT_CARD'], [/iban/i, 'IBAN'], [/(^|_)ip(_|$)|ip_?addr/i, 'IP_ADDRESS'], [/address|street/i, 'ADDRESS'],
  [/dob|birth/i, 'DATE_OF_BIRTH'], [/user_?name|login/i, 'USERNAME'], [/passw/i, 'PASSWORD'], [/passport/i, 'PASSPORT']];
const hintFor = (name) => (HINTS.find(([re]) => re.test(name || '')) || [])[1];
// Column types you can pick in the table header. "Find inside" lets the detector read the cells;
// "Keep" leaves the column as it is.
const COL_TYPES = [['', 'Find inside'], ['KEEP', 'Keep as is'], ['PERSON', 'Name'], ['EMAIL', 'Email'], ['PHONE', 'Phone'], ['ADDRESS', 'Address'],
  ['DATE_OF_BIRTH', 'Date'], ['SSN', 'SSN'], ['CREDIT_CARD', 'Card number'], ['IBAN', 'IBAN'], ['IP_ADDRESS', 'IP address'], ['USERNAME', 'Username'], ['ID_NUMBER', 'ID number']];
const overrides = new Map();   // column name -> type the user picked

const input = $('data-in'), outBox = $('data-out');
let engine = 'model', ready = false, output = '', kind = 'csv', runId = 0;
const swaps = new Map();   // real -> {fake, type}

// ---- CSV ----
let delim = ',';   // the export's own separator: comma, tab, semicolon or pipe
function parseCsv(src, d = delim) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (q) { if (c === '"' && src[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true;
    else if (c === d) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && src[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
const csvCell = (v) => (/["\n\r]/.test(v) || v.includes(delim)) ? `"${v.replace(/"/g, '""')}"` : v;
// A table if, for some separator, the header has 2+ short cells and the next rows
// (quoted line breaks allowed) have the same number of cells. Most columns wins.
function sniffTable(src) {
  const sample = src.slice(0, 20000).replace(/\n+$/, '');
  let best = null;
  for (const d of [',', '\t', ';', '|']) {
    if (!sample.includes(d)) continue;
    const rows = parseCsv(sample, d);
    if (src.length > sample.length) rows.pop();          // the last sampled row may be cut short
    const head = rows[0] || [], next = rows.slice(1, 6);
    if (head.length < 2 || !next.length || head.some((c) => c.trim().length > 40 || c.trim().split(/\s+/).length > 4 || /[.!?]$/.test(c.trim()))) continue;
    if (!next.every((r) => r.length === head.length)) continue;
    if (!best || head.length > best.n) best = { d, n: head.length };
  }
  return best && best.d;
}

// Swap the free-text values in one batch: join with newlines, detect once, split back.
let numericOnly = false;
async function swapTexts(values) {
  // Each distinct value is checked once: exports repeat a lot.
  const uniq = [...new Set(values)];
  if (uniq.length < values.length) { const done = new Map((await swapTexts(uniq)).map((r, i) => [uniq[i], r])); return values.map((v) => done.get(v)); }
  // Values with no letters (IDs, amounts, numbers) only need the rules, which are instant.
  if (!numericOnly && values.some((v) => !/\p{L}/u.test(v)) && values.some((v) => /\p{L}/u.test(v))) {
    const words = values.filter((v) => /\p{L}/u.test(v)), nums = values.filter((v) => !/\p{L}/u.test(v));
    const a = await swapTexts(words); numericOnly = true; let b; try { b = await swapTexts(nums); } finally { numericOnly = false; }
    let i = 0, j = 0; return values.map((v) => (/\p{L}/u.test(v) ? a[i++] : b[j++]));
  }
  const joined = values.join('\n'), out = [], id = runId;
  const spans = await detect(joined, { fast: numericOnly || engine === 'fast' || !ready, onProgress: (f) => { if (id === runId) $('timing').textContent = `Swapping… ${Math.round(f * 100)}%`; } });
  let start = 0, si = 0;
  for (const v of values) {
    const end = start + v.length; let s = '', pos = start;
    const marks = [];
    while (si < spans.length && spans[si].start < end) {
      const sp = spans[si++]; if (sp.start < start) continue;
      const f = record(sp.text, sp.type);
      s += joined.slice(pos, sp.start) + f; marks.push([s.length - f.length, s.length, sp.type]); pos = Math.min(sp.end, end);
    }
    s += joined.slice(pos, end);
    out.push({ text: s, marks });
    start = end + 1;
  }
  return out;
}
const used = new Map();   // fake -> real, so two different people never get the same stand-in
function record(real, type) {
  if (swaps.has(real)) return swaps.get(real).fake;      // the same value always gets the same stand-in
  // "Sarah" after "Sarah Johnson" becomes the first name of Sarah Johnson's stand-in, so the text still reads right.
  if (/PERSON|NAME/.test(type) && !/\s/.test(real.trim())) {
    for (const [r, { fake: f, type: t }] of swaps) {
      if (!/PERSON|NAME/.test(t) || !/\s/.test(r)) continue;
      const rp = r.split(/\s+/), fp = f.split(/\s+/);
      if (rp[0] === real.trim()) { swaps.set(real, { fake: fp[0], type }); return fp[0]; }
      if (rp[rp.length - 1] === real.trim()) { swaps.set(real, { fake: fp[fp.length - 1], type }); return fp[fp.length - 1]; }
    }
  }
  // An email that belongs to a swapped person gets an address made from that person's stand-in.
  if (/EMAIL/.test(type)) {
    for (const [r, { fake: f, type: t }] of swaps) {
      if (!/PERSON|NAME/.test(t) || !/\s/.test(r)) continue;
      const cand = emailLike(real, r, f);
      if (!cand) continue;
      if (!used.has(cand)) { used.set(cand, real); swaps.set(real, { fake: cand, type }); return cand; }
    }
  }
  const fake = fakeUnique({ type, text: real }, used);
  swaps.set(real, { fake, type });
  return fake;
}
const wholeCell = (v, type) => { if (!v.trim()) return { text: v, marks: [] }; const f = record(v, type); return { text: f, marks: [[0, f.length, type]] }; };
const markHtml = ({ text, marks }) => { let h = '', p = 0; for (const [a, b, t] of marks) { h += esc(text.slice(p, a)) + `<mark class="pii swapped" style="--c:${typeInfo(t).color}">${esc(text.slice(a, b))}</mark>`; p = b; } return h + esc(text.slice(p)); };

async function run() {
  const id = ++runId, src = input.value, t0 = performance.now();
  swaps.clear(); used.clear();
  const trimmed = src.trim();
  const sep = /^[[{]/.test(trimmed) ? null : sniffTable(src);
  if (sep) delim = sep;
  kind = /^[[{]/.test(trimmed) ? 'json' : sep ? 'csv' : 'text';
  $('kind').textContent = kind === 'csv' ? { ',': 'CSV', '\t': 'TSV', ';': 'CSV (;)', '|': 'CSV (|)' }[delim] : { json: 'JSON', text: 'Text' }[kind];
  try {
    if (!trimmed) { output = ''; outBox.innerHTML = ''; }
    else if (kind === 'csv') await doCsv(src);
    else if (kind === 'json') await doJson(src);
    else { const [r] = await swapTexts([src]); output = r.text; outBox.innerHTML = `<div class="log-out" style="white-space:pre-wrap">${markHtml(r)}</div>`; }
  } catch (e) { outBox.innerHTML = `<p class="small-note" style="padding:16px">Couldn't read that as ${kind.toUpperCase()}: ${esc(e.message)}</p>`; return; }
  if (id !== runId) return;
  $('timing').textContent = trimmed ? `${swaps.size} value${swaps.size === 1 ? '' : 's'} swapped in ${Math.round(performance.now() - t0)} ms, on your device` : ' ';
  $('map-count').textContent = swaps.size;
  $('mapping').innerHTML = [...swaps].map(([r, { fake, type }]) => `<li><s>${esc(r)}</s> → <b>${esc(fake)}</b><span class="chip">${esc(typeInfo(type).name)}</span></li>`).join('');
}

async function doCsv(src) {
  const rows = parseCsv(src.replace(/\n+$/, '')); const head = rows[0] || [];
  const hints = head.map((h, j) => (overrides.has(h) ? overrides.get(h) : hintFor(h)) || null), body = rows.slice(1);
  const free = []; const where = [];
  body.forEach((r, i) => r.forEach((v, j) => { if (!hints[j] && v.trim()) { free.push(v); where.push([i, j]); } }));
  const cellFor = (v, j) => hints[j] === 'KEEP' ? { text: v, marks: [] } : wholeCell(v, hints[j]);
  const swapped = await swapTexts(free);
  const cells = body.map((r) => r.map((v, j) => hints[j] ? cellFor(v, j) : { text: v, marks: [] }));
  where.forEach(([i, j], k) => { cells[i][j] = swapped[k]; });
  // Make a row's fake email match its fake name, so the row reads like one person.
  const nameCol = hints.indexOf('PERSON'), mailCol = hints.indexOf('EMAIL');
  if (nameCol >= 0 && mailCol >= 0) cells.forEach((r, i) => {
    const real = body[i][mailCol], name = r[nameCol].text;
    if (!real?.trim() || !name.trim()) return;
    const fake = `${name.toLowerCase().replace(/[^a-z ]/g, '').trim().replace(/\s+/g, '.')}@example.com`;
    if (used.has(fake) && used.get(fake) !== real) return;   // two people with one email would be wrong; keep the unique one
    used.set(fake, real);
    swaps.set(real, { fake, type: 'EMAIL' });
    r[mailCol] = { text: fake, marks: [[0, fake.length, 'EMAIL']] };
  });
  output = [head.map(csvCell).join(delim), ...cells.map((r) => r.map((c) => csvCell(c.text)).join(delim))].join('\n') + '\n';
  outBox.innerHTML = `<table class="ctable"><thead><tr>${head.map((h, j) => `<th>${esc(h)}<select class="col-type" data-col="${esc(h)}" aria-label="What's in ${esc(h)}">${COL_TYPES.map(([v, n]) => `<option value="${v}"${(hints[j] || '') === v ? ' selected' : ''}>${n}</option>`).join('')}</select></th>`).join('')}</tr></thead><tbody>${cells.slice(0, 300).map((r) => `<tr>${r.map((c) => `<td>${markHtml(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  $('in-count').textContent = `${body.length} row${body.length === 1 ? '' : 's'}`;
}

async function doJson(src) {
  const data = JSON.parse(src); const free = [], refs = [];
  const walk = (x, key, set) => {
    if (Array.isArray(x)) x.forEach((v, i) => walk(v, key, (nv) => { x[i] = nv; }));
    else if (x && typeof x === 'object') Object.keys(x).forEach((k) => walk(x[k], k, (nv) => { x[k] = nv; }));
    else if (typeof x === 'string') { const h = hintFor(key); if (h) set(wholeCell(x, h).text); else { free.push(x); refs.push(set); } }
  };
  walk(data, '', () => {});
  (await swapTexts(free)).forEach((r, i) => refs[i](r.text));
  output = JSON.stringify(data, null, 2) + '\n';
  // Highlight the fakes in the pretty-printed result.
  let html = esc(output);
  for (const { fake, type } of new Map([...swaps].map(([, v]) => [v.fake, v])).values()) {
    html = html.split(esc(fake)).join(`<mark class="pii swapped" style="--c:${typeInfo(type).color}">${esc(fake)}</mark>`);
  }
  outBox.innerHTML = `<div class="log-out">${html}</div>`;
  $('in-count').textContent = '';
}

let timer, fileName = 'test-data';
const schedule = (ms = 300) => { clearTimeout(timer); timer = setTimeout(run, ms); };
input.addEventListener('input', () => schedule());
document.querySelectorAll('[data-sample]').forEach((b) => b.addEventListener('click', () => { input.value = SAMPLES[+b.dataset.sample]; fileName = 'test-data'; run(); }));
document.querySelectorAll('[data-engine]').forEach((b) => b.addEventListener('click', () => {
  engine = b.dataset.engine;
  document.querySelectorAll('[data-engine]').forEach((x) => x.setAttribute('aria-pressed', x === b));
  run();
}));
$('file-in').addEventListener('change', async (e) => { const f = e.target.files[0]; if (!f) return; input.value = await readText(f); fileName = f.name.replace(/\.[^.]+$/, '') + '.fake'; run(); });
$('copy-out').addEventListener('click', (e) => copy(e.target, () => output));
outBox.addEventListener('change', (e) => { const sel = e.target.closest('.col-type'); if (!sel) return; overrides.set(sel.dataset.col, sel.value); run(); });
// Same seed, same fakes (good for repeatable test data); Shuffle picks a new set.
const seedIn = $('seed');
const applySeed = () => { setFakeSeed(seedIn.value.trim()); run(); };
seedIn.addEventListener('change', applySeed);
$('shuffle').addEventListener('click', () => { seedIn.value = Math.random().toString(36).slice(2, 8); applySeed(); });
$('download').addEventListener('click', () => download(`${fileName}.${kind === 'text' ? 'txt' : kind === 'csv' && delim === '\t' ? 'tsv' : kind}`, output));

input.value = SAMPLES[0];
run();
loadModel($('status'), { onReady: () => { ready = true; run(); } });
