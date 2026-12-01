// De-Identifier page: de-identify a file with a locked key, or re-identify one.
// The work happens in core.js; this file is the page around it.
import { detect, fakeFor as engineFake, setFakeSeed, setRules, typeInfo, esc } from '../engine.js?v=pt4';
import { rulesPanelHTML, mountRules } from '../rules-ui.js?v=pt4';
import { $, loadModel, download } from '../ui.js?v=pt4';
import { docText } from '../leak-scanner/office.js?v=pt3';
import { scanFile, planAll, build, reidentify, lockKey, unlockKey, makePassphrase, writeZip, fileText, tableOf, OFFICE_RE, PDF_RE, TEXT_RE } from './core.js?v=d4';
import { findRisk } from '../risk-panel.js?v=pt4';
import { STEPS, describe } from '../risk.js?v=pt4';
import { readZip } from '../leak-scanner/zip.js?v=pt3';

const fakeFor = (s, seed) => { setFakeSeed(seed); try { return engineFake(s); } finally { setFakeSeed(''); } };
const pdfText = async (bytes) => (await docText('x.pdf', bytes)).split('\n\f\n');
const enc = (s) => new TextEncoder().encode(s);

let engine = 'model', style = 'token', ready = false, runId = 0, buildId = 0, building = false;
let inputs = [];          // [{ name, bytes }]: the file, or every file of a folder
let scans = [], failed = [], out = null, shown = 0;
let health = null;        // null, or { dates: 'shift' | 'year' }
let fix = {};             // { fileName: { column: step } } from the risk check
const review = { reject: new Set(), add: [] };

// ---------------------------------------------------------------- samples (all fictional)
const SAMPLE_CSV = `visit_id,patient,dob,phone,email,clinician,notes
V-1001,Maria Lopez,1984-03-12,312-555-0147,maria.lopez@example.com,Dr. Tom Baker,"Maria reports knee pain since March; follow-up in 2 weeks"
V-1002,Priya Raman,1990-07-28,(415) 555-0133,priya.raman88@example.net,Dr. Tom Baker,"Annual check. Priya asked for records sent to priya.raman88@example.net"
V-1003,Maria Lopez,1984-03-12,312-555-0147,maria.lopez@example.com,Dr. Ana Ruiz,"Second visit; Lopez says pain is better"
V-1004,James Carter,1932-11-02,646-555-0190,jcarter@example.org,Dr. Ana Ruiz,"Card on file 4111 1111 1111 1111; SSN 123-45-6789 verified, aged 92"
V-1005,Priya Raman,1990-07-28,(415) 555-0133,priya.raman88@example.net,Dr. Ana Ruiz,"Seen 03/02/2024. SSN on file: XXX-XX-6789"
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
const SAMPLE_LABS = `patient,age,sex,zip,collected,test,result
Maria Lopez,40,F,02139,2024-01-05,HbA1c,6.1
Priya Raman,34,F,02139,2024-01-09,HbA1c,5.4
James Carter,92,M,03601,2024-01-11,Lipid panel,212
Maria Lopez,40,F,02139,2024-02-04,HbA1c,5.9
Ana Ruiz,61,F,02141,2024-02-06,Lipid panel,188
`;
const SAMPLES = {
  csv: async () => [{ name: 'clinic-visits.csv', bytes: enc(SAMPLE_CSV) }],
  txt: async () => [{ name: 'support-ticket.txt', bytes: enc(SAMPLE_TXT) }],
  docx: async () => [{ name: 'referral-letter.docx', bytes: await sampleDocx() }],
  folder: async () => [
    { name: 'clinic/visits.csv', bytes: enc(SAMPLE_CSV) },
    { name: 'clinic/labs.csv', bytes: enc(SAMPLE_LABS) },
    { name: 'clinic/letters/referral-letter.docx', bytes: await sampleDocx() },
  ],
};

// ---------------------------------------------------------------- de-identify
const status = $('status');
function startModel() {
  if (engine === 'model' && !ready && !startModel.started) {
    startModel.started = true;
    loadModel(status, { onReady: () => { ready = true; if (inputs.length) runScan(); } }).then((ok) => { if (!ok) startModel.started = false; });
  }
  status.hidden = engine !== 'model';
}

function showError(msg) {
  const el = $('deid-error');
  el.hidden = !msg; el.textContent = msg ? `Not de-identified: ${msg}` : '';
  if (msg) $('result').hidden = true;
}

async function useFiles(list) {
  inputs = list; shown = 0; fix = {};
  review.reject = new Set(); review.add = [];
  await runScan();
}

const detectFn = async (t) => (await detect(t, { fast: engine === 'fast' || !ready })).map((s) => ({ start: s.start, end: s.end, text: s.text, type: s.type }));

// Read and find (again): after a new file, the detector, rules, health mode or a risk fix changes.
async function runScan() {
  if (!inputs.length) return;
  const id = ++runId;
  building = true; $('dl-file').disabled = true; $('dl-key').disabled = true;
  showError('');
  $('result').hidden = false;
  $('file-name').textContent = inputs.length === 1 ? inputs[0].name : `${inputs.length} files`;
  $('file-note').textContent = 'Reading…';
  const got = [], bad = [];
  for (let i = 0; i < inputs.length; i++) {
    const f = inputs[i];
    try {
      got.push(await scanFile(f.name, f.bytes, {
        detect: detectFn, pdfText, health, fix: fix[f.name],
        onProgress: (x) => { if (id === runId) $('file-note').textContent = `Reading${inputs.length > 1 ? ` ${f.name}` : ''}… ${Math.round(((i + x) / inputs.length) * 100)}%`; },
      }));
    } catch (e) { bad.push({ name: f.name, error: e.message }); }
    if (id !== runId) return;
  }
  scans = got; failed = bad;
  if (!scans.length) { out = null; showError(bad.length === 1 ? bad[0].error : `none of the ${bad.length} files could be read (${bad[0].name}: ${bad[0].error})`); return; }
  await runBuild(id);
}

// Stand-ins, date shift and round trip (again): after the stand-in style or the review changes.
// Every build gets its own number, and only the newest may show its result: an older,
// slower build finishing late can't undo a review change made after it started. The
// review and settings are copied when the build starts, and the downloads stay off until
// the newest build is done, so the file and the key always come from the same result.
async function runBuild(id = runId) {
  const b = ++buildId;
  const current = () => id === runId && b === buildId;
  building = true; $('dl-file').disabled = true; $('dl-key').disabled = true;
  try {
    const snapshot = { reject: new Set(review.reject), add: review.add.map((a) => ({ ...a })) };
    const plans = planAll(scans, snapshot);
    const r = await build(scans, plans, { style, fakeFor, health, batch: scans.length > 1 || inputs.length > 1 });
    if (!current()) return;
    out = r; building = false;
    if (shown >= out.results.length) shown = 0;
    render();
  } catch (e) {
    if (!current()) return;
    building = false;
    console.warn(e);
    out = null;
    showError(e.message);
  }
}

const plural = (n, one, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
function render() {
  const rs = out.results, byType = {};
  for (const r of rs) for (const [t, n] of Object.entries(r.byType)) byType[t] = (byType[t] || 0) + n;
  const total = rs.reduce((s, r) => s + r.total, 0), repeats = rs.reduce((s, r) => s + r.plan.flat().filter((x) => x.repeat).length, 0);
  const one = rs.length === 1 && inputs.length === 1, r0 = rs[0];
  const how = `found with ${engine === 'model' && ready ? 'the AI model and rules' : 'rules only'}`;
  $('file-name').textContent = one ? r0.name : `${plural(rs.length, 'file')}${failed.length ? ` (${failed.length} skipped)` : ''}`;
  $('file-note').textContent = one ? `${r0.file.kind === 'office' ? 'layout kept, only the words change' : r0.file.kind === 'pdf' ? `${r0.file.pages} PDF pages, returned as text` : 'text file'} · ${how}` : `one key for all of them · ${how}`;
  $('s-items').textContent = total.toLocaleString();
  $('s-values').textContent = out.entries.length.toLocaleString();
  $('s-types').textContent = Object.keys(byType).length;
  $('s-repeat').textContent = repeats.toLocaleString();
  const checks = [
    ['ok', 'Round trip checked', `Putting the values back into ${one ? 'this copy' : 'each copy'} gives exactly the ${health || Object.keys(fix).length ? 'words, apart from the one-way changes listed here' : 'original words'}.`],
    ['ok', 'One value, one stand-in', `No two different values share a stand-in, and no stand-in already appears in your ${one ? 'file' : 'files'}.${one ? '' : ' The same person gets the same stand-in in every file.'}`],
  ];
  if (byType.SSN) checks.push(['ok', `${plural(byType.SSN, 'Social Security number')} replaced`, 'Dashed, spaced, dotted, 9 digits after "SSN", masked (XXX-XX-1234) and "SSN ending 1234" are all caught, even where the detector misses them.']);
  if (repeats) checks.push(['ok', `${plural(repeats, 'repeat')} caught`, 'Places where a found value appears again but the detector missed it were replaced too.']);
  if (rs.some((r) => Object.keys(r.removedProps).length)) checks.push(['ok', 'Author names removed', "The document's author and last-editor names are gone from the copy; the key puts them back."]);
  if (rs.some((r) => r.file.kind === 'office')) checks.push(['ok', 'Properties, links and file names checked', 'Title, subject, description, keywords and other typed properties, and the addresses of links out of the document (mailto: and web links), are read like the text. A name found in the file is taken out of the output file name too.']);
  const unchecked = { images: 0, embedded: 0, macros: 0, other: 0 };
  for (const r of rs) for (const [k, l] of Object.entries(r.file.unchecked || {})) unchecked[k] += l.length;
  const parts = [[unchecked.images, 'picture'], [unchecked.embedded, 'embedded file'], [unchecked.macros, 'macro or control part'], [unchecked.other, 'custom data part']].filter(([n]) => n).map(([n, w]) => plural(n, w));
  if (parts.length) checks.push(['warn', 'Not checked: ' + parts.join(', '), 'These are copied into the de-identified file as they are, unread. Check them yourself, or remove them, before you share the copy. The Image Redactor can black out text in pictures.']);
  if (health) {
    const c = {}, shifted = rs.reduce((s, r) => s + r.shifted, 0);
    for (const r of rs) for (const [k, n] of Object.entries(r.counts)) c[k] = (c[k] || 0) + n;
    if (health.dates === 'shift') checks.push(['ok', `${plural(shifted, 'date')} shifted`, 'Each person\'s dates move by the same random number of days, so the time between visits stays true. The key moves them back. Shifted dates keep a month and day, which Safe Harbor doesn\'t allow: pick "Year only" for Safe Harbor.']);
    const links = Object.keys(out.payload.health?.aliases || {}).length;
    if (health.dates === 'shift' && links) checks.push(['ok', `${plural(links, 'name')} linked to a patient ID`, 'A table with both an ID and a name column links the two, so a letter or table that only names the person shifts their dates by the same days as the ID. A document\'s dates follow the person it names most: check letters that mention several patients.']);
    else checks.push(['ok', `${plural(c.year || 0, 'date')} cut to the year`, 'Safe Harbor keeps only the year of a date. This is one-way: the key can\'t bring the day back.']);
    if (c.zip) checks.push(['ok', `${plural(c.zip, 'ZIP code')} cut to 3 digits`, 'One-way. The 17 three-digit areas HHS lists as under 20,000 people (2000 Census) become 000.']);
    if (c.age || c.birth90) checks.push(['ok', `${plural((c.age || 0) + (c.birth90 || 0), 'age')} over 89 grouped`, `Ages of 90 or more become 90+, and birth dates, months and years that show one become "${new Date().getUTCFullYear() - 90} or earlier". One-way.`]);
    if (c.monthYear) checks.push(['ok', `${plural(c.monthYear, 'month-and-year date')} cut to the year`, 'One-way.']);
  }
  const gen = rs.reduce((s, r) => s + (r.counts.generalized || 0), 0);
  if (gen) checks.push(['ok', `${plural(gen, 'value')} generalized`, 'From the re-identification check below. One-way: the key can\'t bring the detail back.']);
  if (review.reject.size || review.add.length) checks.push(['ok', 'Your review is applied', `${plural(review.reject.size, 'value')} kept as it is, ${plural(review.add.length, 'value')} you added.`]);
  if (engine === 'fast' || !ready) checks.push(['warn', 'Rules only', 'The rules catch common names, street addresses and dates, but the AI model finds more names and places. It is off or not loaded yet.']);
  const nums = rs.reduce((s, r) => s + (r.file.numbers?.size || 0), 0);
  if (nums) checks.push(['ok', 'Excel numbers checked', `${plural(nums, 'value')} stored as numbers (a phone, SSN, ID or birth date under its column header) de-identified too. They come back as text when re-identified.`]);
  if (rs.some((r) => r.file.kind === 'pdf')) checks.push(['warn', 'PDF to text', "A PDF's layout can't be rewritten safely here, so the copy is the PDF's text as a .txt file. For a redacted PDF, use the Image Redactor."]);
  for (const f of failed) checks.push(['warn', `Skipped ${f.name}`, f.error]);
  if (!total) checks.push(['warn', 'Nothing found', 'No personal data was found. Add a value in the review, or a rule, if something should be replaced.']);
  $('checks').innerHTML = checks.map(([c, h, s]) => `<li class="${c}"><span class="mark">${c === 'ok' ? '✓' : '!'}</span><span><b>${esc(h)}</b><small>${esc(s)}</small></span></li>`).join('');
  $('legend').innerHTML = Object.entries(byType).sort((a, b) => b[1] - a[1]).map(([t, n]) => `<span style="--c:${typeInfo(t).color}">${esc(typeInfo(t).name)} <b>${n}</b></span>`).join('');
  const pick = $('file-pick');
  pick.hidden = rs.length < 2;
  pick.innerHTML = rs.map((r, i) => `<option value="${i}"${i === shown ? ' selected' : ''}>${esc(r.name)} (${r.total})</option>`).join('');
  renderPreview();
  renderReview();
  renderRisk();
  syncPass();
  $('dl-file').disabled = false;
  $('dl-file').textContent = one ? 'Download the de-identified file' : `Download ${plural(rs.length, 'de-identified file')} (.zip)`;
}

function renderPreview() {
  const r = out.results[shown], LIMIT = 8000;
  let text = r.texts.map((t) => t.join('')).join(r.file.kind === 'office' ? '\n' : '');
  const cut = text.length > LIMIT;
  text = text.slice(0, LIMIT);
  const types = new Map(out.entries.map((e) => [e.standIn, e.type]));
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

// ---------------------------------------------------------------- review
// Every value found, once: untick to keep it as it is, or add one the detector missed.
// Each change re-runs the stand-ins only (not the detector), so it is instant.
function reviewRows() {
  const all = planAll(scans, { add: review.add }), rows = new Map();
  for (const plan of all) for (const list of plan) for (const s of list) {
    const row = rows.get(s.text) || { real: s.text, type: s.type, n: 0, added: !!s.added };
    row.n++; rows.set(s.text, row);
  }
  for (const v of review.reject) if (!rows.has(v)) rows.set(v, { real: v, type: '', n: 0 });
  const stand = new Map(out.entries.map((e) => [e.real, e.standIn]));
  return [...rows.values()].map((r) => ({ ...r, standIn: stand.get(r.real) || '', keep: review.reject.has(r.real) })).sort((a, b) => b.n - a.n);
}
function renderReview() {
  const show = $('show-real').checked, rows = reviewRows(), LIMIT = 400;
  $('map').innerHTML = rows.slice(0, LIMIT).map((e, i) => `<tr class="${e.keep ? 'kept' : ''}">
      <td><input type="checkbox" data-i="${i}" ${e.keep ? '' : 'checked'} aria-label="Replace this value"></td>
      <td>${show ? esc(e.real) : '<span class="hid">••••••</span>'}${e.added ? ' <span class="tag-added">added</span>' : ''}</td>
      <td>${e.type ? `<span class="kind" style="--c:${typeInfo(e.type).color}">${esc(typeInfo(e.type).name)}</span>` : ''}</td>
      <td class="num">${e.n}</td>
      <td>${e.keep ? '<span class="muted">kept</span>' : `<code>${esc(e.standIn)}</code>`}</td></tr>`).join('')
    + (rows.length > LIMIT ? `<tr><td colspan="5" class="muted">and ${rows.length - LIMIT} more</td></tr>` : '')
    + (!rows.length ? '<tr><td colspan="5" class="muted">Nothing found yet. Add a value below.</td></tr>' : '');
  $('map').querySelectorAll('input[data-i]').forEach((cb) => cb.addEventListener('change', () => {
    const row = rows[+cb.dataset.i];
    if (cb.checked) review.reject.delete(row.real); else review.reject.add(row.real);
    if (row.added && !cb.checked) { review.add = review.add.filter((a) => a.text !== row.real); review.reject.delete(row.real); }
    runBuild();
  }));
  $('review-count').textContent = `${plural(rows.filter((r) => !r.keep).length, 'value')} replaced${review.reject.size ? `, ${review.reject.size} kept` : ''}`;
}
$('add-go').addEventListener('click', () => {
  const v = $('add-value').value.trim();
  if (!v) return;
  const all = out ? out.results.map((r) => fileText(r.file)).join('\n') : '';
  if (!all.includes(v)) { $('add-hint').textContent = `"${v}" isn't in ${inputs.length > 1 ? 'these files' : 'this file'} (check the spelling and capitals).`; return; }
  review.reject.delete(v);
  review.add = [...review.add.filter((a) => a.text !== v), { text: v, type: $('add-type').value }];
  $('add-value').value = ''; $('add-hint').textContent = `Added: every "${v}" is replaced.`;
  runBuild();
});
$('add-value').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('add-go').click(); });

// ---------------------------------------------------------------- re-identification risk
// For each table: the columns still holding real values (no stand-ins in them) that
// can single a person out together, like age + sex + ZIP. Uses risk.js, the same check
// as Data Map and Fake Data. The fix generalizes those columns, one-way, then runs again.
const riskSteps = {};
function renderRisk() {
  const el = $('risk'), parts = [], stand = new Set(out.entries.map((e) => e.standIn));
  for (const r of out.results) {
    if (r.file.kind !== 'text' || !/\.(csv|tsv)$/i.test(r.name)) continue;
    const table = tableOf(r.file, r.texts);
    const kept = (c) => { const j = table.cols.indexOf(c); return !table.rows.some((row) => [...stand].some((x) => String(row[j]).includes(x))); };
    const risk = findRisk(table, { kept, k: 5 });
    const a = risk.assessment, applied = fix[r.name] || {};
    if (!a && !Object.keys(applied).length) continue;
    const ok = a ? a.atRisk === 0 && !a.leaking : true;
    const example = a?.smallest.find((g) => g.n === 1) || a?.smallest[0];
    const ex = example ? Object.entries(example.values).map(([c, v]) => `${esc(c)} ${esc(v)}`).join(' · ') : '';
    const label = (c, st) => ((STEPS[risk.kinds[c]] || STEPS.other).find(([x]) => x === st) || [, st])[1];
    const s = risk.suggestion;
    parts.push(`<div class="risk-panel ${ok ? 'ok' : 'bad'}">
      <div class="rp-head"><strong>${esc(r.name)}: ${ok ? 'no one stands out' : 'someone could still be picked out'}</strong>${a ? `<span class="rp-k" title="The smallest group of rows that share these values">k = ${a.k}</span>` : ''}</div>
      ${a ? `<p>${risk.qi.map((c) => `<code>${esc(c)}</code>`).join(', ')} ${risk.qi.length === 1 ? 'is' : 'are'} still in the copy${risk.sensitive ? `, next to <code>${esc(risk.sensitive)}</code>` : ''}. ${esc(describe(a))}</p>` : ''}
      ${!ok && example ? `<p>For example, ${example.n === 1 ? 'one row is the only one with' : `only ${example.n} rows have`} ${ex}. Someone who knows those facts about a person can find their row, stand-ins or not.</p>` : ''}
      ${!ok && s?.plan.length ? `<p class="rp-fix">Fix: ${s.plan.map((p) => `<b>${esc(p.column)}</b> to ${esc(p.label)}`).join(', ')}${s.reached ? ' (then every row has 4+ look-alikes)' : ''}. One-way: the key won't bring the detail back.
        <button type="button" class="ghost-btn small" data-fix="${esc(r.name)}">Apply before download</button></p>` : ''}
      ${Object.keys(applied).length ? `<p class="small-note">Generalized: ${Object.entries(applied).map(([c, st]) => `${esc(c)} → ${esc(label(c, st))}`).join(', ')}. <button type="button" class="link-btn" data-unfix="${esc(r.name)}">Undo</button></p>` : ''}
    </div>`);
    if (s) riskSteps[r.name] = s.steps;
  }
  el.hidden = !parts.length;
  el.innerHTML = parts.join('');
  el.querySelectorAll('[data-fix]').forEach((b) => b.addEventListener('click', () => { const n = b.dataset.fix; fix[n] = { ...(fix[n] || {}), ...riskSteps[n] }; runScan(); }));
  el.querySelectorAll('[data-unfix]').forEach((b) => b.addEventListener('click', () => { delete fix[b.dataset.unfix]; runScan(); }));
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
  $('dl-key').disabled = !out || building || !!why;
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
// Download names come from the de-identified names, so a folder or file named after a
// person doesn't put that name back on the zip or the key.
const batchName = () => (out?.results[0]?.outName.includes('/') ? out.results[0].outName.split('/')[0] : 'files');
const keyBase = () => out.results[0].outName.split('/').pop().replace(/\.deidentified(\.[^.]+)?$/, '');
$('dl-file').addEventListener('click', async () => {
  if (!out || building) return;
  if (out.results.length === 1 && inputs.length === 1) return download(out.results[0].outName, new Blob([out.results[0].bytes]));
  const zip = await writeZip(out.results.map((r) => ({ name: r.outName, data: r.bytes })));
  download(`${batchName()}.deidentified.zip`, new Blob([zip], { type: 'application/zip' }));
});
$('dl-key').addEventListener('click', async () => {
  if (!out || building || passProblem()) return;
  const b = $('dl-key'), was = b.textContent;
  b.disabled = true; b.textContent = 'Locking…';
  try {
    const locked = await lockKey(out.payload, pass.value);
    const name = out.payload.batch ? `${batchName()}.key.json` : `${keyBase()}.key.json`;
    download(name, locked, 'application/json');
    b.textContent = 'Key downloaded';
  } catch (e) { b.textContent = `Couldn't lock: ${e.message}`; }
  setTimeout(() => { b.textContent = was; b.disabled = !!passProblem(); }, 2500);
});
$('show-real').addEventListener('change', () => out && renderReview());
$('file-pick').addEventListener('change', (e) => { shown = +e.target.value; renderPreview(); });

// ---------------------------------------------------------------- controls
const pressed = (sel, b) => document.querySelectorAll(sel).forEach((x) => x.setAttribute('aria-pressed', x === b));
document.querySelectorAll('[data-engine]').forEach((b) => b.addEventListener('click', () => {
  engine = b.dataset.engine; pressed('[data-engine]', b);
  startModel();
  runScan();
}));
document.querySelectorAll('[data-style]').forEach((b) => b.addEventListener('click', () => {
  style = b.dataset.style; pressed('[data-style]', b);
  if (scans.length) runBuild();
}));
document.querySelectorAll('[data-health]').forEach((b) => b.addEventListener('click', () => {
  pressed('[data-health]', b);
  health = b.dataset.health === 'on' ? { dates: document.querySelector('[data-dates][aria-pressed="true"]').dataset.dates } : null;
  $('dates-row').hidden = !health;
  runScan();
}));
document.querySelectorAll('[data-dates]').forEach((b) => b.addEventListener('click', () => {
  pressed('[data-dates]', b);
  if (health) { health = { dates: b.dataset.dates }; runScan(); }
}));
document.querySelectorAll('[data-sample]').forEach((b) => b.addEventListener('click', async () => {
  if (b.dataset.sample === 'folder') {   // the clinic folder shows health mode
    const on = document.querySelector('[data-health="on"]');
    pressed('[data-health]', on); $('dates-row').hidden = false;
    health = { dates: document.querySelector('[data-dates][aria-pressed="true"]').dataset.dates };
  }
  useFiles(await SAMPLES[b.dataset.sample]());
}));

$('rules-slot').innerHTML = rulesPanelHTML('my-rules');
let rulesTimer;
mountRules(document.getElementById('my-rules'), {
  getText: () => (out ? out.results.map((r) => fileText(r.file)).join('\n') : ''),
  onChange: (_, lines) => { setRules(lines); clearTimeout(rulesTimer); rulesTimer = setTimeout(runScan, 400); },
});

const ACCEPT = (n) => OFFICE_RE.test(n) || PDF_RE.test(n) || TEXT_RE.test(n) || !/\.[^.]+$/.test(n.split('/').pop());
const MAX_FILES = 200, MAX_FILE = 50e6, MAX_TOTAL = 200e6;
// Files from a picker, a folder picker or a drop (folders are walked).
async function readPicked(list) {
  const ok = [], skipped = [];
  let size = 0;
  for (const { file, path } of list) {
    const name = path || file.name;
    if (/(^|\/)\./.test(name) || /\.(key\.json)$/i.test(name)) continue;          // hidden files, keys
    if (!ACCEPT(name)) { skipped.push(name); continue; }
    if (file.size > MAX_FILE) { skipped.push(`${name} (over 50 MB)`); continue; }
    if (ok.length >= MAX_FILES || size + file.size > MAX_TOTAL) { skipped.push(`${name} (over the ${MAX_FILES}-file / 200 MB limit for a tab)`); continue; }
    size += file.size;
    ok.push({ name, bytes: new Uint8Array(await file.arrayBuffer()) });
  }
  if (!ok.length) { showError(skipped.length ? `${skipped[0]}: this kind of file isn't supported. Try Word, Excel, PowerPoint, PDF, CSV, JSON or text.` : 'no files there.'); return; }
  ok.sort((a, b) => a.name.localeCompare(b.name));
  await useFiles(ok);
  if (skipped.length) $('checks').insertAdjacentHTML('beforeend', `<li class="warn"><span class="mark">!</span><span><b>Not read: ${skipped.length}</b><small>${esc(skipped.slice(0, 6).join(', '))}${skipped.length > 6 ? '…' : ''}</small></span></li>`);
}
async function walk(entry, prefix = '') {
  if (entry.isFile) return [{ file: await new Promise((res, rej) => entry.file(res, rej)), path: prefix + entry.name }];
  if (!entry.isDirectory) return [];
  const reader = entry.createReader(), all = [];
  for (;;) { const batch = await new Promise((res, rej) => reader.readEntries(res, rej)); if (!batch.length) break; all.push(...batch); }
  return (await Promise.all(all.map((e) => walk(e, `${prefix}${entry.name}/`)))).flat();
}
async function dropped(e) {
  const items = [...(e.dataTransfer.items || [])].map((it) => it.webkitGetAsEntry?.()).filter(Boolean);
  if (items.length) return (await Promise.all(items.map((x) => walk(x)))).flat();
  return [...e.dataTransfer.files].map((file) => ({ file, path: file.name }));
}
function dropZone(zone, onFiles) {
  zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('dropping'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('dropping'));
  zone.addEventListener('drop', async (e) => { e.preventDefault(); zone.classList.remove('dropping'); const l = await dropped(e); if (l.length) onFiles(l); });
}
$('file-in').addEventListener('change', (e) => { const l = [...e.target.files].map((file) => ({ file, path: file.name })); if (l.length) readPicked(l); e.target.value = ''; });
$('folder-in').addEventListener('change', (e) => { const l = [...e.target.files].map((file) => ({ file, path: file.webkitRelativePath || file.name })); if (l.length) readPicked(l); e.target.value = ''; });
$('folder-btn').addEventListener('click', (e) => { e.preventDefault(); $('folder-in').click(); });
dropZone($('drop'), readPicked);

// ---------------------------------------------------------------- re-identify
// One file, several, or the .zip that a folder came back as, with their key.
let reFiles = [], reKey = null;
function syncReid() { $('reid-go').disabled = !(reFiles.length && reKey && $('reid-pass').value); }
async function pickReFiles(list) {
  reFiles = await Promise.all(list.map(async ({ file, path }) => ({ name: path || file.name, bytes: new Uint8Array(await file.arrayBuffer()) })));
  $('reid-file-label').textContent = `✓ ${reFiles.length === 1 ? reFiles[0].name : `${reFiles.length} files`}`;
  $('drop-r1').classList.add('picked'); syncReid();
}
async function pickReKey(list) { const f = list[0].file; reKey = await f.text(); $('reid-key-label').textContent = `✓ ${f.name}`; $('drop-r2').classList.add('picked'); syncReid(); }
$('reid-file').addEventListener('change', (e) => e.target.files.length && pickReFiles([...e.target.files].map((file) => ({ file, path: file.name }))));
$('reid-key').addEventListener('change', (e) => e.target.files[0] && pickReKey([{ file: e.target.files[0] }]));
dropZone($('drop-r1'), pickReFiles);
dropZone($('drop-r2'), pickReKey);
$('reid-pass').addEventListener('input', syncReid);
$('reid-pass').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !$('reid-go').disabled) $('reid-go').click(); });
$('reid-go').addEventListener('click', async () => {
  const msg = $('reid-msg'), b = $('reid-go');
  b.disabled = true; msg.className = 'reid-msg'; msg.textContent = 'Opening the key…';
  try {
    const payload = await unlockKey(reKey, $('reid-pass').value);
    let list = [];
    for (const f of reFiles) {
      if (/\.zip$/i.test(f.name)) for (const e of await readZip(new Blob([f.bytes]))) { if (!e.name.endsWith('/')) list.push({ name: e.name, bytes: await e.bytes() }); }
      else list.push(f);
    }
    const done = [], problems = [];
    let restored = 0, unshifted = 0, changed = 0, exact = 0, unknown = 0, oneWay = 0;
    for (const f of list) {
      try {
        const r = await reidentify(f.name, f.bytes, payload);
        done.push({ name: r.outName, data: r.bytes });
        restored += r.restored; unshifted += r.unshifted;
        if (r.restoredOriginal) exact++; else if (!r.matches) changed++;
        if (r.shiftUnknown) unknown++;
        if (r.oneWay) oneWay++;
      } catch (e) { problems.push(`${f.name}: ${e.message}`); }
    }
    if (!done.length) throw new Error(problems[0] || 'no files');
    if (done.length === 1 && list.length === 1) download(done[0].name.split('/').pop(), new Blob([done[0].data]));
    else download('reidentified.zip', new Blob([await writeZip(done)], { type: 'application/zip' }));
    const lines = [`Put ${plural(restored, 'value')} back into ${done.length === 1 ? done[0].name : plural(done.length, 'file')}.`];
    if (unshifted) lines.push(`Moved ${plural(unshifted, 'shifted date')} back.`);
    if (exact === done.length) lines.push(done.length === 1 ? 'It is byte for byte the original file.' : 'Each is byte for byte its original file.');
    else if (!changed) lines.push(done.length === 1 ? 'This is the exact file the key was made for.' : 'These are the exact files the key was made for.');
    else lines.push(`${changed === done.length ? (done.length === 1 ? 'This file' : 'These files') : plural(changed, 'file')} changed after de-identifying (or ${changed === 1 ? 'is a different file' : 'are different files'}). Every stand-in still there was put back, and the edits were kept.`);
    if (oneWay) lines.push('ZIP codes, ages, years and generalized values cut one-way stay cut.');
    if (unknown) lines.push(`${plural(unknown, 'file')} isn't in this key's list, so its dates were left shifted.`);
    if (problems.length) lines.push(`Not re-identified: ${problems.join('; ')}.`);
    msg.classList.add('good'); msg.textContent = lines.join(' ');
  } catch (e) {
    msg.classList.add('bad'); msg.textContent = `Not re-identified: ${e.message}.`;
  }
  syncReid();
});

startModel();
