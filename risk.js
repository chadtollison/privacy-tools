// Re-identification risk for a table, after names and emails are gone.
//
// Columns like ZIP code, birth date and gender are "quasi-identifiers": none names
// anyone alone, but together they can. A table is k-anonymous when every
// combination of its quasi-identifiers is shared by at least k rows, so any one
// row hides among k-1 others. l-diversity adds that each such group must have at
// least l different values of a sensitive column (a diagnosis, a salary), or the
// group gives the value away even if nobody in it is named.
//
// No DOM here, so tests/risk.test.mjs runs it, and python/src/scrubpii/risk.py
// mirrors it (both run tests/fixtures/risk.json).

// ---------- which columns are quasi-identifiers ----------
// [kind, name pattern]. Order matters: the first match wins.
const QI_HINTS = [
  ['birth_date', /dob|birth|bday/i],
  ['zip', /zip|postal|postcode|post_code|plz/i],
  ['age', /(^|_)age($|_)|^age_?years$/i],
  ['gender', /gender|(^|_)sex($|_)/i],
  ['race', /race|ethnic/i],
  ['location', /(^|_)(city|town|county|state|province|region|country|nationality)($|_)/i],
  ['occupation', /occupation|job_?title|(^|_)title$|profession|employer/i],
  ['marital', /marital|married/i],
  ['date', /(^|_)(date|dt)($|_)|_at$|_on$|admitted|discharged|visit_?(date|dt|day|time)/i],
];
const SENSITIVE_HINTS = /diagnos|condition|disease|illness|icd|medication|drug|treatment|procedure|salary|income|wage|religio|politic|orientation|disabilit|hiv|pregnan|criminal|conviction|credit_?score|debt/i;

export function quasiKind(name, values = []) {
  const n = String(name).trim();
  const hit = QI_HINTS.find(([, re]) => re.test(n));
  if (hit) return hit[0];
  const vals = values.map((v) => String(v ?? '').trim()).filter(Boolean).slice(0, 300);
  if (vals.length < 5) return null;
  const share = (re) => vals.filter((v) => re.test(v)).length / vals.length;
  if (share(/^\d{5}(-\d{4})?$/) > 0.9 && /code|zip|post/i.test(n)) return 'zip';
  const distinct = new Set(vals.map((v) => v.toLowerCase()));
  if (distinct.size <= 3 && [...distinct].every((v) => /^(m|f|male|female|man|woman|x|nonbinary|non-binary|other|unknown)$/.test(v))) return 'gender';
  return null;
}
export const isSensitive = (name) => SENSITIVE_HINTS.test(String(name));

// ---------- generalizing values ----------
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
// [year, month (1-12), day] or null.
export function dateParts(v) {
  const p = rawDateParts(v);
  return p && (p[1] == null || (p[1] >= 1 && p[1] <= 12 && p[2] >= 1 && p[2] <= 31)) ? p : null;
}
function rawDateParts(v) {
  const s = String(v ?? '').trim();
  let m;
  if ((m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ].*)?$/.exec(s))) return [+m[1], +m[2], +m[3]];
  if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s))) return [+m[3], +m[1], +m[2]];
  if ((m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(s))) return [+m[3], +m[2], +m[1]];
  if ((m = /^([A-Za-z]{3,9})\.? (\d{1,2}),? (\d{4})$/.exec(s)) && MONTHS.includes(m[1].slice(0, 3).toLowerCase())) return [+m[3], MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()) + 1, +m[2]];
  if ((m = /^(\d{1,2}) ([A-Za-z]{3,9})\.? (\d{4})$/.exec(s)) && MONTHS.includes(m[2].slice(0, 3).toLowerCase())) return [+m[3], MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()) + 1, +m[1]];
  if ((m = /^(\d{4})$/.exec(s))) return [+m[1], null, null];
  return null;
}
const band = (n, w) => `${Math.floor(n / w) * w}-${Math.floor(n / w) * w + w - 1}`;
// Each step makes a column coarser. 'drop' removes it from the table (every row the same).
export const STEPS = {
  zip: [['zip3', 'first 3 digits'], ['zip2', 'first 2 digits'], ['drop', 'drop the column']],
  birth_date: [['month', 'month and year'], ['year', 'year only'], ['decade', '10-year band'], ['drop', 'drop the column']],
  date: [['month', 'month and year'], ['year', 'year only'], ['drop', 'drop the column']],
  age: [['band5', '5-year bands'], ['band10', '10-year bands'], ['band20', '20-year bands'], ['drop', 'drop the column']],
  gender: [['drop', 'drop the column']],
  race: [['drop', 'drop the column']],
  location: [['drop', 'drop the column']],
  occupation: [['drop', 'drop the column']],
  marital: [['drop', 'drop the column']],
  other: [['drop', 'drop the column']],
};
export function generalize(value, step) {
  const s = String(value ?? '').trim();
  if (!step || step === 'keep') return s;
  if (step === 'drop') return '*';
  if (!s) return '';
  if (step === 'zip3' || step === 'zip2') {
    const d = s.replace(/\D/g, '');
    const n = step === 'zip3' ? 3 : 2;
    return d.length >= n ? d.slice(0, n) + '*'.repeat(Math.max(0, Math.min(5, d.length) - n)) : s;
  }
  if (step === 'month' || step === 'year' || step === 'decade') {
    const p = dateParts(s);
    if (!p) return s;
    if (step === 'decade') return `${Math.floor(p[0] / 10) * 10}s`;
    if (step === 'year' || p[1] == null) return String(p[0]);
    return `${p[0]}-${String(p[1]).padStart(2, '0')}`;
  }
  if (/^band\d+$/.test(step)) {
    const t = s.replace(/,/g, '');
    return /^-?\d+(\.\d+)?$/.test(t) ? band(Math.floor(Number(t)), +step.slice(4)) : s;
  }
  return s;
}

// ---------- k-anonymity and l-diversity ----------
// table: { cols: [...], rows: [[...], ...] }. qi: column names. steps: {col: step}.
// sensitive: a column name or null. Values are compared trimmed and case-folded, and
// an empty value is a value of its own ("unknown" still narrows a group).
const keyOf = (row, idx, steps, cols) => idx.map((j) => generalize(row[j], steps[cols[j]]).toLowerCase()).join('\u0001');
export function assess(table, qi, { steps = {}, sensitive = null, k: target = 5 } = {}) {
  const idx = qi.map((c) => table.cols.indexOf(c));
  if (idx.some((j) => j < 0)) throw new Error(`no column named ${qi[idx.findIndex((j) => j < 0)]}`);
  const sj = sensitive == null ? -1 : table.cols.indexOf(sensitive);
  if (sensitive != null && sj < 0) throw new Error(`no column named ${sensitive}`);
  const groups = new Map();
  for (const row of table.rows) {
    const key = idx.length ? keyOf(row, idx, steps, table.cols) : '';
    let g = groups.get(key);
    if (!g) groups.set(key, g = { n: 0, values: new Set(), example: row });
    g.n++;
    if (sj >= 0) g.values.add(String(row[sj] ?? '').trim().toLowerCase());
  }
  const rows = table.rows.length;
  let k = Infinity, l = Infinity, unique = 0, atRisk = 0, leaking = 0;
  const sizes = new Map();
  for (const g of groups.values()) {
    k = Math.min(k, g.n);
    if (g.n === 1) unique++;
    if (g.n < target) atRisk += g.n;
    sizes.set(g.n, (sizes.get(g.n) || 0) + 1);
    if (sj >= 0) { l = Math.min(l, g.values.size); if (g.values.size === 1) leaking += g.n; }
  }
  if (!rows) { k = 0; l = 0; }
  // The smallest groups, described by their generalized values (shown on your screen only).
  const smallest = [...groups.values()].sort((a, b) => a.n - b.n).slice(0, 5)
    .map((g) => ({ n: g.n, values: Object.fromEntries(qi.map((c, i) => [c, generalize(g.example[idx[i]], steps[c])])) }));
  return {
    rows, groups: groups.size, k: k === Infinity ? 0 : k, target, unique, atRisk,
    atRiskShare: rows ? atRisk / rows : 0,
    l: sj >= 0 ? (l === Infinity ? 0 : l) : null, leaking: sj >= 0 ? leaking : null,
    sizes: [...sizes].sort((a, b) => a[0] - b[0]).map(([size, count]) => ({ size, groups: count })),
    smallest,
  };
}

// ---------- suggestions ----------
// Greedy: try making each quasi-identifier one step coarser, keep the change that
// puts the most rows into groups of at least k (then: merges the most groups, then:
// cuts the most distinct values from its column; ties go to the column listed
// first), and repeat until every group has k rows or
// nothing helps. Returns the plan and the result after each step, so the page can
// show "after rounding birth dates to the year, 14 rows are still at risk".
const distinct = (table, c, step) => { const j = table.cols.indexOf(c); return new Set(table.rows.map((r) => generalize(r[j], step).toLowerCase())).size || 1; };
export function suggest(table, qi, { k = 5, kinds = {}, sensitive = null, maxSteps = 12 } = {}) {
  const steps = {}, plan = [];
  let current = assess(table, qi, { steps, sensitive, k });
  const start = current;
  for (let i = 0; i < maxSteps && current.atRisk > 0; i++) {
    let best = null;
    for (const c of qi) {
      const ladder = STEPS[kinds[c] || quasiKind(c)] || STEPS.other;
      const at = ladder.findIndex(([s]) => s === steps[c]);
      // Any coarser rung may be tried; each rung skipped counts as a cost, so the
      // nearest rung that helps wins, but a rung that changes nothing ("decade" when
      // every year is already in one decade) can't block the way to a further one.
      for (let r = at + 1; r < ladder.length; r++) {
        const next = ladder[r];
        const trial = assess(table, qi, { steps: { ...steps, [c]: next[0] }, sensitive, k });
        // dropping costs more than coarsening, so it has to help more to win
        const cost = (r - at) + (next[0] === 'drop' ? 1 : 0);
        // Fewer rows at risk first, then fewer groups. When no single step frees a row
        // or merges a group yet (ZIP and birth date both still unique), a step that
        // makes its own column less specific is still progress.
        const before = distinct(table, c, steps[c]), after = distinct(table, c, next[0]);
        const gain = ((current.atRisk - trial.atRisk) * 1e6 + (current.groups - trial.groups) * 1e3 + (before - after) / before) / cost;
        if (gain > 0 && (!best || gain > best.gain)) best = { c, step: next[0], label: next[1], gain, trial };
      }
    }
    if (!best) break;
    steps[best.c] = best.step;
    current = best.trial;
    plan.push({ column: best.c, step: best.step, label: best.label, k: current.k, atRisk: current.atRisk, groups: current.groups });
  }
  // If k wasn't reached, steps after the last one that freed rows only lost detail.
  if (current.atRisk > 0) {
    let last = -1;
    plan.forEach((p, i) => { if (p.atRisk < (i ? plan[i - 1].atRisk : start.atRisk)) last = i; });
    plan.splice(last + 1);
    for (const c of Object.keys(steps)) delete steps[c];
    for (const p of plan) steps[p.column] = p.step;
    current = assess(table, qi, { steps, sensitive, k });
  }
  // Greedy can overshoot (drop a column early because it freed rows at once, when a
  // band would have done once another column was coarsened too). Walk each chosen
  // column back to the finest rung that leaves no more rows at risk.
  if (plan.length) {
    for (const c of qi) {
      if (!steps[c]) continue;
      const ladder = STEPS[kinds[c] || quasiKind(c)] || STEPS.other;
      for (const [rung] of [['keep'], ...ladder]) {
        if (rung === steps[c]) break;
        const trial = assess(table, qi, { steps: { ...steps, [c]: rung }, sensitive, k });
        if (trial.atRisk <= current.atRisk) { if (rung === 'keep') delete steps[c]; else steps[c] = rung; current = trial; break; }
      }
    }
    // The plan, as the final steps in the order they were first chosen.
    const order = [...new Set(plan.map((p) => p.column))].filter((c) => steps[c]);
    plan.length = 0;
    const so = {};
    for (const c of order) {
      so[c] = steps[c];
      const a = assess(table, qi, { steps: so, sensitive, k });
      const ladder = STEPS[kinds[c] || quasiKind(c)] || STEPS.other;
      plan.push({ column: c, step: steps[c], label: (ladder.find(([x]) => x === steps[c]) || [, steps[c]])[1], k: a.k, atRisk: a.atRisk, groups: a.groups });
    }
  }
  // What's left can be dropped as rows, if it's few of them.
  const dropRows = current.atRisk > 0 && current.atRisk <= Math.max(1, Math.floor(current.rows * 0.05)) ? current.atRisk : 0;
  return { start, steps, plan, result: current, dropRows, reached: current.atRisk === 0 };
}

// Apply generalization steps to a copy of the table ('drop' removes the column).
export function applySteps(table, steps) {
  const keep = table.cols.map((c) => steps[c] !== 'drop');
  return {
    ...table,
    cols: table.cols.filter((_, j) => keep[j]),
    rows: table.rows.map((r) => r.map((v, j) => (steps[table.cols[j]] ? generalize(v, steps[table.cols[j]]) : v)).filter((_, j) => keep[j])),
  };
}

// Plain-English summary of an assessment.
export function describe(a) {
  if (!a.rows) return 'The table is empty.';
  const pct = (x) => `${(x * 100).toFixed(x < 0.01 && x > 0 ? 1 : 0)}%`;
  let s = a.atRisk
    ? `${a.atRisk.toLocaleString('en-US')} of ${a.rows.toLocaleString('en-US')} rows (${pct(a.atRiskShare)}) share their combination with fewer than ${a.target - 1} other rows`
    : `Every row shares its combination with at least ${a.target - 1} other rows`;
  if (a.unique) s += `, and ${a.unique.toLocaleString('en-US')} ${a.unique === 1 ? 'row is' : 'rows are'} the only one with ${a.unique === 1 ? 'its' : 'their'} combination`;
  s += '.';
  if (a.l != null && a.leaking) s += ` In ${a.leaking.toLocaleString('en-US')} rows, everyone in the group has the same sensitive value, so the group gives it away.`;
  return s;
}
