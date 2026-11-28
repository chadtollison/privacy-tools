// Leak Scanner: read files in the browser, report where personal data lives.
// The report holds types, line numbers and short previews, never the values.
import { detect, typeInfo, esc } from '../engine.js?v=pt2';
import { $, loadModel, legend, download } from '../ui.js?v=pt2';

const SKIP = /\.(png|jpe?g|gif|webp|ico|pdf|zip|gz|tgz|bz2|xz|7z|onnx|bin|pt|safetensors|parquet|so|dll|exe|woff2?|ttf|mp3|mp4|mov|pyc|class|jar|db|sqlite|DS_Store)$/i;
const SKIP_DIR = /(^|\/)(\.git|node_modules|__pycache__|\.venv|venv|dist|build)\//;
const HIGH = new Set(['SSN', 'CREDIT_CARD', 'IBAN', 'API_KEY', 'PASSWORD', 'PRIVATE_KEY', 'PASSPORT', 'DRIVER_LICENSE', 'ID_NUMBER']);
const MAX = 10 * 1024 * 1024;
let engine = 'fast', ready = false, report = null, runId = 0;

const preview = (v) => { v = v.trim(); return v.length <= 4 ? '*'.repeat(v.length) : v[0] + '*'.repeat(v.length - 2) + v[v.length - 1]; };
const riskOf = (counts, total) => !total ? 'none' : Object.keys(counts).some((t) => HIGH.has(t)) ? 'high' : total >= 5 ? 'medium' : 'low';

const DEMO = {
  'acme-app/README.md': '# Acme app\nRun `npm start`. Questions: open an issue.\n',
  'acme-app/src/config.py': 'DEBUG = True\nGOOGLE_KEY = "AIzaSyA1b2C3d4E5f6G7h8I9j0KlMnOpQrStUvW"\nADMIN_EMAIL = "ops@acme.io"\n',
  'acme-app/src/main.py': 'from config import DEBUG\n\ndef main():\n    print("hello")\n',
  'acme-app/exports/customers.csv': 'id,name,email,phone\n1,Ann Lee,ann.lee@example.org,312-555-0147\n2,Bo Chen,bo.chen@example.org,415-555-0198\n3,Cy Park,cy.park@example.org,212-555-0101\n',
  'acme-app/logs/app.log': '09:41:02 INFO login ok ip=73.12.8.201\n09:41:03 INFO charge card=4111 1111 1111 1111\n09:41:05 WARN bounce to=tina.cho@gmail.com\n',
  'acme-app/tests/fixtures.json': '{"user": {"ssn": "123-45-6789", "iban": "DE89 3704 0044 0532 0130 00"}}\n',
  'acme-app/docs/guide.md': 'Deploy with the button on the dashboard.\n',
  'acme-app/db/backup.sql': "INSERT INTO users VALUES (1, 'priya.raman88@gmail.com', '917-555-0133');\nINSERT INTO users VALUES (2, 'daniel.okafor@shopmail.com', '312-555-0142');\n",
  'acme-app/package.json': '{"name": "acme-app", "version": "1.0.0"}\n',
};

async function scanFile(name, text) {
  const counts = {}, samples = [];
  const lines = text.split('\n'); let lineNo = 0;
  for (let i = 0; i < lines.length; i += 120) {
    const block = lines.slice(i, i + 120).join('\n');
    const starts = [0]; for (let k = 0; k < block.length; k++) if (block[k] === '\n') starts.push(k + 1);
    for (const s of await detect(block, { fast: engine === 'fast' || !ready })) {
      counts[s.type] = (counts[s.type] || 0) + 1;
      if (samples.length < 5) {
        let ln = 0; while (ln + 1 < starts.length && starts[ln + 1] <= s.start) ln++;
        samples.push({ type: s.type, line: lineNo + ln + 1, preview: preview(s.text) });
      }
    }
    lineNo += 120;
  }
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  return { path: name, total, counts, samples, risk: riskOf(counts, total) };
}

async function run(entries) {   // entries: [{name, size, text(): Promise<string>}]
  const id = ++runId;
  $('results').hidden = false;
  const files = [], skipped = [];
  const status = $('scan-status');
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    if (SKIP.test(e.name) || SKIP_DIR.test(e.name)) continue;
    if (e.size > MAX) { skipped.push({ path: e.name, why: 'over 10 MB' }); continue; }
    const text = await e.text();
    if (text.slice(0, 8192).includes('\u0000')) continue;
    files.push(await scanFile(e.name, text));
    if (id !== runId) return;
    if (i % 10 === 0) { status.textContent = `Scanning… ${i + 1} of ${entries.length}`; render(files, skipped, false); await new Promise((r) => setTimeout(r)); }
  }
  status.textContent = `Done. ${skipped.length ? `${skipped.length} large file(s) skipped.` : ''}`;
  render(files, skipped, true);
}

function render(files, skipped, done) {
  const order = { high: 0, medium: 1, low: 2, none: 3 };
  files.sort((a, b) => order[a.risk] - order[b.risk] || b.total - a.total || a.path.localeCompare(b.path));
  const counts = {}; for (const f of files) for (const [t, n] of Object.entries(f.counts)) counts[t] = (counts[t] || 0) + n;
  const hit = files.filter((f) => f.total);
  report = { tool: 'Leak Scanner (privacy tools)', created: new Date().toISOString(), mode: engine === 'fast' || !ready ? 'rules only' : 'model + rules',
    files_scanned: files.length, files_with_pii: hit.length, total: hit.reduce((a, f) => a + f.total, 0), counts, files, skipped };
  $('s-files').textContent = files.length; $('s-hit').textContent = hit.length; $('s-items').textContent = report.total;
  $('s-high').textContent = files.filter((f) => f.risk === 'high').length;
  $('map').innerHTML = files.map((f) => `<i class="${f.risk}" title="${esc(f.path)}: ${f.total} item(s)"></i>`).join('');
  $('legend').innerHTML = legend(Object.entries(counts).flatMap(([t, n]) => Array(n).fill({ type: t })));
  $('rows').innerHTML = hit.map((f) => `<tr><td><span class="risk ${f.risk}">${f.risk}</span></td><td class="p">${esc(f.path)}<ul>${f.samples.map((s) => `<li>line ${s.line}: ${esc(typeInfo(s.type).name)} <code>${esc(s.preview)}</code></li>`).join('')}</ul></td><td>${f.total}</td><td>${Object.entries(f.counts).map(([t, n]) => `<span class="chip">${esc(typeInfo(t).name)} <b>${n}</b></span>`).join('')}</td></tr>`).join('')
    || `<tr><td colspan="4">${done ? 'No personal data found. Nice.' : 'Scanning…'}</td></tr>`;
}

function reportHtml(r) {
  const rows = r.files.filter((f) => f.total).map((f) => `<tr class="${f.risk}"><td><i>${f.risk}</i></td><td><code>${esc(f.path)}</code><ul>${f.samples.map((s) => `<li>line ${s.line}: <code>${esc(s.type)}</code> ${esc(s.preview)}</li>`).join('')}</ul></td><td>${f.total}</td><td>${Object.entries(f.counts).map(([t, n]) => `<span class="c">${esc(t)} <b>${n}</b></span>`).join('')}</td></tr>`).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>PII scan report</title><style>
body{font:15px/1.55 system-ui,sans-serif;margin:0;background:#f6f8fa;color:#14202b}main{max-width:1000px;margin:auto;padding:32px 18px}h1{margin:0 0 4px}.meta{color:#5a6b7b}
.big{display:flex;gap:12px;flex-wrap:wrap;margin:18px 0}.big div{background:#fff;border:1px solid #dde3e9;border-radius:10px;padding:12px 16px}.big b{display:block;font-size:1.6rem}
table{width:100%;border-collapse:collapse;background:#fff;border:1px solid #dde3e9}th,td{text-align:left;padding:10px 12px;border-bottom:1px solid #eef1f4;vertical-align:top}th{font-size:.75rem;text-transform:uppercase;color:#5a6b7b}
td ul{margin:6px 0 0;padding-left:18px;color:#5a6b7b;font-size:.85rem}.c{display:inline-block;border:1px solid #dde3e9;border-radius:99px;padding:1px 9px;margin:2px;font-size:.8rem}
td:first-child i{font-style:normal;font-weight:700;font-size:.75rem;border-radius:6px;padding:2px 8px}tr.high i{background:#ffe1e1;color:#a40000}tr.medium i{background:#fff1d6;color:#8a5a00}tr.low i{background:#e6f6ef;color:#0b6b48}code{word-break:break-all}
</style></head><body><main><h1>PII scan report</h1><p class="meta">${esc(r.created)} · ${esc(r.mode)} · made with Leak Scanner (chadtollison.github.io/privacy-tools). Values are shown only as short previews.</p>
<div class="big"><div><b>${r.total}</b>items found</div><div><b>${r.files_with_pii}</b>files with personal data</div><div><b>${r.files_scanned}</b>files scanned</div></div>
<p>${Object.entries(r.counts).map(([t, n]) => `<span class="c">${esc(t)} <b>${n}</b></span>`).join('')}</p>
<table><thead><tr><th>Risk</th><th>File</th><th>Items</th><th>Types</th></tr></thead><tbody>${rows || '<tr><td colspan="4">No personal data found.</td></tr>'}</tbody></table></main></body></html>`;
}

const fromFiles = (list) => [...list].map((f) => ({ name: f.webkitRelativePath || f.name, size: f.size, text: () => f.text() }));
$('folder-in').addEventListener('change', (e) => run(fromFiles(e.target.files)));
$('files-in').addEventListener('change', (e) => run(fromFiles(e.target.files)));
$('pick-files').addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); $('files-in').click(); });
const drop = $('drop');
drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('dropping'); });
drop.addEventListener('dragleave', () => drop.classList.remove('dropping'));
drop.addEventListener('drop', async (e) => {
  e.preventDefault(); drop.classList.remove('dropping');
  // Walk dropped folders too, where the browser allows it.
  const out = [];
  const walk = (entry, path) => new Promise((res) => {
    if (entry.isFile) entry.file((f) => { out.push({ name: path + f.name, size: f.size, text: () => f.text() }); res(); }, res);
    else if (entry.isDirectory) {
      const reader = entry.createReader(), all = [];
      const more = () => reader.readEntries(async (batch) => { if (!batch.length) { for (const c of all) await walk(c, path + entry.name + '/'); res(); } else { all.push(...batch); more(); } }, res);
      more();
    } else res();
  });
  const items = [...(e.dataTransfer.items || [])].map((i) => i.webkitGetAsEntry?.()).filter(Boolean);
  if (items.length) { for (const it of items) await walk(it, ''); run(out); } else run(fromFiles(e.dataTransfer.files));
});
$('demo').addEventListener('click', () => {
  $('scan').scrollIntoView({ behavior: 'smooth', block: 'start' });
  run(Object.entries(DEMO).map(([name, body]) => ({ name, size: body.length, text: async () => body })));
});
document.querySelectorAll('[data-engine]').forEach((b) => b.addEventListener('click', () => {
  engine = b.dataset.engine;
  document.querySelectorAll('[data-engine]').forEach((x) => x.setAttribute('aria-pressed', x === b));
  $('status').hidden = engine !== 'model';
  if (engine === 'model' && !ready) loadModel($('status'), { onReady: () => { ready = true; } });
}));
const stamp = () => new Date().toISOString().slice(0, 10);
$('dl-html').addEventListener('click', () => report && download(`pii-report-${stamp()}.html`, reportHtml(report), 'text/html'));
$('dl-json').addEventListener('click', () => report && download(`pii-report-${stamp()}.json`, JSON.stringify(report, null, 2), 'application/json'));
$('dl-csv').addEventListener('click', () => {
  if (!report) return;
  const q = (v) => `"${String(v).replace(/"/g, '""')}"`;
  const rows = [['risk', 'file', 'items', 'types', 'lines'].join(',')].concat(report.files.filter((f) => f.total).map((f) =>
    [f.risk, q(f.path), f.total, q(Object.entries(f.counts).map(([t, n]) => `${t} ${n}`).join('; ')), q(f.samples.map((s) => s.line).join(' '))].join(',')));
  download(`pii-report-${stamp()}.csv`, rows.join('\n'), 'text/csv');
});
$('status').hidden = true;
