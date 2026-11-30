// Live "Redact me" demo. It uses the same detector as every other tool on this
// site (engine.js): the fine-tuned DistilBERT model (models/pii-distilbert-v5)
// runs in the visitor's browser with transformers.js, and the shared rules check
// it and catch what it misses. No server, and no cost.
import { load, detectAll, setParsedRules, typeInfo, tokName, fakeFor, isReady } from './engine.js?v=pt4';
import { rulesPanelHTML, mountRules } from './rules-ui.js?v=pt4';

const SAMPLES = [
  "Hi team, my name is Sarah Johnson and I can't log in. You can reach me at sarah.johnson@example.com or 415-555-0198. My account was billed to the card 4111 1111 1111 1111 last week.",
  "Hi Daniel Okafor, your order #48213 has shipped! We'll text updates to (312) 555-0142. Payment: card 5500 0000 0000 0004. Questions? Reply to daniel.okafor@shopmail.com.",
  "New hire paperwork for Priya Raman: SSN 123-45-6789, personal email priya.raman88@gmail.com, cell 917-555-0133. Her laptop checked in from 192.168.4.27. Note: the test card 1234 5678 9012 3456 on file should be ignored.",
  "Hola, soy María García López. Escríbeme a maria.garcia@correo.es o llámame al 612 345 678. Para el reembolso, mi IBAN es ES91 2100 0418 4502 0005 1332 y mi pasaporte es PAA123456.",
];

const $ = (id) => document.getElementById(id);
const input = $('input'), output = $('output'), statusEl = $('status'), statusText = $('status-text'), statusBar = $('status-bar');
const threshold = $('threshold');
let lastSpans = [], runId = 0, view = 'highlight';
// Every find, sure or not, so the page can show the low-confidence ones too.
const classify = (text) => detectAll(text);
// ---------- rendering ----------
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const redactable = (s) => (s.sure || s.score >= +threshold.value) && !(s.check && !s.check.ok);

function render() {
  const text = input.value;
  if (!text.trim()) { output.innerHTML = '<span class="empty">Your highlighted text will appear here.</span>'; }
  else {
    let html = '', pos = 0; const tokens = tokenTable();
    for (const s of lastSpans) {
      const info = typeInfo(s.type), live = redactable(s);
      const tip = `${info.name} · ${s.rule ? 'format rule' : Math.round(s.score * 100) + '% confident'}${s.check ? ' · ' + s.check.msg.replace(/^[✓✗] /, '') : ''}${live ? '' : ' · not redacted'}`;
      html += esc(text.slice(pos, s.start));
      if (live && view === 'redact' && mode !== 'mask') html += `<mark class="pii swap" style="--c:${info.color}" title="${esc(info.name)}: replaced">${esc(replacementFor(s, tokens))}</mark>`;
      else html += `<mark class="pii${live ? '' : ' low'}" style="--c:${info.color}" title="${esc(tip)}">${esc(s.text)}<span class="lbl">${esc(info.name.toUpperCase())}${live ? '' : ' ?'}</span></mark>`;
      pos = s.end;
    }
    html += esc(text.slice(pos));
    output.innerHTML = html;
  }
  output.classList.toggle('redacted', view === 'redact' && mode === 'mask');
  renderTokenKey();

  const live = lastSpans.filter(redactable);
  const byType = {};
  for (const s of live) { const n = typeInfo(s.type).name; byType[n] = (byType[n] || 0) + 1; }
  $('mini').innerHTML = live.length
    ? 'Found: ' + Object.entries(byType).map(([n, c]) => `<b>${c} ${esc(n.toLowerCase())}${c > 1 ? 's' : ''}</b>`).join(', ')
    : (input.value.trim() ? 'Nothing personal found yet' : '');
  $('found-count').textContent = live.length;
  $('found-word').textContent = live.length === 1 ? 'item' : 'items';
  const types = [...new Set(lastSpans.map((s) => s.type))];
  $('legend').innerHTML = types.map((t) => { const i = typeInfo(t); return `<span style="--c:${i.color}">${esc(i.name)}</span>`; }).join('');
  $('entities').innerHTML = lastSpans.length ? lastSpans.map((s) => {
    const i = typeInfo(s.type), pct = Math.round(s.score * 100);
    const check = s.check ? `<span class="check ${s.check.ok ? 'ok' : 'bad'}">${esc(s.check.msg)}</span>` : '';
    const conf = s.rule ? '<span class="conf rule">Rule</span>' : `<span class="conf"><i><b style="width:${pct}%"></b></i>${pct}%</span>`;
    return `<li class="${redactable(s) ? '' : 'low'}" style="--c:${i.color}"><span class="type">${esc(i.name.toUpperCase())}</span><span class="val">${esc(s.text)}${check}</span>${conf}</li>`;
  }).join('') : `<li class="none">${input.value.trim() ? 'No personal data found yet. Try one of the examples.' : 'Type or paste some text, or try one of the examples.'}</li>`;
}

// ---------- redaction modes ----------
// mask: black bar · label: [NAME] · fake: realistic stand-in · token: <NAME_1>, reversible with the key
let mode = 'mask';
function tokenTable() {
  const byValue = new Map(), counts = {};
  for (const s of lastSpans) {
    if (!redactable(s)) continue;
    const key = s.type + '|' + s.text;
    if (byValue.has(key)) continue;
    const name = tokName(s.type);
    counts[name] = (counts[name] || 0) + 1;
    byValue.set(key, `<${name}_${counts[name]}>`);
  }
  return byValue;
}
function replacementFor(s, tokens) {
  if (mode === 'label') return `[${typeInfo(s.type).name.toUpperCase()}]`;
  if (mode === 'fake') return fakeFor(s);
  if (mode === 'token') return tokens.get(s.type + '|' + s.text);
  return '█'.repeat(s.text.length);
}
function redactedText() {
  const text = input.value, tokens = tokenTable(); let out = '', pos = 0;
  for (const s of lastSpans) { if (!redactable(s)) continue; out += text.slice(pos, s.start) + replacementFor(s, tokens); pos = s.end; }
  return out + text.slice(pos);
}
function renderTokenKey() {
  const box = $('token-key'), tokens = tokenTable();
  box.hidden = !(view === 'redact' && mode === 'token' && tokens.size);
  if (box.hidden) return;
  $('token-rows').innerHTML = [...tokens].map(([k, tok]) => `<tr><td><code>${esc(tok)}</code></td><td>${esc(k.slice(k.indexOf('|') + 1))}</td></tr>`).join('');
  restore();
}
function restore() {
  const tokens = tokenTable(), back = new Map([...tokens].map(([k, tok]) => [tok, k.slice(k.indexOf('|') + 1)]));
  const src = $('restore-in').value;
  $('restore-out').textContent = src ? src.replace(/<[A-Z_]+_\d+>/g, (m) => back.get(m) ?? m) : '';
}

let timer;
function schedule(delay = 250) { clearTimeout(timer); timer = setTimeout(run, delay); }
let busy = false, again = false;
async function run() {
  const count = $('count'); count.textContent = `${input.value.length} / 5000`;
  if (typeof rulesPanel !== 'undefined') rulesPanel.refresh();
  // Until the model is ready (or if it can't load) the format rules and your own rules still run.
  if (!isReady()) { lastSpans = input.value.trim() ? await detectAll(input.value, { fast: true }) : []; render(); return; }
  // One model call at a time; if text changed meanwhile, run once more after.
  if (busy) { again = true; return; }
  busy = true;
  try { await analyze(); } finally { busy = false; }
  if (again) { again = false; run(); }
}
async function analyze() {
  const id = ++runId, text = input.value, t0 = performance.now();
  try {
    const spans = text.trim() ? await classify(text) : [];
    if (id !== runId) return; // a newer edit is already running
    lastSpans = spans;
    $('timing').textContent = text.trim() ? `Analyzed in ${Math.round(performance.now() - t0)} ms on your device` : ' ';
  } catch (e) { console.error(e); $('timing').textContent = 'Something went wrong analyzing that text.'; }
  render();
}

// ---------- files: CSV, PDF and long text, all in the browser ----------
const MAX_FILE = 15 * 1024 * 1024;
const loadScript = (src) => new Promise((ok, fail) => {
  const el = document.createElement('script'); el.src = src; el.onload = ok; el.onerror = () => fail(new Error('Could not load ' + src));
  document.head.appendChild(el);
});
const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
const JSPDF = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';

function fileStatus(msg) { $('file-status').textContent = msg; }
function download(name, blob) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
const baseName = (n) => n.replace(/\.[^.]+$/, '');

// Replace the redactable spans of `text`, sharing one token table across a file.
function applyRedaction(text, spans, tokens, counts) {
  let out = '', pos = 0;
  for (const s of spans) {
    if (!redactable(s)) continue;
    const key = s.type + '|' + s.text;
    if (mode === 'token' && !tokens.has(key)) {
      const name = tokName(s.type);
      counts[name] = (counts[name] || 0) + 1; tokens.set(key, `<${name}_${counts[name]}>`);
    }
    out += text.slice(pos, s.start) + replacementFor(s, tokens); pos = s.end;
  }
  return out + text.slice(pos);
}

function parseCsv(src) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (q) { if (c === '"') { if (src[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && src[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
const csvCell = (v) => (/[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v);

async function redactCsv(file) {
  const rows = parseCsv(await file.text());
  if (!rows.length) throw new Error('That CSV looks empty.');
  const [header, ...body] = rows;
  // One cell per line, so entities never run across cells; the model reads them in big batches.
  const cells = []; body.forEach((r, ri) => r.forEach((v, ci) => { if (v.trim()) cells.push({ ri, ci, v: v.replace(/[\r\n]+/g, ' ') }); }));
  const out = body.map((r) => r.slice());
  const tokens = new Map(), counts = {}; let found = 0;
  const CHUNK = 300;
  for (let i = 0; i < cells.length; i += CHUNK) {
    fileStatus(`Checking cells ${i + 1} to ${Math.min(i + CHUNK, cells.length)} of ${cells.length}…`);
    const part = cells.slice(i, i + CHUNK), text = part.map((c) => c.v).join('\n');
    const spans = await classify(text);
    let off = 0;
    for (const c of part) {
      const end = off + c.v.length;
      const mine = spans.filter((s) => s.start >= off && s.end <= end).map((s) => ({ ...s, start: s.start - off, end: s.end - off }));
      found += mine.filter(redactable).length;
      out[c.ri][c.ci] = applyRedaction(c.v, mine, tokens, counts);
      off = end + 1;
    }
  }
  const csv = [header, ...out].map((r) => r.map(csvCell).join(',')).join('\r\n');
  const preview = [header, ...out.slice(0, 15)];
  $('file-preview').innerHTML = `<div class="csv-wrap"><table class="csv">${preview.map((r, i) => `<tr>${r.map((v) => `<${i ? 'td' : 'th'}>${esc(v)}</${i ? 'td' : 'th'}>`).join('')}</tr>`).join('')}</table></div>`
    + (out.length > 15 ? `<p class="file-note">Showing the first 15 of ${out.length} rows. The download has them all.</p>` : '');
  return { found, blob: new Blob([csv], { type: 'text/csv' }), name: baseName(file.name) + '-redacted.csv', tokens };
}

async function redactPdf(file) {
  fileStatus('Loading the PDF reader…');
  if (!window.pdfjsLib) await loadScript(PDFJS + 'pdf.min.js');
  pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js';
  const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
  const pages = []; let found = 0;
  $('file-preview').innerHTML = '<div class="pdf-pages" id="pdf-pages"></div>';
  for (let n = 1; n <= pdf.numPages; n++) {
    fileStatus(`Reading page ${n} of ${pdf.numPages}…`);
    const page = await pdf.getPage(n), viewport = page.getViewport({ scale: 2 });
    const canvas = document.createElement('canvas'); canvas.width = viewport.width; canvas.height = viewport.height;
    const ctx = canvas.getContext('2d');
    await page.render({ canvasContext: ctx, viewport }).promise;
    // Rebuild the page text and remember where each text piece sits.
    const tc = await page.getTextContent();
    const items = tc.items.filter((it) => it.str !== undefined);
    // Measure with the PDF's own font family so boxes land on the right characters.
    const meas = document.createElement('canvas').getContext('2d');
    const widthOf = (it, str) => { meas.font = `100px ${(tc.styles[it.fontName] || {}).fontFamily || 'sans-serif'}`; return meas.measureText(str).width; };
    let text = ''; const ranges = [];
    for (const it of items) { ranges.push([text.length, text.length + it.str.length, it]); text += it.str + (it.hasEOL ? '\n' : ' '); }
    const spans = text.trim() ? (await classify(text)).filter(redactable) : [];
    found += spans.length;
    ctx.fillStyle = '#000';
    for (const s of spans) {
      for (const [a, b, it] of ranges) {
        if (b <= s.start || a >= s.end || !it.str.length) continue;
        const from = Math.max(s.start, a) - a, to = Math.min(s.end, b) - a;
        const [, , , d, x, y] = it.transform, h = Math.abs(d) || it.height || 10;
        const full = widthOf(it, it.str) || 1, pad = h * 0.3;
        const x1 = x + it.width * (widthOf(it, it.str.slice(0, from)) / full) - pad;
        const x2 = x + it.width * (widthOf(it, it.str.slice(0, to)) / full) + pad;
        const [l, t, r, btm] = viewport.convertToViewportRectangle([x1, y - h * 0.25, x2, y + h * 0.95]);
        ctx.fillRect(Math.min(l, r) - 2, Math.min(t, btm) - 2, Math.abs(r - l) + 4, Math.abs(btm - t) + 4);
      }
    }
    canvas.className = 'pdf-page'; $('pdf-pages').appendChild(canvas);
    pages.push({ canvas, w: viewport.width / 2, h: viewport.height / 2 });
  }
  if (!pages.some((p) => p)) throw new Error('No pages found.');
  fileStatus('Building the redacted PDF…');
  if (!window.jspdf) await loadScript(JSPDF);
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: 'pt', format: [pages[0].w, pages[0].h], orientation: pages[0].w > pages[0].h ? 'l' : 'p' });
  pages.forEach((p, i) => {
    if (i) doc.addPage([p.w, p.h], p.w > p.h ? 'l' : 'p');
    doc.addImage(p.canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, p.w, p.h);
  });
  return { found, blob: doc.output('blob'), name: baseName(file.name) + '-redacted.pdf', pdf: true };
}

async function redactTextFile(file) {
  const text = await file.text();
  fileStatus('Checking the text…');
  const spans = await classify(text);
  const tokens = new Map(), out = applyRedaction(text, spans, tokens, {});
  $('file-preview').innerHTML = `<pre class="txt-preview">${esc(out.slice(0, 3000))}${out.length > 3000 ? '\n…' : ''}</pre>`;
  return { found: spans.filter(redactable).length, blob: new Blob([out], { type: 'text/plain' }), name: baseName(file.name) + '-redacted.txt', tokens };
}

let fileResult = null;
async function handleFile(file) {
  const panel = $('file-panel'); panel.hidden = false; $('file-name').textContent = file.name;
  $('file-download').hidden = true; $('file-preview').innerHTML = ''; fileResult = null;
  panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
  try {
    if (file.size > MAX_FILE) throw new Error('That file is over 15 MB. Try a smaller one.');
    if (!isReady() && !modelFailed) { fileStatus('Waiting for the model to finish loading…'); while (!isReady() && !modelFailed) await new Promise((r) => setTimeout(r, 300)); }
    const ext = file.name.toLowerCase().split('.').pop();
    const t0 = performance.now();
    if (ext === 'csv') fileResult = await redactCsv(file);
    else if (ext === 'pdf') fileResult = await redactPdf(file);
    else if (ext === 'txt' || ext === 'md' || file.type.startsWith('text/')) fileResult = await redactTextFile(file);
    else throw new Error('Please choose a PDF, CSV or text file.');
    const secs = ((performance.now() - t0) / 1000).toFixed(1);
    const how = fileResult.pdf ? 'blacked out (the PDF is rebuilt as images, so hidden text can\'t be copied back out)' : `redacted as “${document.querySelector('[data-mode][aria-checked="true"]').textContent}”`;
    fileStatus(`Found ${fileResult.found} item${fileResult.found === 1 ? '' : 's'} in ${secs} s, ${how}. Nothing left your device.`);
    $('file-download').hidden = false;
  } catch (e) { console.error(e); fileStatus(e.message || 'Something went wrong reading that file.'); }
}

// ---------- wiring ----------
$('file-input').addEventListener('change', (e) => { const f = e.target.files[0]; if (f) handleFile(f); e.target.value = ''; });
$('file-download').addEventListener('click', () => { if (fileResult) download(fileResult.name, fileResult.blob); });
const drop = document.querySelector('.panes');
drop.addEventListener('dragover', (e) => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); drop.classList.add('dropping'); } });
drop.addEventListener('dragleave', () => drop.classList.remove('dropping'));
drop.addEventListener('drop', (e) => { const f = e.dataTransfer.files[0]; drop.classList.remove('dropping'); if (f) { e.preventDefault(); handleFile(f); } });
// ---------- your own rules, in plain English ----------
let userRules = [];
$('my-rules').outerHTML = rulesPanelHTML('my-rules');
$('my-rules').open = true;
const rulesPanel = mountRules($('my-rules'), { getText: () => input.value, onChange: (rules) => { userRules = rules; setParsedRules(rules); schedule(); } });

input.addEventListener('input', () => { $('count').textContent = `${input.value.length} / 5000`; schedule(); });
document.querySelectorAll('[data-sample]').forEach((b) => b.addEventListener('click', () => { input.value = SAMPLES[+b.dataset.sample]; schedule(0); }));
$('clear').addEventListener('click', () => { input.value = ''; input.focus(); schedule(0); });
threshold.addEventListener('input', () => { $('threshold-value').textContent = `${Math.round(threshold.value * 100)}%`; render(); });
const setView = (v) => { view = v; $('view-highlight').setAttribute('aria-pressed', v === 'highlight'); $('view-redact').setAttribute('aria-pressed', v === 'redact'); render(); };
$('view-highlight').addEventListener('click', () => setView('highlight'));
$('view-redact').addEventListener('click', () => setView('redact'));
document.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => {
  mode = b.dataset.mode;
  document.querySelectorAll('[data-mode]').forEach((x) => x.setAttribute('aria-checked', x === b));
  setView('redact');
}));
$('restore-in').addEventListener('input', restore);
$('copy').addEventListener('click', async () => {
  const btn = $('copy');
  try { await navigator.clipboard.writeText(redactedText()); btn.textContent = 'Copied!'; }
  catch { btn.textContent = 'Copy failed'; }
  setTimeout(() => { btn.textContent = 'Copy redacted text'; }, 1600);
});

// "Try me": type an example in so people can watch it get caught live.
let typing = 0;
$('try').addEventListener('click', async () => {
  const me = ++typing, text = SAMPLES[Math.floor(Math.random() * SAMPLES.length)];
  document.querySelector('.panes').scrollIntoView({ behavior: 'smooth', block: 'start' });
  setView('highlight');
  input.value = ''; schedule(0);
  const slow = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  for (let i = 0; i < text.length; i++) {
    if (me !== typing) return;
    input.value = text.slice(0, i + 1); $('count').textContent = `${input.value.length} / 5000`;
    if (/[\s.,]/.test(text[i])) run();
    if (slow) await new Promise((r) => setTimeout(r, 28));
  }
  await run();
  if (me === typing && slow) setTimeout(() => { if (me === typing) setView('redact'); }, 1400);
});
input.addEventListener('focus', () => { typing++; });

// Copy buttons on the "Use it in your own code" snippets.
document.querySelectorAll('.copy-code').forEach((b) => b.addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(b.nextElementSibling.innerText); b.textContent = 'Copied!'; }
  catch { b.textContent = 'Copy failed'; }
  setTimeout(() => { b.textContent = 'Copy'; }, 1500);
}));

input.value = SAMPLES[0];
render();

let modelFailed = false;
load((f, l, t) => {
  statusBar.style.width = `${Math.min(100, f * 100).toFixed(1)}%`;
  statusText.textContent = `Loading the model… ${l.toFixed(0)} of ${t.toFixed(0)} MB (only the first time)`;
}).then(() => {
  statusEl.classList.add('ready');
  statusText.textContent = 'Model ready. Running privately in your browser, so nothing you type is sent anywhere.';
  schedule(0);
}).catch((e) => {
  console.error(e);
  modelFailed = true;
  statusEl.classList.add('error');
  statusText.textContent = "The model couldn't load (offline, blocked, or an older browser), so only the built-in rules are running. They still find names, emails, phones, addresses, SSNs, cards, IDs and dates.";
});

// ---- Head-to-head with Presidio and spaCy (filled in by the benchmark workflow) ----
(async () => {
  try {
    const res = await fetch(new URL('benchmarks/compare.json', import.meta.url), { cache: 'no-cache' });
    if (!res.ok) return;
    const data = await res.json();
    const sets = Object.keys(data.results);
    const systems = Object.keys(data.results[sets[0]]).filter((n) => !/v2/.test(n));
    if (!('covered_90' in data.results[sets[0]][systems[0]])) return;
    const short = (n) => n.replace(/^scrubpii( v3| \d[\d.]*)?$/, 'This model').replace(/ \(.*\)$/, '');
    $('bench-head').innerHTML = `<tr><th>Dataset</th>${systems.map((n) => `<th>${esc(short(n))}</th>`).join('')}</tr>`;
    $('bench-rows').innerHTML = sets.map((ds) => {
      // Strict score: items fully hidden (every character) x share of redacted characters that were personal.
      const sc = (x) => (x && 'covered_90' in x ? x.strict_f1 : undefined);   // exact-coverage runs only
      const r = data.results[ds], best = Math.max(...systems.map((n) => sc(r[n]) ?? 0));
      return `<tr><td>${esc(ds)}</td>${systems.map((n) => r[n] ? `<td>${sc(r[n]) === best ? '<strong>' : ''}${sc(r[n]).toFixed(2)}${sc(r[n]) === best ? '</strong>' : ''}</td>` : '<td class="na">–</td>').join('')}</tr>`;
    }).join('');
    $('bench-lead').innerHTML = `Scored on up to ${data.meta.rows.toLocaleString()} texts from each of ${sets.length} public datasets, next to <a href="https://microsoft.github.io/presidio/" target="_blank" rel="noreferrer">Microsoft Presidio</a> and <a href="https://spacy.io/" target="_blank" rel="noreferrer">spaCy</a> run on the same texts. None of these texts were used in training. The finance set comes from a dataset the model never saw any part of; the medical, ticket and log sets are the separate test split of NVIDIA's Nemotron-PII.`;
    $('bench').hidden = false;
  } catch (e) { /* no results yet */ }
})();
