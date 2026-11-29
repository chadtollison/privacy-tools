// Log Scrubber: clean log text or files in the browser, chunk by chunk.
import { detect, apply, fakeFor, typeInfo, esc, setRules } from '../engine.js?v=pt3';
import { rulesPanelHTML, mountRules } from '../rules-ui.js?v=pt3';
import { $, loadModel, copy, download, readText } from '../ui.js?v=pt3';

const SAMPLES = [
`2026-11-28T09:41:02Z INFO  auth     login ok user=jalvarez email=j.alvarez@northwind.io ip=73.12.8.201
2026-11-28T09:41:03Z INFO  billing  charge ok card=4111 1111 1111 1111 amount=49.00 currency=USD
2026-11-28T09:41:05Z WARN  mail     bounce to=tina.cho@gmail.com reason=mailbox_full
2026-11-28T09:41:07Z ERROR api      401 Unauthorized user=dev.lee@acme.io path=/v1/charges
2026-11-28T09:41:09Z INFO  kyc      verified ssn=123-45-6789 dob=1988-04-12 result=pass
2026-11-28T09:41:12Z INFO  sms      sent to=+1 415-555-0198 template=otp
2026-11-28T09:41:13Z DEBUG payout   iban=DE89 3704 0044 0532 0130 00 status=queued
2026-11-28T09:41:14Z INFO  auth     logout user=jalvarez ip=73.12.8.201
2026-11-28T09:41:15Z INFO  health   ok 12ms`,
`{"ts":"2026-11-28T09:41:02Z","level":"info","msg":"signup","email":"priya.raman88@gmail.com","phone":"917-555-0133"}
{"ts":"2026-11-28T09:41:04Z","level":"error","msg":"payment failed","card":"5500 0000 0000 0004","ip":"192.168.4.27"}
{"ts":"2026-11-28T09:41:06Z","level":"warn","msg":"token in url","url":"https://api.example.com/hook?key=AIzaSyA1b2C3d4E5f6G7h8I9j0KlMnOpQrStUvW"}
{"ts":"2026-11-28T09:41:08Z","level":"info","msg":"profile updated","name":"Priya Raman","ssn":"123-45-6789"}`,
];
const PREVIEW_LINES = 400, CHUNK = 150;

const input = $('log-in'), out = $('log-out');
let engine = 'fast', mode = 'label', ready = false, result = '', runId = 0, onlyChanged = false;
let key = new Map();                 // consistent IDs: <EMAIL_1> -> real value, for the whole log
const skipTypes = new Set();         // types the user chose to keep (e.g. IPs while debugging)

const rep = (s, tok) => mode === 'mask' ? '█'.repeat(s.text.length) : mode === 'fake' ? fakeFor(s) : mode === 'token' ? tok : `[${typeInfo(s.type).name.toUpperCase()}]`;

async function scrub() {
  const id = ++runId, text = input.value, t0 = performance.now();
  const lines = text.split('\n');
  $('in-count').textContent = `${lines.length.toLocaleString()} line${lines.length === 1 ? '' : 's'}`;
  const parts = [], all = [], html = [];
  key = new Map();
  let touched = 0, shownLines = 0;
  for (let i = 0; i < lines.length; i += CHUNK) {
    const block = lines.slice(i, i + CHUNK).join('\n');
    const found = await detect(block, { fast: engine === 'fast' || !ready });
    if (id !== runId) return;
    all.push(...found);
    const spans = found.filter((s) => !skipTypes.has(s.type));
    const done = apply(block, spans, mode === 'token' ? 'token' : mode, key);
    if (mode !== 'token') parts.push(done.text);
    // Rebuild line by line so the preview can mark and filter changed lines.
    const byValue = new Map([...key].map(([t, v]) => [v, t]));
    let si = 0, off = 0;
    const outLines = [];
    let ln = 0;
    for (const line of block.split('\n')) {
      ln++;
      const end = off + line.length;
      let h = '', o = '', pos = off, hit = false;
      while (si < spans.length && spans[si].start < end + 1) {
        const s = spans[si];
        if (s.start < off) { si++; continue; }
        const r = rep(s, byValue.get(s.text)), sEnd = Math.min(s.end, end);
        h += esc(block.slice(pos, s.start)) + `<mark class="pii swapped" style="--c:${typeInfo(s.type).color}" title="${esc(typeInfo(s.type).name)}">${esc(r)}</mark>`;
        o += block.slice(pos, s.start) + r;
        pos = sEnd; hit = true;
        if (s.end > end) break;       // a span over a line break (private key): finish it on this line
        si++;
      }
      h += esc(block.slice(pos, end)); o += block.slice(pos, end);
      if (hit) touched++;
      if (mode === 'token') outLines.push(o);
      if (shownLines < PREVIEW_LINES && (!onlyChanged || hit)) {
        html.push(onlyChanged ? `<span class="ln">${(i + ln).toLocaleString()}</span>${h}` : h);
        shownLines++;
      }
      off = end + 1;
      while (si < spans.length && spans[si].end <= off) si++;
    }
    if (mode === 'token') parts.push(done.text);
    if (engine === 'model' && i % (CHUNK * 4) === 0) { $('timing').textContent = `Scrubbing… ${Math.min(i + CHUNK, lines.length).toLocaleString()} lines`; await new Promise((r) => setTimeout(r)); }
  }
  result = parts.join('\n');
  out.innerHTML = text.trim() ? (html.join('\n') || '<span class="empty" style="font-family:Inter,system-ui,sans-serif;white-space:normal">No line had personal data.</span>') : '<span class="empty" style="font-family:Inter,system-ui,sans-serif;white-space:normal">Scrubbed lines show up here.</span>';
  out.classList.toggle('numbered', onlyChanged);
  $('preview-note').textContent = shownLines >= PREVIEW_LINES ? `Showing the first ${PREVIEW_LINES} lines; Download has all of them.` : '';
  $('timing').textContent = text.trim() ? `${lines.length.toLocaleString()} lines in ${Math.round(performance.now() - t0)} ms, on your device` : ' ';
  $('s-lines').textContent = text.trim() ? lines.length.toLocaleString() : 0;
  $('s-items').textContent = all.filter((s) => !skipTypes.has(s.type)).length.toLocaleString();
  $('s-affected').textContent = touched.toLocaleString();
  $('s-unique').textContent = new Set(all.filter((s) => !skipTypes.has(s.type)).map((s) => s.text)).size.toLocaleString();
  renderTypes(all);
  $('dl-key').hidden = mode !== 'token' || !key.size;
}

// One chip per type found. Click a chip to keep that type in the output.
function renderTypes(all) {
  const counts = {};
  for (const s of all) counts[s.type] = (counts[s.type] || 0) + 1;
  for (const t of skipTypes) counts[t] = counts[t] || 0;
  $('legend').innerHTML = Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([t, n]) => {
    const { name, color } = typeInfo(t), off = skipTypes.has(t);
    return `<button type="button" class="type-chip" data-type="${esc(t)}" aria-pressed="${!off}" style="--c:${color}" title="${off ? 'Kept in the output. Click to hide again.' : 'Hidden. Click to keep these in the output.'}">${esc(name)} <b>${n}</b>${off ? ' · kept' : ''}</button>`;
  }).join('') + (all.length ? '<span class="small-note">Click a type to keep it, for example IPs while you debug.</span>' : '');
}
$('legend').addEventListener('click', (e) => {
  const b = e.target.closest('.type-chip'); if (!b) return;
  const t = b.dataset.type; skipTypes.has(t) ? skipTypes.delete(t) : skipTypes.add(t); scrub();
});

let timer, fileName = 'scrubbed.log';
const schedule = (ms = 150) => { clearTimeout(timer); timer = setTimeout(scrub, ms); };
// Your own rules (shared with Redact me and the other tools in this browser).
input.closest('.panes').insertAdjacentHTML('afterend', rulesPanelHTML('my-rules'));
const rulesPanel = mountRules(document.getElementById('my-rules'), { getText: () => input.value, onChange: (_, lines) => { setRules(lines); schedule(); } });
input.addEventListener('input', () => rulesPanel.refresh());
input.addEventListener('input', () => schedule());
document.querySelectorAll('[data-sample]').forEach((b) => b.addEventListener('click', () => { input.value = SAMPLES[+b.dataset.sample]; fileName = 'scrubbed.log'; scrub(); }));
document.querySelectorAll('[data-engine]').forEach((b) => b.addEventListener('click', () => {
  engine = b.dataset.engine;
  document.querySelectorAll('[data-engine]').forEach((x) => x.setAttribute('aria-pressed', x === b));
  if (engine === 'model' && !ready) loadModel($('status'), { onReady: () => { ready = true; scrub(); } });
  $('status').hidden = engine !== 'model';
  scrub();
}));
document.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => {
  mode = b.dataset.mode;
  document.querySelectorAll('[data-mode]').forEach((x) => x.setAttribute('aria-pressed', x === b));
  scrub();
}));
$('clear').addEventListener('click', () => { input.value = ''; scrub(); input.focus(); });
$('copy-out').addEventListener('click', (e) => copy(e.target, () => result));
$('download').addEventListener('click', () => download(fileName, result));
$('only-changed').addEventListener('change', (e) => { onlyChanged = e.target.checked; scrub(); });
$('dl-key').addEventListener('click', () => download(fileName.replace(/(\.[^.]+)?$/, '.key.json'), JSON.stringify(Object.fromEntries(key), null, 2), 'application/json'));

async function openFile(f) {
  if (f.size > 50 * 1024 * 1024) { $('timing').textContent = 'That file is over 50 MB. Use the command line version for big files.'; return; }
  input.value = await readText(f);
  fileName = f.name.replace(/(\.[^.]+)?$/, '.scrubbed$1');
  scrub();
}
$('file-in').addEventListener('change', (e) => e.target.files[0] && openFile(e.target.files[0]));
const pane = input.closest('.pane');
pane.addEventListener('dragover', (e) => { e.preventDefault(); pane.classList.add('dropping'); });
pane.addEventListener('dragleave', () => pane.classList.remove('dropping'));
pane.addEventListener('drop', (e) => { e.preventDefault(); pane.classList.remove('dropping'); const f = e.dataTransfer.files[0]; if (f) openFile(f); });

$('status').hidden = true;
input.value = SAMPLES[0];
scrub();
