// Log Scrubber: clean log text or files in the browser, chunk by chunk.
import { detect, apply, fakeFor, typeInfo, esc } from '../engine.js?v=pt1';
import { $, loadModel, legend, copy, download } from '../ui.js?v=pt1';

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
let engine = 'fast', mode = 'label', ready = false, result = '', runId = 0;

const rep = (s) => mode === 'mask' ? '█'.repeat(s.text.length) : mode === 'fake' ? fakeFor(s) : `[${typeInfo(s.type).name.toUpperCase()}]`;

async function scrub() {
  const id = ++runId, text = input.value, t0 = performance.now();
  const lines = text.split('\n');
  $('in-count').textContent = `${lines.length.toLocaleString()} line${lines.length === 1 ? '' : 's'}`;
  const parts = [], all = [], html = [];
  let touched = 0;
  for (let i = 0; i < lines.length; i += CHUNK) {
    const block = lines.slice(i, i + CHUNK).join('\n');
    const spans = await detect(block, { fast: engine === 'fast' || !ready });
    if (id !== runId) return;
    parts.push(apply(block, spans, mode).text);
    all.push(...spans);
    // count touched lines
    const starts = new Set(); let off = 0, ln = 0, si = 0;
    for (const line of block.split('\n')) { while (si < spans.length && spans[si].start < off + line.length + 1) { starts.add(ln); si++; } off += line.length + 1; ln++; }
    touched += starts.size;
    if (i < PREVIEW_LINES) {
      let h = '', pos = 0;
      for (const s of spans) { const { color } = typeInfo(s.type); h += esc(block.slice(pos, s.start)) + `<mark class="pii swapped" style="--c:${color}">${esc(rep(s))}</mark>`; pos = s.end; }
      html.push(h + esc(block.slice(pos)));
    }
    if (engine === 'model' && i % (CHUNK * 4) === 0) { $('timing').textContent = `Scrubbing… ${Math.min(i + CHUNK, lines.length).toLocaleString()} lines`; await new Promise((r) => setTimeout(r)); }
  }
  result = parts.join('\n');
  const shown = html.join('\n').split('\n').slice(0, PREVIEW_LINES).join('\n');
  out.innerHTML = text.trim() ? shown : '<span class="empty" style="font-family:Inter,system-ui,sans-serif;white-space:normal">Scrubbed lines show up here.</span>';
  $('preview-note').textContent = lines.length > PREVIEW_LINES ? `Showing the first ${PREVIEW_LINES} lines; Download has all of them.` : '';
  $('timing').textContent = text.trim() ? `${lines.length.toLocaleString()} lines in ${Math.round(performance.now() - t0)} ms, on your device` : ' ';
  $('s-lines').textContent = text.trim() ? lines.length.toLocaleString() : 0;
  $('s-items').textContent = all.length.toLocaleString();
  $('s-affected').textContent = touched.toLocaleString();
  $('legend').innerHTML = legend(all);
}

let timer, fileName = 'scrubbed.log';
const schedule = (ms = 150) => { clearTimeout(timer); timer = setTimeout(scrub, ms); };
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

async function openFile(f) {
  if (f.size > 50 * 1024 * 1024) { $('timing').textContent = 'That file is over 50 MB. Use the command line version for big files.'; return; }
  input.value = await f.text();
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
