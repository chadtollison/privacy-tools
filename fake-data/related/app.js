// Related-files workspace: the page. The logic lives in core.js.
import { detect, typeInfo, esc } from '../../engine.js?v=pt4';
import { $, loadModel, download } from '../../ui.js?v=pt4';
import { parseCsv, toCsv, guessRole, suggestRelations, transform, validate, blockingFailures, zip, entityResolver, ROLES } from './core.js?v=r2';
import { SAMPLES } from './samples.js?v=r1';
import { generalize } from '../../risk.js?v=pt4';
import { renderRiskPanel } from '../../risk-panel.js?v=pt4';

// Generalization steps from the re-identification check: "table\u0000column" -> step.
let generalized = {};

let tables = [];          // [{ name, file, cols, rows, delim }]
let roles = {};           // table -> col -> role
let relations = [];       // [{ from: [t, c], to: [t, c], auto }]
let removed = new Set();  // auto links the user turned off, "t.c>t.c"
let engine = 'model', ready = false, ids = 'keep', shift = 'off', root = '', active = 0, result = null, runId = 0;

let delimChoice = 'auto';  // or ',', '\t', ';', '|'
// ?drill=merged-ids: after re-keying, two customer IDs are forced onto one new ID (the
// bug an earlier version had), so you can watch the checks catch it and block the download.
const drill = new URLSearchParams(location.search).get('drill') === 'merged-ids' ? 'merged-ids' : '';
if (drill) { ids = 'rekey'; $('drill-banner').hidden = false; }

const status = $('status');
loadModel(status, { onReady: () => { ready = true; schedule(0); } });

// ---------- loading files ----------
const MAX_BYTES = 15 * 1024 * 1024, MAX_ROWS = 50000;
function addTable(fileName, text) {
  const t = parseCsv(text, { delim: delimChoice === 'auto' ? undefined : delimChoice });
  if (!t.cols.length) throw new Error('no header row');
  if (t.rows.length > MAX_ROWS) throw new Error(`${t.rows.length.toLocaleString()} rows; this page handles up to ${MAX_ROWS.toLocaleString()} (the Python package handles any size)`);
  let name = fileName.replace(/\.[^.]+$/, '').replace(/[^\w-]+/g, '_').replace(/^_+|_+$/g, '') || 'file';
  const base = name; let n = 2;
  while (tables.some((x) => x.name === name)) name = `${base}_${n++}`;
  tables.push({ name, file: fileName, src: text, ...t });
  roles[name] = Object.fromEntries(t.cols.map((c, j) => [c, guessRole(c, t.rows.map((r) => r[j]))]));
  return t;
}
function relink() {
  const key = (r) => `${r.from.join('.')}>${r.to.join('.')}`;
  const manual = relations.filter((r) => !r.auto && tables.some((t) => t.name === r.from[0]) && tables.some((t) => t.name === r.to[0]));
  relations = [...suggestRelations(tables, roles).filter((r) => !removed.has(key(r)) && !manual.some((m) => key(m) === key(r))), ...manual];
  pickRoot();
}
// The table the others point at, and that points at nothing, is whose dates move together.
function pickRoot() {
  const score = (n) => relations.filter((r) => r.to[0] === n).length - 10 * relations.filter((r) => r.from[0] === n).length;
  const names = tables.map((t) => t.name);
  if (!names.includes(root)) root = names.sort((a, b) => score(b) - score(a))[0] || '';
  $('root').innerHTML = tables.map((t) => `<option value="${esc(t.name)}"${t.name === root ? ' selected' : ''}>${esc(t.name)}</option>`).join('');
  const word = root.replace(/_/g, ' ').replace(/s$/, '') || 'record';
  $('root-word').textContent = $('trace-word').textContent = word;
}
async function readFiles(list) {
  const msgs = [];
  for (const f of list) {
    try {
      if (f.size > MAX_BYTES) throw new Error('over 15 MB');
      if (!/\.(csv|tsv|txt)$/i.test(f.name) && f.type && !/csv|text/.test(f.type)) throw new Error('not a CSV file');
      const t = addTable(f.name, await f.text());
      if (t.ragged) msgs.push(`${f.name}: ${t.ragged} row${t.ragged === 1 ? '' : 's'} had a different number of cells than the header; padded or trimmed.`);
    } catch (e) { msgs.push(`Couldn't read ${f.name}: ${e.message || e}`); }
  }
  $('file-msg').textContent = msgs.join(' ');
  relink(); active = Math.min(active, Math.max(0, tables.length - 1)); renderAll(); schedule(0);
}
// Read every open file again with the delimiter picked by hand (or sniffed again).
$('delim').addEventListener('change', (e) => {
  delimChoice = e.target.value;
  const files = tables.map((t) => [t.file, t.src]);
  tables = []; roles = {}; relations = []; root = '';
  const msgs = [];
  for (const [f, src] of files) { try { const t = addTable(f, src); if (t.ragged) msgs.push(`${f}: ${t.ragged} row${t.ragged === 1 ? '' : 's'} had a different number of cells than the header.`); } catch (err) { msgs.push(`Couldn't read ${f}: ${err.message || err}`); } }
  $('file-msg').textContent = msgs.join(' ');
  relink(); active = Math.min(active, Math.max(0, tables.length - 1)); renderAll(); schedule(0);
});
function loadSample() {
  tables = []; roles = {}; relations = []; removed.clear(); root = '';
  for (const [n, s] of Object.entries(SAMPLES)) addTable(n, s);
  $('file-msg').textContent = '';
  relink(); active = 0; renderAll(); schedule(0);
}
$('file-in').addEventListener('change', (e) => { const fs = [...e.target.files]; e.target.value = ''; if (fs.length) { if (tables.every((t) => SAMPLES[t.file])) { tables = []; roles = {}; relations = []; removed.clear(); root = ''; } readFiles(fs); } });
$('load-sample').addEventListener('click', loadSample);
const drop = $('drop');
['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); drop.classList.add('over'); } }));
['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, () => drop.classList.remove('over')));
drop.addEventListener('drop', (e) => { const fs = [...(e.dataTransfer?.files || [])]; if (!fs.length) return; e.preventDefault(); if (tables.every((t) => SAMPLES[t.file])) { tables = []; roles = {}; relations = []; removed.clear(); root = ''; } readFiles(fs); });
$('file-chips').addEventListener('click', (e) => {
  const b = e.target.closest('[data-remove]'); if (!b) return;
  const name = b.dataset.remove;
  tables = tables.filter((t) => t.name !== name); delete roles[name];
  relations = relations.filter((r) => r.from[0] !== name && r.to[0] !== name);
  relink(); active = 0; renderAll(); schedule(0);
});

// ---------- rendering the schema ----------
const roleName = (r) => (ROLES.find(([v]) => v === r) || [r, r])[1];
const roleColor = (r) => (/^[A-Z]/.test(r) ? typeInfo(r).color : r === 'id' ? '#9fb3c8' : r === 'date' ? '#e6e36a' : r === 'text' ? '#b79cff' : '#55677a');
function renderAll() { renderFiles(); renderSchema(); renderRelations(); }
function renderFiles() {
  $('file-chips').innerHTML = tables.length ? tables.map((t) => `<span class="fchip"><b>${esc(t.file)}</b><small>${t.rows.length.toLocaleString()} rows · ${t.cols.length} columns</small><button type="button" data-remove="${esc(t.name)}" aria-label="Remove ${esc(t.file)}">✕</button></span>`).join('') : '<span class="small-note">No files yet.</span>';
}
function renderSchema() {
  const linked = new Set(relations.flatMap((r) => [r.from.join('\u0000'), r.to.join('\u0000')]));
  $('schema').innerHTML = tables.map((t) => `<div class="tcard2" data-t="${esc(t.name)}"><div class="tname">${esc(t.name)}<small>${t.rows.length.toLocaleString()} rows</small></div>
    ${t.cols.map((c, j) => {
      const r = roles[t.name][c], sample = t.rows.find((x) => x[j]?.trim())?.[j] || '';
      const parentRole = relations.find((x) => x.from[0] === t.name && x.from[1] === c);
      return `<div class="col${linked.has(`${t.name}\u0000${c}`) ? ' linked' : ''}" data-col="${esc(t.name)}\u0000${esc(c)}" style="--c:${roleColor(r)}"><span class="cname" title="${esc(sample)}">${esc(c)}</span>
        <select class="role" data-t="${esc(t.name)}" data-c="${esc(c)}" aria-label="What ${esc(c)} holds"${parentRole ? ' disabled title="Follows the column it points to"' : ''}>${ROLES.map(([v, n]) => `<option value="${v}"${v === r ? ' selected' : ''}>${n}</option>`).join('')}</select></div>`;
    }).join('')}</div>`).join('');
  // Linked child columns show the parent's type (they're treated the same way).
  for (const r of relations) {
    const sel = document.querySelector(`.role[data-t="${CSS.escape(r.from[0])}"][data-c="${CSS.escape(r.from[1])}"]`);
    if (sel) sel.value = roles[r.to[0]][r.to[1]];
  }
  requestAnimationFrame(drawLinks);
}
function drawLinks() {
  const svg = $('links'), wrap = svg.parentElement.getBoundingClientRect();
  svg.setAttribute('viewBox', `0 0 ${wrap.width} ${wrap.height}`);
  svg.setAttribute('width', wrap.width); svg.setAttribute('height', wrap.height);
  const at = (t, c) => document.querySelector(`.col[data-col="${CSS.escape(`${t}\u0000${c}`)}"]`)?.getBoundingClientRect();
  svg.innerHTML = relations.map((r, i) => {
    const a = at(...r.from), b = at(...r.to);
    if (!a || !b) return '';
    const ay = a.top + a.height / 2 - wrap.top, by = b.top + b.height / 2 - wrap.top;
    let d, ax, bx;
    if (Math.abs(a.left - b.left) < 40) {   // stacked (phones): loop out to the right
      ax = a.right - wrap.left; bx = b.right - wrap.left;
      const out = Math.max(ax, bx) + 14 + (i % 3) * 7;
      d = `M${ax} ${ay} C ${out} ${ay}, ${out} ${by}, ${bx} ${by}`;
    } else {
      const leftToRight = a.left < b.left;
      ax = (leftToRight ? a.right : a.left) - wrap.left; bx = (leftToRight ? b.left : b.right) - wrap.left;
      const mid = (ax + bx) / 2;
      d = `M${ax} ${ay} C ${mid} ${ay}, ${mid} ${by}, ${bx} ${by}`;
    }
    const ok = result?.checks?.find((c) => c.rel === r);
    return `<path d="${d}" class="lnk${ok && !ok.ok ? ' bad' : ''}" data-i="${i}"/><circle cx="${bx}" cy="${by}" r="3.5" class="dot"/>`;
  }).join('');
}
addEventListener('resize', () => requestAnimationFrame(drawLinks));
$('schema').addEventListener('change', (e) => {
  const s = e.target.closest('.role'); if (!s) return;
  roles[s.dataset.t][s.dataset.c] = s.value;
  relink(); renderSchema(); renderRelations(); schedule(0);
});

function renderRelations() {
  $('rel-list').innerHTML = relations.length ? relations.map((r, i) => `<li><span class="rel-from">${esc(r.from.join('.'))}</span><span class="arr">→</span><span class="rel-to">${esc(r.to.join('.'))}</span><small>${r.auto ? `found: ${Math.round(r.match * 100)}% of values match` : 'added by you'}</small><button type="button" class="link-btn" data-unlink="${i}">Remove</button></li>`).join('')
    : '<li class="small-note">No relationships yet. Files that share an ID or email column are linked automatically.</li>';
  const opts = tables.flatMap((t) => t.cols.map((c) => `<option value="${esc(t.name)}\u0000${esc(c)}">${esc(t.name)}.${esc(c)}</option>`)).join('');
  $('rel-from').innerHTML = opts; $('rel-to').innerHTML = opts;
}
$('rel-list').addEventListener('click', (e) => {
  const b = e.target.closest('[data-unlink]'); if (!b) return;
  const r = relations[+b.dataset.unlink];
  if (r.auto) removed.add(`${r.from.join('.')}>${r.to.join('.')}`);
  relations.splice(+b.dataset.unlink, 1);
  pickRoot(); renderSchema(); renderRelations(); schedule(0);
});
$('rel-add').addEventListener('click', () => {
  const from = $('rel-from').value.split('\u0000'), to = $('rel-to').value.split('\u0000');
  const msg = $('file-msg');
  if (from[0] === to[0]) { msg.textContent = 'A link joins two different files.'; return; }
  if (relations.some((r) => r.from.join() === from.join() && r.to.join() === to.join())) { msg.textContent = 'That link is already there.'; return; }
  msg.textContent = '';
  removed.delete(`${from.join('.')}>${to.join('.')}`);
  relations.push({ from, to, auto: false });
  pickRoot(); renderSchema(); renderRelations(); schedule(0);
});

// ---------- options ----------
const press = (attr, b) => document.querySelectorAll(`[${attr}]`).forEach((x) => x.setAttribute('aria-pressed', x === b));
document.querySelectorAll('[data-engine]').forEach((b) => b.addEventListener('click', () => { engine = b.dataset.engine; press('data-engine', b); schedule(0); }));
document.querySelectorAll('[data-ids]').forEach((b) => b.addEventListener('click', () => { ids = b.dataset.ids; press('data-ids', b); schedule(0); }));
if (drill) press('data-ids', document.querySelector('[data-ids="rekey"]'));
document.querySelectorAll('[data-shift]').forEach((b) => b.addEventListener('click', () => { shift = b.dataset.shift; press('data-shift', b); $('root-pick').hidden = shift !== 'entity'; shiftNote(); schedule(0); }));
$('root').addEventListener('change', (e) => { root = e.target.value; pickRoot(); shiftNote(); schedule(0); });
function shiftNote() {
  const w = $('root-word').textContent;
  $('shift-note').textContent = shift === 'off' ? 'Dates are kept. Turn on shifting to move them while keeping the time between them.'
    : shift === 'global' ? 'Every date in every file moves by the same random number of days, so every gap between any two dates stays the same.'
      : `Each ${w} gets their own random shift, found by following the links back from every row. Gaps between one ${w}'s dates stay exact; across ${w}s they change, so dates can't be lined up to re-identify anyone.`;
}
$('seed').addEventListener('change', () => schedule(0));
$('shuffle').addEventListener('click', () => { $('seed').value = Math.random().toString(36).slice(2, 8); schedule(0); });

// ---------- running ----------
let timer;
function schedule(ms = 250) { clearTimeout(timer); timer = setTimeout(run, ms); }
async function run() {
  const id = ++runId, t0 = performance.now();
  if (!tables.length) { result = null; renderResult(); return; }
  $('timing').textContent = 'Working…';
  const cfg = { roles, relations, seed: $('seed').value.trim(), rekeyIds: ids === 'rekey', dateShift: shift, root };
  try {
    const res = await transform(tables, cfg, (text, onProgress) => detect(text, { fast: engine === 'fast' || !ready, onProgress }), (f, where) => { if (id === runId) $('timing').textContent = `Working on ${where}… ${Math.round(f * 100)}%`; });
    if (id !== runId) return;
    if (drill) mergeTwoIds(res);
    res.tables.forEach((t, ti) => t.cols.forEach((c, j) => {
      const step = generalized[`${t.name}\u0000${c}`];
      if (step) t.rows.forEach((r, i) => { const v = generalize(r[j], step); if (v !== r[j]) { r[j] = v; res.changed[ti][i].add(j); if (res.marks[ti][i]) res.marks[ti][i][j] = undefined; } });
    }));
    res.checks = validate(tables, res.tables, relations, res, cfg);
    result = res;
    const n = res.log.size;
    $('timing').textContent = `${n} value${n === 1 ? '' : 's'} replaced across ${tables.length} file${tables.length === 1 ? '' : 's'} in ${Math.round(performance.now() - t0)} ms, on your device${engine === 'model' && !ready ? ' (rules only until the AI model loads)' : ''}`;
  } catch (e) {
    console.error(e);
    if (id !== runId) return;
    result = null; $('timing').textContent = `Something went wrong: ${e.message || e}`;
  }
  renderResult();
}

function mergeTwoIds(res) {
  for (const map of res.idMaps.values()) {
    const moved = [...map].filter(([a, b]) => a !== b);
    if (moved.length < 2) continue;
    const keep = moved[0][1], lose = moved[1][1];
    res.tables.forEach((t) => t.cols.forEach((c, j) => { if (res.roleOf(t.name, c) === 'id') t.rows.forEach((r) => { if (r[j].trim() === lose) r[j] = r[j].replace(lose, keep); }); }));
    return;
  }
}

function renderResult() {
  const checks = result?.checks || [];
  const blocked = result ? blockingFailures(checks) : [];
  $('dl-one').disabled = $('dl-all').disabled = !result || blocked.length > 0;
  $('dl-note').textContent = blocked.length
    ? `Downloads are off: ${blocked.length} check${blocked.length === 1 ? '' : 's'} failed, so these files could break joins, merge records or still hold a real value. Fix the column types or links above${drill ? ', or end the drill' : ''}.`
    : '';
  $('checks').innerHTML = checks.length ? checks.map((c) => `<li class="${c.ok ? 'ok' : c.warn ? 'warn' : 'bad'}"><span class="mark">${c.ok ? '✓' : c.warn ? '!' : '✗'}</span><span>${esc(c.label)}${c.detail ? `<small>${esc(c.detail)}</small>` : ''}</span></li>`).join('') : '<li class="pending">Load files to see the checks.</li>';
  drawLinks();
  // tabs + preview
  $('tabs').innerHTML = tables.map((t, i) => `<button type="button" role="tab" aria-selected="${i === active}" data-tab="${i}">${esc(t.file)}</button>`).join('');
  renderPreview(); renderTrace(); renderMap(); renderRisk();
}
function renderRisk() {
  const el = $('risk-panel'), t = result?.tables[active];
  if (!t) { el.hidden = true; return; }
  const name = t.name, mine = Object.fromEntries(Object.entries(generalized).filter(([k]) => k.startsWith(name + '\u0000')).map(([k, v]) => [k.split('\u0000')[1], v]));
  renderRiskPanel(el, { cols: t.cols, rows: t.rows }, {
    kept: (c) => result.roleOf(name, c) === 'keep', applied: mine,
    onApply: (steps) => { for (const [c, st] of Object.entries(steps)) generalized[`${name}\u0000${c}`] = st; run(); },
    onUndo: () => { for (const k of Object.keys(generalized)) if (k.startsWith(name + '\u0000')) delete generalized[k]; run(); },
  });
}
$('tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (!b) return; active = +b.dataset.tab; renderResult(); });
$('show-orig').addEventListener('change', renderPreview);

function cellHtml(ti, i, j) {
  const before = tables[ti].rows[i][j], after = result?.tables[ti].rows[i][j] ?? before;
  if (!result || !result.changed[ti][i].has(j)) return esc(before);
  if ($('show-orig').checked) return `<span class="was">${esc(before)}</span>`;
  const m = result.marks[ti][i][j];
  if (m) { let h = '', p = 0; for (const [a, b] of m) { h += esc(after.slice(p, a)) + `<mark class="chg">${esc(after.slice(a, b))}</mark>`; p = b; } return h + esc(after.slice(p)); }
  return `<mark class="chg" title="was ${esc(before)}">${esc(after)}</mark>`;
}
function renderPreview() {
  const t = tables[active];
  if (!t) { $('preview').innerHTML = '<p class="small-note pad">Load files to preview the new data.</p>'; return; }
  const ti = active, rows = t.rows.slice(0, 200);
  $('preview').innerHTML = `<table class="ctable"><thead><tr>${t.cols.map((c) => `<th style="--c:${roleColor(result?.roleOf(t.name, c) || roles[t.name][c])}">${esc(c)}<small>${esc(roleName(result?.roleOf(t.name, c) || roles[t.name][c]))}</small></th>`).join('')}</tr></thead><tbody>${rows.map((r, i) => `<tr>${r.map((_, j) => `<td>${cellHtml(ti, i, j)}</td>`).join('')}</tr>`).join('')}</tbody></table>${t.rows.length > 200 ? `<p class="small-note pad">Showing 200 of ${t.rows.length.toLocaleString()} rows. The download has all of them.</p>` : ''}`;
}

// Follow one root row through every file, before → after.
function renderTrace() {
  const box = $('trace-box');
  if (!result || !root || relations.length === 0) { box.hidden = true; return; }
  const rt = tables.find((t) => t.name === root);
  if (!rt) { box.hidden = true; return; }
  box.hidden = false;
  const pick = $('trace-pick'), label = (i) => { const ni = rt.cols.findIndex((c) => result.roleOf(root, c) === 'PERSON'); const ki = rt.cols.findIndex((c) => result.roleOf(root, c) === 'id'); return `${ki >= 0 ? rt.rows[i][ki] + ' · ' : ''}${ni >= 0 ? rt.rows[i][ni] : `row ${i + 2}`}`; };
  const prev = pick.value;
  pick.innerHTML = rt.rows.slice(0, 300).map((_, i) => `<option value="${i}">${esc(label(i))}</option>`).join('');
  if (prev && +prev < rt.rows.length) pick.value = prev;
  const ri = +pick.value || 0;
  // Which rows belong to this root row: follow the links (works with or without date shifting).
  const belongs = (t, i) => (t === root ? i === ri : resolveTo(t, i) === ri);
  $('trace').innerHTML = tables.map((t, ti) => {
    const rows = t.rows.map((_, i) => i).filter((i) => belongs(t.name, i)).slice(0, 6);
    if (!rows.length) return '';
    const cols = t.cols.map((c, j) => j).filter((j) => result.roleOf(t.name, t.cols[j]) !== 'keep' || t.cols.length <= 4).slice(0, 5);
    return `<div class="trace-t"><div class="tname">${esc(t.name)}<small>${rows.length} row${rows.length === 1 ? '' : 's'}</small></div><table class="ctable mini"><thead><tr>${cols.map((j) => `<th>${esc(t.cols[j])}</th>`).join('')}</tr></thead><tbody>${rows.map((i) => `<tr>${cols.map((j) => {
      const b = t.rows[i][j], a = result.tables[ti].rows[i][j];
      return `<td>${a !== b ? `<s>${esc(b)}</s><mark class="chg">${esc(a)}</mark>` : esc(b)}</td>`;
    }).join('')}</tr>`).join('')}</tbody></table></div>`;
  }).join('');
}
$('trace-pick').addEventListener('change', renderTrace);
// Row of `table` -> index of its root row, by following relationships (one resolver per run).
let resolveCache = { result: null, fn: null };
function resolveTo(t, i) {
  if (resolveCache.result !== result || resolveCache.root !== root) resolveCache = { result, root, fn: entityResolver(tables, relations, root, result.roleOf) };
  const k = resolveCache.fn(t, i);
  return k ? +k.split('#')[1] : -1;
}

function renderMap() {
  const log = result ? [...result.log] : [];
  $('map-count').textContent = log.length;
  $('mapping').innerHTML = log.slice(0, 500).map(([r, { fake, type, where }]) => `<li><s>${esc(r)}</s> → <b>${esc(fake)}</b><span class="chip">${esc(typeInfo(type).name)}</span><small>${esc([...where].join(', '))}</small></li>`).join('');
}

// ---------- downloads ----------
const outName = (t) => t.file.replace(/(\.[^.]+)?$/, (m) => `.fake${m || '.csv'}`);
// Files that failed a check are never downloaded (the buttons are off too).
const exportable = () => result && !blockingFailures(result.checks || []).length;
$('dl-one').addEventListener('click', () => { const t = result?.tables[active]; if (t && exportable()) download(outName(t), toCsv(t), 'text/csv'); });
$('dl-all').addEventListener('click', () => { if (!exportable()) return; download('test-data.zip', zip(result.tables.map((t) => ({ name: outName(t), data: toCsv(t) })))); });

loadSample();
shiftNote();
