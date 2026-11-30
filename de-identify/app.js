// De-Identifier page: de-identify a file with a locked key, or re-identify one.
// The work happens in core.js; this file is the page around it.
import { detect, fakeFor as engineFake, setFakeSeed, setRules, typeInfo, esc } from '../engine.js?v=pt4';
import { rulesPanelHTML, mountRules } from '../rules-ui.js?v=pt4';
import { $, loadModel, download } from '../ui.js?v=pt4';
import { docText } from '../leak-scanner/office.js?v=pt3';
import { deidentify, reidentify, lockKey, unlockKey, makePassphrase, writeZip, fileText, OFFICE_RE, PDF_RE, TEXT_RE } from './core.js?v=d1';

const fakeFor = (s, seed) => { setFakeSeed(seed); try { return engineFake(s); } finally { setFakeSeed(''); } };
const pdfText = async (bytes) => (await docText('x.pdf', bytes)).split('\n\f\n');
const enc = (s) => new TextEncoder().encode(s);

let engine = 'model', style = 'token', ready = false, current = null, result = null, runId = 0;

// ---------------------------------------------------------------- samples (all fictional)
const SAMPLE_CSV = `visit_id,patient,dob,phone,email,clinician,notes
V-1001,Maria Lopez,1984-03-12,312-555-0147,maria.lopez@example.com,Dr. Tom Baker,"Maria reports knee pain since March; follow-up in 2 weeks"
V-1002,Priya Raman,1990-07-28,(415) 555-0133,priya.raman88@example.net,Dr. Tom Baker,"Annual check. Priya asked for records sent to priya.raman88@example.net"
V-1003,Maria Lopez,1984-03-12,312-555-0147,maria.lopez@example.com,Dr. Ana Ruiz,"Second visit; Lopez says pain is better"
V-1004,James Carter,1975-11-02,646-555-0190,jcarter@example.org,Dr. Ana Ruiz,"Card on file 4111 1111 1111 1111; SSN 123-45-6789 verified"
`;
const SAMPLE_TXT = `Ticket #4821 (fictional)
From: Dana Whitfield <dana@whitfield.example>
Phone: +1 312-555-0172

Hi, I'm Dana Whitfield. My order to 88 Harbor Road, Springfield never arrived.
Please refund the card ending 4111 1111 1111 1111. Dana

Agent note: called Dana back on +1 312-555-0172, refund issued. IP at signup 73.12.8.201.
`;
async function sampleDocx() {
  const p = (t, bold) => `<w:p><w:r>${bold ? '<w:rPr><w:b/></w:rPr>' : ''}<w:t xml:space="preserve">${t}</w:t></w:r></w:p>`;
  const body = [
    p('Referral letter (fictional)', true),
    p('Patient: Maria Lopez, born 12 March 1984'),
    p('Contact: maria.lopez@example.com, 312-555-0147'),
    p('Dear Dr. Ana Ruiz,'),
    p('I am referring Maria Lopez for an orthopedic consult. Ms. Lopez has had knee pain since March. Her insurance member ID is MBR-55102938.'),
    p('Kind regards, Dr. Tom Baker'),
  ].join('');
  return writeZip([
    { name: '[Content_Types].xml', data: enc('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>') },
    { name: '_rels/.rels', data: enc('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>') },
    { name: 'docProps/core.xml', data: enc('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Referral</dc:title><dc:creator>Tom Baker</dc:creator><cp:lastModifiedBy>Tom Baker</cp:lastModifiedBy></cp:coreProperties>') },
    { name: 'word/_rels/document.xml.rels', data: enc('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/></Relationships>') },
    { name: 'word/document.xml', data: enc(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>${body}<w:sectPr><w:footerReference w:type="default" r:id="rId1"/></w:sectPr></w:body></w:document>`) },
    { name: 'word/footer1.xml', data: enc('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:r><w:t>Confidential: about Maria Lopez</w:t></w:r></w:p></w:ftr>') },
  ]);
}
const SAMPLES = {
  csv: async () => ({ name: 'clinic-visits.csv', bytes: enc(SAMPLE_CSV) }),
  txt: async () => ({ name: 'support-ticket.txt', bytes: enc(SAMPLE_TXT) }),
  docx: async () => ({ name: 'referral-letter.docx', bytes: await sampleDocx() }),
};

// ---------------------------------------------------------------- de-identify
const status = $('status');
function startModel() {
  if (engine === 'model' && !ready && !startModel.started) {
    startModel.started = true;
    loadModel(status, { onReady: () => { ready = true; if (current) run(); } }).then((ok) => { if (!ok) startModel.started = false; });
  }
  status.hidden = engine !== 'model';
}

function showError(msg) {
  const el = $('deid-error');
  el.hidden = !msg; el.textContent = msg ? `Not de-identified: ${msg}` : '';
  if (msg) $('result').hidden = true;
}

async function useFile(f) {
  current = f;
  await run();
}

async function run() {
  if (!current) return;
  const id = ++runId;
  showError('');
  $('file-name').textContent = current.name;
  $('file-note').textContent = 'Reading…';
  $('result').hidden = false;
  try {
    const r = await deidentify(current.name, current.bytes, {
      detect: async (t) => (await detect(t, { fast: engine === 'fast' || !ready })).map((s) => ({ start: s.start, end: s.end, text: s.text, type: s.type })),
      style, fakeFor, pdfText,
      onProgress: (f) => { if (id === runId) $('file-note').textContent = `Reading… ${Math.round(f * 100)}%`; },
    });
    if (id !== runId) return;
    result = r;
    render();
  } catch (e) {
    if (id !== runId) return;
    console.warn(e);
    result = null;
    showError(e.message);
  }
}

function render() {
  const r = result, kinds = Object.keys(r.byType);
  const repeats = r.plan.flat().filter((s) => s.repeat).length;
  $('file-note').textContent = `${r.file.kind === 'office' ? 'layout kept, only the words change' : r.file.kind === 'pdf' ? `${r.file.pages} PDF pages, returned as text` : 'text file'} · found with ${engine === 'model' && ready ? 'the AI model and rules' : 'rules only'}`;
  $('s-items').textContent = r.total.toLocaleString();
  $('s-values').textContent = r.entries.length.toLocaleString();
  $('s-types').textContent = kinds.length;
  $('s-repeat').textContent = repeats.toLocaleString();
  const checks = [
    ['ok', 'Round trip checked', 'Putting the values back into this copy gives exactly the original words.'],
    ['ok', 'One value, one stand-in', 'No two different values share a stand-in, and no stand-in already appears in your file.'],
  ];
  if (repeats) checks.push(['ok', `${repeats} repeat${repeats === 1 ? '' : 's'} caught`, 'Places where a found value appears again but the detector missed it were replaced too.']);
  if (Object.keys(r.removedProps).length) checks.push(['ok', 'Author names removed', "The document's author and last-editor names are gone from the copy; the key puts them back."]);
  if (engine === 'fast' || !ready) checks.push(['warn', 'Rules only', 'Names and addresses are found by the AI model, which is off or not loaded yet.']);
  if (/\.xlsx?m?$/i.test(current.name)) checks.push(['warn', 'Excel numbers', 'Text cells are de-identified; numbers stored as numbers (not text) are left as they are.']);
  if (r.file.kind === 'pdf') checks.push(['warn', 'PDF to text', "A PDF's layout can't be rewritten safely here, so the copy is the PDF's text as a .txt file. For a redacted PDF, use the Image Redactor."]);
  if (!r.total) checks.push(['warn', 'Nothing found', 'No personal data was found. Add a rule if something should be replaced.']);
  $('checks').innerHTML = checks.map(([c, h, s]) => `<li class="${c}"><span class="mark">${c === 'ok' ? '✓' : '!'}</span><span><b>${esc(h)}</b><small>${esc(s)}</small></span></li>`).join('');
  $('legend').innerHTML = Object.entries(r.byType).sort((a, b) => b[1] - a[1]).map(([t, n]) => `<span style="--c:${typeInfo(t).color}">${esc(typeInfo(t).name)} <b>${n}</b></span>`).join('');
  renderPreview();
  renderMap();
  syncPass();
  $('dl-file').disabled = false;
}

function renderPreview() {
  const r = result, LIMIT = 8000;
  let text = r.texts.map((t) => t.join('')).join(r.file.kind === 'office' ? '\n' : '');
  const cut = text.length > LIMIT;
  text = text.slice(0, LIMIT);
  const types = new Map(r.entries.map((e) => [e.standIn, e.type]));
  const keys = [...types.keys()].sort((a, b) => b.length - a.length).map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  let html = '';
  if (keys.length) {
    let pos = 0;
    for (const m of text.matchAll(new RegExp(keys.join('|'), 'g'))) {
      const t = typeInfo(types.get(m[0]));
      html += esc(text.slice(pos, m.index)) + `<mark class="pii swapped" style="--c:${t.color}" title="${esc(t.name)}">${esc(m[0])}</mark>`;
      pos = m.index + m[0].length;
    }
    html += esc(text.slice(pos));
  } else html = esc(text);
  $('preview').innerHTML = html || '<span class="empty">The file has no text.</span>';
  $('preview-note').textContent = cut ? `Showing the first ${LIMIT.toLocaleString()} characters; the download has everything.` : r.file.kind === 'office' ? 'One line per paragraph, cell or text box.' : '';
}

function renderMap() {
  const show = $('show-real').checked, rows = result.entries.slice(0, 400);
  $('map').innerHTML = rows.map((e) => `<tr><td><code>${esc(e.standIn)}</code></td><td>${show ? esc(e.real) : '<span class="hid">••••••</span>'}</td><td><span class="kind" style="--c:${typeInfo(e.type).color}">${esc(typeInfo(e.type).name)}</span></td></tr>`).join('')
    + (result.entries.length > rows.length ? `<tr><td colspan="3" class="muted">and ${result.entries.length - rows.length} more in the key</td></tr>` : '')
    + (!result.entries.length ? '<tr><td colspan="3" class="muted">Nothing to hold.</td></tr>' : '');
}

// ---------------------------------------------------------------- passphrase and downloads
const pass = $('pass'), pass2 = $('pass2');
function passProblem() {
  const p = pass.value;
  if (!p) return 'Choose a passphrase to lock the key.';
  if (p.length < 10) return `Too short: ${p.length} of at least 10 characters.`;
  if (p !== pass2.value) return pass2.value ? "The two don't match yet." : 'Type it again to confirm.';
  return '';
}
function syncPass() {
  const why = passProblem();
  $('pass-hint').textContent = why || 'Ready. Save the passphrase somewhere safe: without it the key can never be opened.';
  $('pass-hint').classList.toggle('good', !why);
  $('dl-key').disabled = !result || !!why;
}
pass.addEventListener('input', syncPass);
pass2.addEventListener('input', syncPass);
$('pass-show').addEventListener('click', () => {
  const show = pass.type === 'password';
  pass.type = pass2.type = show ? 'text' : 'password';
  $('pass-show').textContent = show ? 'Hide' : 'Show';
});
$('pass-make').addEventListener('click', () => {
  pass.value = pass2.value = makePassphrase();
  pass.type = pass2.type = 'text';
  $('pass-show').textContent = 'Hide';
  syncPass();
  $('pass-hint').textContent = 'Made in this tab. Copy it somewhere safe now: it is not saved anywhere, and the key can never be opened without it.';
});
$('dl-file').addEventListener('click', () => result && download(result.outName, new Blob([result.bytes])));
$('dl-key').addEventListener('click', async () => {
  if (!result || passProblem()) return;
  const b = $('dl-key'), was = b.textContent;
  b.disabled = true; b.textContent = 'Locking…';
  try {
    const locked = await lockKey(result.payload, pass.value);
    download(`${current.name.replace(/\.[^.]+$/, '')}.key.json`, locked, 'application/json');
    b.textContent = 'Key downloaded';
  } catch (e) { b.textContent = `Couldn't lock: ${e.message}`; }
  setTimeout(() => { b.textContent = was; b.disabled = !!passProblem(); }, 2500);
});
$('show-real').addEventListener('change', () => result && renderMap());

// ---------------------------------------------------------------- controls
document.querySelectorAll('[data-engine]').forEach((b) => b.addEventListener('click', () => {
  engine = b.dataset.engine;
  document.querySelectorAll('[data-engine]').forEach((x) => x.setAttribute('aria-pressed', x === b));
  startModel();
  run();
}));
document.querySelectorAll('[data-style]').forEach((b) => b.addEventListener('click', () => {
  style = b.dataset.style;
  document.querySelectorAll('[data-style]').forEach((x) => x.setAttribute('aria-pressed', x === b));
  run();
}));
document.querySelectorAll('[data-sample]').forEach((b) => b.addEventListener('click', async () => useFile(await SAMPLES[b.dataset.sample]())));

$('rules-slot').innerHTML = rulesPanelHTML('my-rules');
let rulesTimer;
mountRules(document.getElementById('my-rules'), {
  getText: () => (result ? fileText(result.file) : ''),
  onChange: (_, lines) => { setRules(lines); clearTimeout(rulesTimer); rulesTimer = setTimeout(run, 400); },
});

const ACCEPT = (n) => OFFICE_RE.test(n) || PDF_RE.test(n) || TEXT_RE.test(n) || !/\.[^.]+$/.test(n);
async function readPicked(file) {
  if (!ACCEPT(file.name)) { showError(`${file.name}: this kind of file isn't supported. Try Word, Excel, PowerPoint, PDF, CSV, JSON or text.`); return; }
  if (file.size > 50e6) { showError(`${file.name} is over 50 MB, which is too big to de-identify in a browser tab. scrubpii deidentify handles big files.`); return; }
  await useFile({ name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) });
}
function dropZone(zone, onFile) {
  zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('dropping'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('dropping'));
  zone.addEventListener('drop', (e) => { e.preventDefault(); zone.classList.remove('dropping'); const f = e.dataTransfer.files[0]; if (f) onFile(f); });
}
$('file-in').addEventListener('change', (e) => { const f = e.target.files[0]; if (f) readPicked(f); e.target.value = ''; });
dropZone($('drop'), readPicked);

// ---------------------------------------------------------------- re-identify
let reFile = null, reKey = null;
function syncReid() { $('reid-go').disabled = !(reFile && reKey && $('reid-pass').value); }
async function pickReFile(f) { reFile = { name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) }; $('reid-file-label').textContent = `✓ ${f.name}`; $('drop-r1').classList.add('picked'); syncReid(); }
async function pickReKey(f) { reKey = await f.text(); $('reid-key-label').textContent = `✓ ${f.name}`; $('drop-r2').classList.add('picked'); syncReid(); }
$('reid-file').addEventListener('change', (e) => e.target.files[0] && pickReFile(e.target.files[0]));
$('reid-key').addEventListener('change', (e) => e.target.files[0] && pickReKey(e.target.files[0]));
dropZone($('drop-r1'), pickReFile);
dropZone($('drop-r2'), pickReKey);
$('reid-pass').addEventListener('input', syncReid);
$('reid-pass').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !$('reid-go').disabled) $('reid-go').click(); });
$('reid-go').addEventListener('click', async () => {
  const msg = $('reid-msg'), b = $('reid-go');
  b.disabled = true; msg.className = 'reid-msg'; msg.textContent = 'Opening the key…';
  try {
    const payload = await unlockKey(reKey, $('reid-pass').value);
    const r = await reidentify(reFile.name, reFile.bytes, payload);
    download(r.outName, new Blob([r.bytes]));
    const lines = [`Put ${r.restored.toLocaleString()} value${r.restored === 1 ? '' : 's'} back into ${r.outName}.`];
    if (r.restoredOriginal) lines.push('It is byte for byte the original file.');
    else if (r.matches) lines.push('This is the exact file the key was made for.');
    else lines.push('This file changed after it was de-identified (or is a different file). Every stand-in still in it was put back, and the edits were kept.');
    if (r.missing) lines.push(`${r.missing} stand-in${r.missing === 1 ? '' : 's'} from the key weren't in this file.`);
    msg.classList.add('good'); msg.textContent = lines.join(' ');
  } catch (e) {
    msg.classList.add('bad'); msg.textContent = `Not re-identified: ${e.message}.`;
  }
  syncReid();
});

startModel();
