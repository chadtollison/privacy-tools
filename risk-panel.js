// "Could someone still be picked out?" A panel for the test-data tools: after names
// and emails are swapped for fakes, the columns kept as they are (ZIP code, age,
// gender, city) can still single a real person out. This finds those columns, checks
// k-anonymity (and l-diversity when a sensitive column is there) with risk.js, and
// offers the generalization that fixes it. The tool applies it to its output.
import { assess, suggest, describe, quasiKind, isSensitive, STEPS } from './risk.js?v=pt4';
import { esc } from './engine.js?v=pt4';

const DEFAULT_KINDS = new Set(['birth_date', 'zip', 'age', 'gender', 'race', 'location', 'marital']);

// The quasi-identifiers among the columns the tool kept real, and a sensitive column.
// kept(col) -> true when the output still holds the real values of that column.
export function findRisk(table, { kept = () => true, k = 5 } = {}) {
  const vals = (j) => table.rows.map((r) => r[j]);
  const qi = [], kinds = {};
  table.cols.forEach((c, j) => {
    if (!kept(c)) return;
    const kind = quasiKind(c, vals(j));
    if (kind && DEFAULT_KINDS.has(kind)) { qi.push(c); kinds[c] = kind; }
  });
  const sensitive = table.cols.find((c) => isSensitive(c) && kept(c) && !qi.includes(c)) || null;
  if (!qi.length || table.rows.length < 2) return { qi, kinds, sensitive, k, assessment: null, suggestion: null };
  const t = { cols: table.cols, rows: table.rows };
  return { qi, kinds, sensitive, k, assessment: assess(t, qi, { sensitive, k }), suggestion: suggest(t, qi, { k, kinds, sensitive }) };
}

const label = (kinds, c, step) => ((STEPS[kinds[c]] || STEPS.other).find(([s]) => s === step) || [, step])[1];

// Render into el. applied: {col: step} the tool has applied already (the table passed
// is the output after them). onApply(steps) / onUndo() are called from the buttons.
export function renderRiskPanel(el, table, { kept, applied = {}, onApply, onUndo, k = 5 } = {}) {
  const r = findRisk(table, { kept, k });
  const has = Object.keys(applied).length > 0;
  if (!r.assessment) {
    el.hidden = !has;
    if (has) el.innerHTML = `<p class="small-note">Generalized: ${Object.entries(applied).map(([c, s]) => `${esc(c)} → ${esc(s)}`).join(', ')}. <button type="button" class="link-btn" data-risk-undo>Undo</button></p>`;
    el.querySelector('[data-risk-undo]')?.addEventListener('click', () => onUndo?.());
    return r;
  }
  const a = r.assessment, s = r.suggestion;
  const ok = a.atRisk === 0 && !a.leaking;
  el.hidden = false;
  el.className = `risk-panel ${ok ? 'ok' : 'bad'}`;
  el.innerHTML = `
    <div class="rp-head"><strong>${ok ? 'No one stands out' : 'Someone could still be picked out'}</strong>
      <span class="rp-k" title="The smallest group of rows that share these values">k = ${a.k}</span></div>
    <p>The fakes hide names and emails, but ${r.qi.map((c) => `<code>${esc(c)}</code>`).join(', ')} ${r.qi.length === 1 ? 'is' : 'are'} kept as they are${r.sensitive ? `, next to <code>${esc(r.sensitive)}</code>` : ''}. ${esc(describe(a))}</p>
    ${!ok && s?.plan.length ? `<p class="rp-fix">Fix: ${s.plan.map((p) => `<b>${esc(p.column)}</b> to ${esc(p.label)}`).join(', ')}${s.reached ? ` (then every row has ${k - 1}+ look-alikes)` : ''}.
      <button type="button" class="ghost-btn small" data-risk-apply>Apply to the test data</button></p>` : ''}
    ${has ? `<p class="small-note">Generalized: ${Object.entries(applied).map(([c, st]) => `${esc(c)} → ${esc(label(r.kinds, c, st))}`).join(', ')}. <button type="button" class="link-btn" data-risk-undo>Undo</button></p>` : ''}`;
  el.querySelector('[data-risk-apply]')?.addEventListener('click', () => onApply?.({ ...applied, ...s.steps }));
  el.querySelector('[data-risk-undo]')?.addEventListener('click', () => onUndo?.());
  return r;
}
