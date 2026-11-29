// Data Map page: read files, map every column, check re-identification risk, and
// write the exports. The logic lives in core.js (tested in Node); this file is DOM.
import { detect, isReady, esc } from '../engine.js?v=pt4';
import { $, loadModel, copy, download } from '../ui.js?v=pt4';
import { mapDataset, riskFor, applyRiskPlan, summary, contract, dbtSchema, safeSql, markdownReport, makeRecipe, CATEGORIES, ACTIONS, nounFor } from './core.js?v=pt4';
import { readFile, ACCEPT } from './readers.js?v=pt4';
import { duck, loadTable, exec, query, exportResult, ident, isLoaded } from './duck.js?v=pt4';
import { assess, describe, STEPS, quasiKind } from '../risk.js?v=pt4';
import { checkRecipe } from '../recipe.js?v=pt4';

const state = {
  tables: [],          // parsed tables
  taken: new Set(),    // table names in use
  map: null,
  overrides: {},       // "table\u0000col" -> { action, step }
  recipe: null,        // a loaded scrubpii recipe: its actions are defaults under the overrides
  risk: {},            // table -> { qi: [...], sensitive, k }
  modelSpans: null,
  ex: 'sql',
  salt: randomSalt(),
  ran: null,           // { tables: [names], active }
};
const key = (t, c) => `${t}\u0000${c}`;
function randomSalt() { const b = new Uint8Array(9); crypto.getRandomValues(b); return btoa(String.fromCharCode(...b)).replace(/[+/=]/g, '').slice(0, 12); }

// ---------- model ----------
const modelReady = loadModel($('status'), { onReady: () => { if (state.tables.length) computeModelSpans().then(remap); } });

// The model reads text-like columns, so names and addresses are seen in the values,
// not only guessed from the column name. Up to 80 distinct values per column, read
// as one text with one value per line.
function computeModelSpans() {
  if (!isReady()) return Promise.resolve();
  const jobs = [];
  const out = {};
  for (const t of state.tables) {
    for (let j = 0; j < t.cols.length; j++) {
      const vals = [...new Set(t.rows.map((r) => (r[j] ?? '').trim()).filter((v) => /\p{L}/u.test(v) && v.length >= 3 && v.length <= 400))].slice(0, 80);
      if (vals.length < 3) continue;
      if (vals.every((v) => /^[\w.+-]+@[\w.-]+$/.test(v) || /^[\d\s()+.-]+$/.test(v))) continue;   // emails and numbers: the rules have them
      const text = vals.map((v) => v.replace(/\n/g, ' ')).join('\n');
      jobs.push(detect(text, { fast: false }).then((spans) => {
        const starts = []; let pos = 0;
        for (const v of vals) { starts.push(pos); pos += v.length + 1; }
        const m = new Map(vals.map((v) => [v, []]));   // every value read, found something or not
        for (const s of spans) {
          let i = starts.findIndex((st, x) => s.start >= st && s.start < st + vals[x].length + 1);
          if (i < 0) continue;
          const st = starts[i], end = Math.min(s.end, st + vals[i].length);
          if (end <= s.start) continue;
          m.get(vals[i]).push({ type: s.type, start: s.start - st, end: end - st });
        }
        ((out[t.name] ||= {})[t.cols[j]] = m);
      }).catch(() => {}));
    }
  }
  return Promise.all(jobs).then(() => { state.modelSpans = out; });
}

// ---------- files ----------
const drop = $('drop');
['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('dropping'); }));
['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('dropping'); }));
drop.addEventListener('drop', (e) => addFiles([...e.dataTransfer.files]));
$('file-in').accept = ACCEPT;
$('file-in').addEventListener('change', (e) => { addFiles([...e.target.files]); e.target.value = ''; });

const duckNote = (text, err) => { const el = $('duck-status'); el.hidden = !text; el.textContent = text || ''; el.classList.toggle('err', !!err); };

async function addFiles(files) {
  if (!files.length) return;
  $('file-msg').textContent = '';
  const msgs = [];
  for (const f of files) {
    try {
      if (/\.json$/i.test(f.name) && f.size < 2e6) {
        // A recipe saved from this page: its actions become your choices for the
        // tables and columns it names, now and for files added later.
        const r = await f.text().then((x) => { try { return JSON.parse(x); } catch { return null; } });
        if (r && typeof r === 'object' && 'scrubpii_recipe' in r) {
          const bad = checkRecipe(r);
          if (bad.length) { msgs.push(`${f.name}: ${bad.join('; ')}`); continue; }
          state.recipe = r;
          msgs.push(`${f.name}: recipe loaded for ${Object.keys(r.tables).join(', ')}`);
          continue;
        }
      }
      const got = await readFile(f, state.taken, (s) => duckNote(s));
      for (const t of got) {
        if (!t.cols.length) { msgs.push(`${f.name}: table ${t.name} has no columns`); continue; }
        state.tables.push(t);
        if (t.ragged) msgs.push(`${f.name}: ${t.ragged} rows had a different number of columns than the header`);
      }
      duckNote(got.some((t) => t.inDuck) ? 'DuckDB read the file in your browser.' : '');
    } catch (e) {
      console.warn(e);
      msgs.push(`${f.name}: ${e.message}`);
      if (/duckdb|jsdelivr|fetch|import/i.test(e.message + e.stack)) duckNote("DuckDB couldn't load (offline or blocked). CSV and JSON still work.", true);
    }
  }
  $('file-msg').textContent = msgs.join(' · ');
  state.ran = null;
  if (isReady()) await computeModelSpans();
  remap();
}

async function loadSample(which) {
  const names = which === 'all' ? ['customers.csv', 'orders.parquet', 'clinic.sqlite'] : [which];
  const files = [];
  for (const n of names) {
    if (state.tables.some((t) => t.file === n)) continue;
    const r = await fetch(`samples/${n}`);
    files.push(new File([await r.blob()], n));
  }
  await addFiles(files);
  $('map-section').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
}
document.querySelectorAll('[data-sample]').forEach((b) => b.addEventListener('click', () => loadSample(b.dataset.sample)));
$('hero-sample').addEventListener('click', () => loadSample('all'));

function removeTable(name) {
  state.tables = state.tables.filter((t) => t.name !== name);
  state.taken.delete(name);
  for (const k of Object.keys(state.overrides)) if (k.startsWith(name + '\u0000')) delete state.overrides[k];
  delete state.risk[name];
  state.ran = null;
  remap();
}

// ---------- map ----------
function remap() {
  if (!state.tables.length) { state.map = null; render(); return; }
  state.map = mapDataset(state.tables, { modelSpans: state.modelSpans || undefined });
  // Risk settings the visitor changed, then their own actions, win over the defaults.
  for (const entry of state.map.tables) {
    const r = state.risk[entry.name];
    if (r) {
      const t = state.tables.find((x) => x.name === entry.name);
      entry.risk = riskFor(t, entry, r.k, r.qi.filter((q) => t.cols.includes(q)), r.sensitive && t.cols.includes(r.sensitive) ? r.sensitive : null);
      applyRiskPlan(entry);
    }
    const fromRecipe = state.recipe?.tables?.[entry.name]?.columns || {};
    for (const c of entry.columns) {
      const o = state.overrides[key(entry.name, c.name)] || fromRecipe[c.name];
      if (o) { c.action = o.action; c.step = o.step ?? null; c.why = state.overrides[key(entry.name, c.name)] ? 'your choice' : 'from your recipe'; c.overridden = true; }
    }
  }
  render();
}

const CAT_ORDER = ['direct', 'secret', 'text', 'quasi', 'sensitive', 'key', 'none'];
function render() {
  const has = !!state.map;
  for (const id of ['map-section', 'risk-section', 'export-section']) $(id).hidden = !has;
  renderChips();
  if (!has) return;
  const s = summary(state.map);
  $('tiles').innerHTML = [
    [s.columns, `columns in ${s.tables} ${s.tables === 1 ? 'table' : 'tables'}`], [s.personal, 'hold personal data'],
    [s.direct, 'direct identifiers'], [s.quasi, 'quasi-identifiers'], [s.atRisk.toLocaleString('en-US'), 'rows easy to single out'],
  ].map(([n, l]) => `<div><strong>${n}</strong><span>${l}</span></div>`).join('');
  $('legend').innerHTML = CAT_ORDER.filter((c) => c !== 'none').map((c) => `<span><b class="chip ${c}">${CATEGORIES[c].label}</b> ${CATEGORIES[c].note}</span>`).join('');
  const rel = state.map.relations;
  $('joins').hidden = !rel.length;
  $('joins').innerHTML = rel.length ? `<b>Joins found</b> ${rel.map((r) => `<code>${esc(r.from.join('.'))}</code> → <code>${esc(r.to.join('.'))}</code>`).join(' · ')} <span class="small-note">Hashing both ends with the same salt keeps these joins working.</span>` : '';
  $('tables').innerHTML = state.map.tables.map(tableCard).join('');
  wireTables();
  renderRisk();
  renderExport();
}

function renderChips() {
  $('file-chips').innerHTML = state.tables.map((t) => `<span class="fchip"><b>${esc(t.name)}</b> <small>${esc(t.format.toUpperCase())} · ${(t.totalRows ?? t.rows.length).toLocaleString('en-US')} rows · ${t.cols.length} cols</small><button type="button" data-remove="${esc(t.name)}" aria-label="Remove ${esc(t.name)}">✕</button></span>`).join('');
  $('file-chips').querySelectorAll('[data-remove]').forEach((b) => b.addEventListener('click', () => removeTable(b.dataset.remove)));
}

function holds(c) {
  if (c.type) return nounFor(c.type);
  if (c.kind) return { birth_date: 'birth date', zip: 'ZIP / postal code', age: 'age', gender: 'gender', race: 'race / ethnicity', location: 'place', occupation: 'job', marital: 'marital status', date: 'date' }[c.kind] || c.kind;
  if (c.category === 'text') return (c.types || []).slice(0, 3).map(nounFor).join(', ') || 'text';
  return '';
}
function actionSelect(t, c) {
  const opts = Object.entries(ACTIONS).filter(([a]) => a !== 'generalize' || c.category === 'quasi' || c.action === 'generalize')
    .filter(([a]) => a !== 'scrub' || c.category === 'text' || c.action === 'scrub');
  const ladder = STEPS[c.kind || quasiKind(c.name)] || STEPS.other;
  const steps = ladder.filter(([s]) => s !== 'drop');
  return `<select class="act" data-t="${esc(t.name)}" data-c="${esc(c.name)}" aria-label="Action for ${esc(c.name)}">${opts.map(([a, l]) => `<option value="${a}"${a === c.action ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>` +
    (c.action === 'generalize' ? `<select class="step" data-t="${esc(t.name)}" data-c="${esc(c.name)}" aria-label="How to generalize ${esc(c.name)}">${steps.map(([s, l]) => `<option value="${s}"${s === c.step ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>` : '');
}
function tableCard(t) {
  const sampled = t.sampledRows < t.rows;
  const rows = [...t.columns].map((c, i) => [c, i]).sort((a, b) => CAT_ORDER.indexOf(a[0].category) - CAT_ORDER.indexOf(b[0].category) || a[1] - b[1]).map(([c]) => c);
  return `<article class="dm-table reactive" data-glow>
    <div class="dm-thead"><h3>${esc(t.name)}</h3><span class="small-note">${esc(t.format.toUpperCase())} · ${t.rows.toLocaleString('en-US')} rows${sampled ? (t.sampleKind === 'first rows' ? ` · classified on the first ${t.sampledRows.toLocaleString('en-US')} rows` : ` · classified on a ${t.sampledRows.toLocaleString('en-US')}-row sample`) : ''} · ${t.columns.length} columns</span></div>
    <div class="table-wrap"><table class="dm-cols">
      <thead><tr><th>Column</th><th>Holds</th><th>Sure?</th><th>Why</th><th>Action</th></tr></thead>
      <tbody>${rows.map((c) => `<tr class="cat-${c.category}${c.confidence === 'low' ? ' low' : ''}">
        <td class="cn"><code>${esc(c.name)}</code>${c.joinKey ? ' <span class="jk" title="Links to another table">⇄ join</span>' : ''}<small>${c.profile.nonEmpty.toLocaleString('en-US')} filled · ${c.profile.distinct.toLocaleString('en-US')}${c.profile.approx ? '≈' : ''} distinct${c.profile.shape && (c.category === 'none' || c.category === 'key') ? ` · <span class="shape">${esc(c.profile.shape)}</span>` : ''}</small></td>
        <td><b class="chip ${c.category}">${esc(CATEGORIES[c.category].label)}</b><small>${esc(holds(c))}</small></td>
        <td><span class="conf ${c.confidence}" title="${c.confidence} confidence">${c.confidence}</span></td>
        <td class="why">${esc(c.reasons.join('; '))}.</td>
        <td class="actions">${actionSelect(t, c)}<small>${esc(c.why || '')}</small></td></tr>`).join('')}</tbody>
    </table></div>
  </article>`;
}
function wireTables() {
  document.querySelectorAll('#tables select.act').forEach((s) => s.addEventListener('change', () => {
    const k = key(s.dataset.t, s.dataset.c);
    const c = state.map.tables.find((t) => t.name === s.dataset.t).columns.find((x) => x.name === s.dataset.c);
    const ladder = (STEPS[c.kind || quasiKind(c.name)] || STEPS.other).filter(([x]) => x !== 'drop');
    state.overrides[k] = { action: s.value, step: s.value === 'generalize' ? (c.step || ladder[0]?.[0] || null) : null };
    state.ran = null;
    remap();
  }));
  document.querySelectorAll('#tables select.step').forEach((s) => s.addEventListener('change', () => {
    state.overrides[key(s.dataset.t, s.dataset.c)] = { action: 'generalize', step: s.value };
    state.ran = null;
    remap();
  }));
}

// ---------- risk ----------
function renderRisk() {
  const parts = state.map.tables.map((entry) => {
    const t = state.tables.find((x) => x.name === entry.name);
    const r = entry.risk;
    const candidates = entry.columns.filter((c) => c.category === 'quasi' || c.category === 'sensitive' || r.qi.includes(c.name));
    if (!candidates.length && !r.qi.length) return `<article class="risk-card"><h3>${esc(entry.name)}</h3><p class="small-note">No quasi-identifiers found (no birth dates, ZIP codes, ages, genders or places). Add a column to the check: ${addSelect(entry, t)}</p></article>`;
    const a = r.assessment;
    // What the map's current actions do to the risk, next to the raw table.
    const steps = {};
    for (const c of entry.columns) if (r.qi.includes(c.name)) { if (c.action === 'generalize' && c.step) steps[c.name] = c.step; else if (c.action === 'drop' || c.action === 'hash' || c.action === 'mask') steps[c.name] = c.action === 'drop' ? 'drop' : null; }
    Object.keys(steps).forEach((k) => steps[k] == null && delete steps[k]);
    const after = r.qi.length ? assess({ cols: t.cols, rows: t.rows }, r.qi, { steps, sensitive: r.sensitive, k: r.k }) : null;
    const sizes = a ? a.sizes : [];
    const maxG = Math.max(1, ...sizes.map((x) => x.groups * x.size));
    return `<article class="risk-card reactive" data-glow>
      <div class="risk-top"><h3>${esc(entry.name)}</h3>${r.sampled ? '<span class="small-note">on the sampled rows</span>' : ''}</div>
      <div class="risk-controls">
        <div class="qi-pick"><span>Quasi-identifiers</span>${candidates.filter((c) => c.category !== 'sensitive').map((c) => `<label><input type="checkbox" data-qi="${esc(c.name)}" data-t="${esc(entry.name)}"${r.qi.includes(c.name) ? ' checked' : ''}> ${esc(c.name)}</label>`).join('')}${addSelect(entry, t)}</div>
        <label>Sensitive column <select data-sens="${esc(entry.name)}"><option value="">none</option>${entry.columns.map((c) => `<option value="${esc(c.name)}"${c.name === r.sensitive ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
        <label>Every group at least <select data-k="${esc(entry.name)}">${[2, 3, 5, 10, 20].map((k) => `<option${k === r.k ? ' selected' : ''}>${k}</option>`).join('')}</select> rows</label>
      </div>
      ${a ? `<div class="risk-nums">
        <div class="big ${a.k >= r.k ? 'ok' : 'bad'}"><strong>k = ${a.k}</strong><span>as the data is now</span></div>
        <div class="big ${after.k >= r.k ? 'ok' : 'bad'}"><strong>k = ${after.k}</strong><span>with the actions in the map</span></div>
        <div><strong>${a.unique.toLocaleString('en-US')}</strong><span>rows unique on these columns now</span></div>
        ${a.l != null ? `<div><strong>l = ${after.l}</strong><span>different ${esc(r.sensitive)} values in the least varied group, with the actions</span></div>` : ''}
      </div>
      <p class="risk-say">${esc(describe(after))}</p>
      <div class="sizes" aria-label="Rows by group size, as the data is now">${sizes.slice(0, 12).map((x) => `<div class="sz${x.size < r.k ? ' bad' : ''}"><i style="height:${Math.max(4, (x.groups * x.size) / maxG * 100).toFixed(0)}%"></i><span>${x.size}${x === sizes[11] && sizes.length > 12 ? '+' : ''}</span></div>`).join('')}<small>group size → (bars: rows in groups of that size, now)</small></div>
      ${suggestionHtml(entry, r)}` : '<p class="small-note">Tick at least one column to check.</p>'}
    </article>`;
  });
  $('risk').innerHTML = parts.join('');
  wireRisk();
}
function addSelect(entry, t) {
  const r = entry.risk;
  const rest = t.cols.filter((c) => !r.qi.includes(c) && !entry.columns.find((x) => x.name === c && (x.category === 'quasi')));
  return rest.length ? `<select data-add="${esc(entry.name)}" aria-label="Add a column to the risk check"><option value="">+ add a column</option>${rest.map((c) => `<option>${esc(c)}</option>`).join('')}</select>` : '';
}
function suggestionHtml(entry, r) {
  const s = r.suggestion;
  if (!s) return '';
  if (!s.plan.length) return s.start.atRisk ? `<p class="small-note">No coarsening of these columns gets every group to ${r.k} rows. Try fewer columns or a smaller k.</p>` : '';
  return `<div class="suggest"><b>Smallest change that ${s.reached ? `gets every group to ${r.k}+ rows` : 'helps most'}:</b>
    <ol>${s.plan.map((p) => `<li><code>${esc(p.column)}</code> → ${esc(p.label)} <small>(${p.atRisk.toLocaleString('en-US')} rows still at risk after this)</small></li>`).join('')}</ol>
    ${s.dropRows ? `<p class="small-note">Then ${s.dropRows} rows would still be at risk; dropping them is the usual fix.</p>` : ''}
    <button type="button" class="ghost-btn small" data-apply="${esc(entry.name)}">Use this in the map</button></div>`;
}
function riskState(name) {
  const entry = state.map.tables.find((t) => t.name === name);
  return state.risk[name] ||= { qi: [...entry.risk.qi], sensitive: entry.risk.sensitive, k: entry.risk.k };
}
function wireRisk() {
  document.querySelectorAll('[data-qi]').forEach((b) => b.addEventListener('change', () => {
    const r = riskState(b.dataset.t);
    r.qi = b.checked ? [...new Set([...r.qi, b.dataset.qi])] : r.qi.filter((q) => q !== b.dataset.qi);
    remap();
  }));
  document.querySelectorAll('[data-add]').forEach((s) => s.addEventListener('change', () => { if (!s.value) return; const r = riskState(s.dataset.add); r.qi = [...r.qi, s.value]; remap(); }));
  document.querySelectorAll('[data-sens]').forEach((s) => s.addEventListener('change', () => { riskState(s.dataset.sens).sensitive = s.value || null; remap(); }));
  document.querySelectorAll('[data-k]').forEach((s) => s.addEventListener('change', () => { riskState(s.dataset.k).k = +s.value; remap(); }));
  document.querySelectorAll('[data-apply]').forEach((b) => b.addEventListener('click', () => {
    const entry = state.map.tables.find((t) => t.name === b.dataset.apply);
    for (const p of entry.risk.suggestion.plan) state.overrides[key(entry.name, p.column)] = p.step === 'drop' ? { action: 'drop' } : { action: 'generalize', step: p.step };
    state.ran = null;
    remap();
  }));
}

// ---------- exports ----------
const EX = {
  sql: { name: 'safe_views.sql', type: 'text/plain', note: 'DuckDB SQL. Keep the salt secret: with it, anyone can test whether a known email is in the data.', make: (m) => safeSql(m, { salt: state.salt }) },
  dbt: { name: 'schema.yml', type: 'text/yaml', note: 'Drop into your dbt project. The scrubpii dbt package reads meta.scrubpii to build the same masking SQL in your warehouse.', make: dbtSchema },
  contract: { name: 'data_contract.json', type: 'application/json', note: 'Follows contract.schema.json. Commit it, and fail CI when a new column has no entry.', make: (m) => JSON.stringify(contract(m), null, 2) + '\n' },
  recipe: { name: 'scrubpii_recipe.json', type: 'application/json', note: 'Run it on the full file: SCRUBPII_SALT=… scrubpii recipe run scrubpii_recipe.json customers.csv -o safe.csv. In CI, scrubpii recipe check fails when a column is missing from it.', make: (m) => JSON.stringify(makeRecipe(m), null, 2) + '\n' },
  report: { name: 'data_map.md', type: 'text/markdown', note: 'For a ticket or a review. Column names and counts only.', make: markdownReport },
};
function renderExport() {
  const e = EX[state.ex];
  $('ex-out').textContent = e.make(state.map);
  $('ex-note').textContent = e.note;
  document.querySelectorAll('#ex-tabs [data-ex]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.ex === state.ex)));
  if (!state.ran) { $('run-tabs').innerHTML = ''; $('run-out').innerHTML = '<p class="small-note pad">Press Run to see the protected tables.</p>'; $('dl-csv').disabled = $('dl-parquet').disabled = true; $('run-note').textContent = ''; }
}
document.querySelectorAll('#ex-tabs [data-ex]').forEach((b) => b.addEventListener('click', () => { state.ex = b.dataset.ex; renderExport(); }));
$('ex-copy').addEventListener('click', () => copy($('ex-copy'), () => $('ex-out').textContent, 'Copy'));
$('ex-dl').addEventListener('click', () => { const e = EX[state.ex]; download(e.name, $('ex-out').textContent, e.type); });
$('salt').value = state.salt;
$('salt').addEventListener('input', () => { state.salt = $('salt').value || 'change-me'; state.ran = null; renderExport(); });
$('new-salt').addEventListener('click', () => { state.salt = $('salt').value = randomSalt(); state.ran = null; renderExport(); });

// ---------- run in DuckDB ----------
const loadedInDuck = new Map();   // table name -> the table object loaded
$('run').addEventListener('click', async () => {
  const btn = $('run');
  btn.disabled = true;
  $('run-note').textContent = isLoaded() ? 'Running…' : 'Loading DuckDB (about 8 MB, only the first time)…';
  try {
    await duck((s) => { $('run-note').textContent = s; });
    for (const t of state.tables) {
      if (t.inDuck || loadedInDuck.get(t.name) === t) continue;
      await loadTable(t);
      loadedInDuck.set(t.name, t);
    }
    await exec(safeSql(state.map, { salt: state.salt }));
    state.ran = { tables: state.map.tables.map((t) => t.name), active: state.ran?.active || state.map.tables[0].name };
    await showRun();
    const sampled = state.tables.filter((t) => !t.inDuck && (t.totalRows ?? t.rows.length) > t.rows.length);
    $('run-note').textContent = `Ran in DuckDB in your browser.${sampled.length ? ` ${sampled.map((t) => t.name).join(', ')}: on the ${sampled[0].rows.length.toLocaleString('en-US')}-row sample read from the database.` : ''}`;
    $('dl-csv').disabled = $('dl-parquet').disabled = false;
  } catch (e) {
    console.warn(e);
    $('run-note').textContent = /fetch|import|jsdelivr|network/i.test(String(e)) ? "DuckDB couldn't load (offline or blocked), so the SQL can't run here. Copy it and run it in DuckDB on your machine." : `DuckDB stopped: ${e.message}`;
  } finally { btn.disabled = false; }
});
async function showRun() {
  const names = state.ran.tables;
  $('run-tabs').innerHTML = names.map((n) => `<button type="button" role="tab" data-run="${esc(n)}" aria-selected="${n === state.ran.active}">${esc(n)}_safe</button>`).join('');
  $('run-tabs').querySelectorAll('[data-run]').forEach((b) => b.addEventListener('click', () => { state.ran.active = b.dataset.run; showRun(); }));
  const res = await query(`SELECT * FROM ${ident(state.ran.active + '_safe')} LIMIT 50`);
  const total = (await query(`SELECT count(*) FROM ${ident(state.ran.active + '_safe')}`)).rows[0][0];
  $('run-out').innerHTML = `<table class="ctable"><thead><tr>${res.cols.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${res.rows.map((r) => `<tr>${r.map((v) => `<td title="${esc(v)}">${esc(v.length > 40 ? v.slice(0, 40) + '…' : v)}</td>`).join('')}</tr>`).join('')}</tbody></table>` +
    `<p class="small-note pad">${Math.min(50, +total)} of ${(+total).toLocaleString('en-US')} rows shown.</p>`;
}
for (const [id, fmt] of [['dl-csv', 'csv'], ['dl-parquet', 'parquet']]) {
  $(id).addEventListener('click', async () => {
    if (!state.ran) return;
    const n = state.ran.active;
    try {
      const bytes = await exportResult(`SELECT * FROM ${ident(n + '_safe')}`, fmt);
      download(`${n}_safe.${fmt}`, new Blob([bytes], { type: fmt === 'csv' ? 'text/csv' : 'application/octet-stream' }));
    } catch (e) { $('run-note').textContent = `Couldn't write the file: ${e.message}`; }
  });
}

// ?sample=all opens with the sample loaded (used by the home page and the tests).
const want = new URLSearchParams(location.search).get('sample');
if (want) loadSample(want === 'all' ? 'all' : `${want}`).catch((e) => { $('file-msg').textContent = e.message; });
window.__dataMap = state;   // for the browser tests
void modelReady;
