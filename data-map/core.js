// Privacy data map: what each column of a dataset holds, how sure we are, and what
// to do with it. No DOM here, so tests/data-map.test.mjs runs it in Node.
//
// A column is judged on three kinds of evidence:
//   its name     "email", "dob", "ship_zip"
//   its values   a sample of distinct values run through the rules (and the AI model
//                for text, when it's loaded): how many values ARE an email, and how
//                many CONTAIN one
//   its shape    how unique it is, how long its values are
// Nothing in the outputs (contract, dbt schema, SQL, report) contains a value from
// the data: only names, counts and patterns.
import { detectRules, typeInfo } from '../engine.js?v=pt4';
import { quasiKind, isSensitive, assess, suggest, STEPS } from '../risk.js?v=pt4';
import { suggestRelations } from '../fake-data/related/core.js?v=pt4';

export const CONTRACT_VERSION = 1;

// ---------- categories ----------
// direct: identifies a person on its own. quasi: identifies in combination (see
// risk.js). sensitive: what must not leak about a person. key: a row ID that links
// tables. text: free text with personal data inside. secret: keys and passwords.
export const CATEGORIES = {
  direct: { label: 'Direct identifier', note: 'Names a person on its own.' },
  quasi: { label: 'Quasi-identifier', note: 'Names a person in combination with other columns.' },
  sensitive: { label: 'Sensitive', note: 'Harmful if linked back to a person.' },
  secret: { label: 'Secret', note: 'A password, key or token.' },
  text: { label: 'Free text', note: 'Personal data inside longer text.' },
  key: { label: 'Key', note: 'A unique ID that links rows and tables.' },
  none: { label: 'No personal data found', note: '' },
};
const SECRET_TYPES = /API_KEY|PASSWORD|PRIVATE_KEY|SECRET/;
const QUASI_TYPES = /DATE_OF_BIRTH|^DOB$/;
// Kinds that alone describe rather than identify (a place, a date): a rare one doesn't make
// a column "personal". Every other kind does, even in 1 value of 300.
const SOFT_TYPES = /^(LOC|LOCATION|GPE|DATE|TIME|DATE_TIME|DOB|DATE_OF_BIRTH|AGE|NRP|ORG|ORGANIZATION)$/;
const categoryOf = (type) => (SECRET_TYPES.test(type) ? 'secret' : QUASI_TYPES.test(type) ? 'quasi' : 'direct');

// Column-name hints for direct identifiers and secrets. First match wins.
const NAME_HINTS = [
  [/(^|_)(ssn|social_?security)($|_)|^sin$|national_?id|tax_?id|(^|_)tin($|_)/i, 'SSN'],
  [/e-?mail/i, 'EMAIL'],
  [/phone|mobile|(^|_)cell($|_)|(^|_)tel($|_)|telephone|(^|_)fax($|_)/i, 'PHONE'],
  [/card_?(no|num|number)?$|^cc(_|$)|^pan$|credit_?card/i, 'CREDIT_CARD'],
  [/iban/i, 'IBAN'],
  [/passport/i, 'PASSPORT'],
  [/driver|licen[cs]e_?(no|num|number)/i, 'DRIVER_LICENSE'],
  [/(^|_)(ip|ip_?addr(ess)?|client_?ip|remote_?addr)($|_)/i, 'IP_ADDRESS'],
  [/mac_?addr/i, 'MAC_ADDRESS'],
  [/street|address|addr(_|$)|ship_?to|bill_?to|(^|_)line_?[12]($|_)/i, 'ADDRESS'],
  [/^(full_?)?name$|first_?name|last_?name|given_?name|surname|family_?name|middle_?name|(customer|patient|contact|employee|user|client|member|account|card|holder)_?name|^person$|^contact$/i, 'PERSON'],
  [/user_?name|login|handle|screen_?name/i, 'USERNAME'],
  [/password|passwd|pwd|secret|api_?key|access_?key|token/i, 'PASSWORD'],
  [/(^|_)(mrn|medical_?record|npi|member_?id|policy_?(no|num|number)|account_?(no|num|number)|routing)($|_)/i, 'ID_NUMBER'],
  [/linkedin|twitter|facebook|instagram|profile_?url/i, 'PROFILE_URL'],
];
const ID_NAME = /(^|_)(id|key|uuid|guid|pk)$|^id$|_id$|(^|_)(ref|no|num|number|code)$/i;
const TEXT_NAME = /body|note|comment|message|description|subject|text|summary|transcript|remarks|feedback|reason/i;

// The shape of a value: digits -> 9, letters -> a/A, the rest kept. "C-1001" -> "A-9999".
export function shapeOf(v) {
  const s = String(v).trim();
  if (s.length > 40) return `text, ${s.split(/\s+/).length} words`;
  return s.replace(/[0-9]/g, '9').replace(/\p{Lu}/gu, 'A').replace(/\p{Ll}/gu, 'a').replace(/(.)\1{3,}/g, (m, c) => c.repeat(3) + '…');
}

// ---------- one column ----------
// values: the column's values (strings), all rows or a sample. stats (optional):
// { rows, nonEmpty, distinct } counted over the full data when only a sample is passed.
// modelSpans (optional): Map value -> spans from the AI model for text-like values.
export function profileColumn(name, values, { stats, modelSpans, maxSample = 300 } = {}) {
  const nonEmptyVals = values.map((v) => (v == null ? '' : String(v))).filter((v) => v.trim() !== '');
  const distinctVals = [...new Set(nonEmptyVals.map((v) => v.trim()))];
  const sample = distinctVals.slice(0, maxSample);
  const rows = stats?.rows ?? values.length;
  const nonEmpty = stats?.nonEmpty ?? nonEmptyVals.length;
  const distinct = stats?.distinct ?? distinctVals.length;
  // whole: values that ARE one item; contains: values with items inside. The model
  // reads only some values (modelSpans has an entry, maybe empty, for each one it
  // read), so its finds are also counted over just those: wholeModel / modelSeen.
  const whole = {}, contains = {}, wholeModel = {};
  let anyContains = 0, totalLen = 0, modelSeen = 0;
  for (const v of sample) {
    totalLen += v.length;
    let spans = detectRules(v);
    const m = modelSpans?.get(v);
    if (m) modelSeen++;
    if (m?.length) spans = mergeSpanLists(spans, m);
    if (!spans.length) continue;
    const covered = spans.reduce((n, s) => n + (s.end - s.start), 0);
    const top = spans.reduce((a, b) => (b.end - b.start > a.end - a.start ? b : a));
    if (spans.length === 1 && covered >= v.length * 0.8) {
      whole[top.type] = (whole[top.type] || 0) + 1;
      if (m) wholeModel[top.type] = (wholeModel[top.type] || 0) + 1;
    } else { anyContains++; for (const s of spans) contains[s.type] = (contains[s.type] || 0) + 1; }
  }
  const shapes = {};
  for (const v of sample.slice(0, 100)) { const s = shapeOf(v); shapes[s] = (shapes[s] || 0) + 1; }
  const topShape = Object.entries(shapes).sort((a, b) => b[1] - a[1])[0]?.[0] || '';
  return {
    name, rows, nonEmpty, distinct, sampled: sample.length,
    avgLength: sample.length ? totalLen / sample.length : 0,
    whole, contains, anyContains, wholeModel, modelSeen, shape: topShape,
    shapeShare: sample.length ? (shapes[topShape] || 0) / Math.min(100, sample.length) : 0,
    values: sample,          // kept in memory for the risk check and the UI; never exported
  };
}
function mergeSpanLists(a, b) {
  const out = [...a];
  for (const s of b) if (!out.some((x) => x.start < s.end && x.end > s.start)) out.push(s);
  return out.sort((x, y) => x.start - y.start);
}

// What a profiled column holds. Returns { category, type, kind, confidence, evidence, reasons }.
export function classify(p) {
  const n = p.sampled;
  const nameType = NAME_HINTS.find(([re]) => re.test(p.name))?.[1] || null;
  let [topType, topCount] = Object.entries(p.whole).sort((a, b) => b[1] - a[1])[0] || [null, 0];
  let valueShare = n ? topCount / n : 0, checked = n;
  // Names and places are found by the model, which read only some of the values.
  const [mType, mCount] = Object.entries(p.wholeModel || {}).sort((a, b) => b[1] - a[1])[0] || [null, 0];
  if (mType && p.modelSeen && mCount / p.modelSeen > valueShare) { topType = mType; topCount = mCount; checked = p.modelSeen; valueShare = mCount / p.modelSeen; }
  const containsShare = n ? p.anyContains / n : 0;
  const reasons = [];
  const say = (s) => reasons.push(s);
  const evidence = { sampled: n, matched: topCount, contains: p.anyContains, byName: nameType };
  const done = (category, type, confidence, extra = {}) => ({ category, type, confidence, evidence, reasons, kind: null, ...extra });
  const typeName = nounFor;

  if (!p.nonEmpty) {
    if (nameType) { say(`The name says ${typeName(nameType)}, but every value is empty`); return done(categoryOf(nameType), nameType, 'low'); }
    say('Every value is empty');
    return done('none', null, 'high');
  }
  // 1. The values themselves are personal data.
  // A place name on its own ("Cambridge") is a quasi-identifier, not an address.
  const placeOnly = topType && /ADDRESS|LOC/.test(topType) && p.values.slice(0, 100).every((v) => !/\d/.test(v)) && p.avgLength < 30;
  if (topType && valueShare >= 0.6 && placeOnly) {
    say(`${topCount} of ${checked} values the AI model read are places, without street numbers`);
    return done('quasi', null, 'high', { kind: 'location' });
  }
  if (topType && valueShare >= 0.6) {
    say(`${topCount} of ${checked} distinct values ${checked === n ? 'checked' : 'the AI model read'} ${topCount === 1 ? 'is' : 'are'} ${a(typeName(topType))}`);
    const agree = nameType && (nameType === topType || categoryOf(nameType) === categoryOf(topType));
    if (agree) say(`the name agrees`);
    const conf = valueShare >= 0.9 || agree ? 'high' : 'medium';
    if (QUASI_TYPES.test(topType)) return done('quasi', topType, conf, { kind: 'birth_date' });
    return done(categoryOf(topType), topType, conf);
  }
  // 2. Personal data inside longer text. (An address column whose values the model
  // reads in pieces, "12 Maple Ave" + "Cambridge", is still an address column.)
  if (nameType && containsShare >= 0.3 && p.contains[nameType] && !TEXT_NAME.test(p.name)) {
    say(`The column name suggests ${a(typeName(nameType))}, and ${p.anyContains} of ${n} distinct values checked contain one`);
    return done(categoryOf(nameType), nameType, containsShare >= 0.6 ? 'high' : 'medium');
  }
  if (containsShare >= 0.1 && (p.avgLength >= 20 || TEXT_NAME.test(p.name))) {
    const types = Object.entries(p.contains).sort((x, y) => y[1] - x[1]).map(([t]) => t);
    say(`${p.anyContains} of ${n} distinct values checked contain personal data (${types.slice(0, 4).map(typeName).join(', ')})`);
    return done('text', null, containsShare >= 0.3 ? 'high' : 'medium', { types });
  }
  // 3. The name says so (the rules see only names and addresses written in common forms).
  if (nameType) {
    say(`The column name suggests ${a(typeName(nameType))}`);
    if (topType) say(`${topCount} of ${n} distinct values checked look like ${a(typeName(topType))}`);
    const modelOnly = /PERSON|ADDRESS|USERNAME|LOCATION/.test(nameType);
    const looksRight = valueShare >= 0.3 || (modelOnly && p.avgLength < 60);
    if (!looksRight && n >= 10) say('but the values don\'t look like it, so check this one');
    return done(categoryOf(nameType), nameType, looksRight ? 'medium' : 'low');
  }
  // A direct identifier found in any value, even 1 in 300, is never "nothing personal":
  // the column is held for review and scrubbed, whatever the other values look like.
  const direct = {};
  for (const src of [p.whole, p.contains]) for (const [t, k] of Object.entries(src)) if (k && !SOFT_TYPES.test(t)) direct[t] = (direct[t] || 0) + k;
  const directN = Object.values(direct).reduce((s, k) => s + k, 0);
  if (directN) {
    const types = Object.entries(direct).sort((x, y) => y[1] - x[1]).map(([t]) => t);
    say(`${directN} of ${n} distinct values checked ${directN === 1 ? 'is or holds' : 'are or hold'} personal data (${types.slice(0, 4).map(typeName).join(', ')}), though most look ordinary, so check this column`);
    return done('text', null, 'low', { types, mixed: true });
  }
  // 4. A unique ID by its name ("visit_id" is a key, not a visit date).
  const unique = p.nonEmpty >= 10 && p.distinct >= p.nonEmpty * 0.98;
  if (unique && ID_NAME.test(p.name)) {
    say(`Every value is different (${p.distinct.toLocaleString('en-US')} distinct), like a key`);
    return done('key', null, 'high');
  }
  // 5. Quasi-identifiers and sensitive attributes.
  const kind = quasiKind(p.name, p.values);
  if (kind) {
    say(kindReason(kind, p));
    return done('quasi', null, 'medium', { kind });
  }
  if (isSensitive(p.name)) { say('The name suggests a sensitive attribute'); return done('sensitive', null, 'medium'); }
  // 6. A unique row ID by its shape ("C-1001").
  if (unique && p.shapeShare >= 0.9 && /^[Aa]{0,4}[-_]?9+$/.test(p.shape)) {
    say(`Every value is different (${p.distinct.toLocaleString('en-US')} distinct) and shaped like an ID`);
    return done('key', null, 'medium');
  }
  if (containsShare > 0) {
    say(`${p.anyContains} of ${n} distinct values checked contain something that looks like personal data`);
    return done('text', null, 'low', { types: Object.keys(p.contains) });
  }
  say(`Nothing personal in ${n} distinct ${n === 1 ? 'value' : 'values'} checked`);
  return done('none', null, n >= 20 ? 'high' : 'medium');
}
// "an email address", "an SSN", "a phone number"
const a = (w) => (/^[A-Z]{2,}/.test(w) ? (/^[AEFHILMNORSX]/.test(w) ? `an ${w}` : `a ${w}`) : /^[aeiou]/i.test(w) ? `an ${w}` : `a ${w}`);
const NOUNS = { Email: 'email address', Phone: 'phone number', Name: 'name', Address: 'street address', 'Card number': 'card number', 'Date of birth': 'date of birth' };
export function nounFor(t) { const n = typeInfo(t).name; return NOUNS[n] || (/^[A-Z]{2,}/.test(n) ? n : n.charAt(0).toLowerCase() + n.slice(1)); }
function kindReason(kind, p) {
  const label = { birth_date: 'a birth date', zip: 'a ZIP or postal code', age: 'an age', gender: 'gender', race: 'race or ethnicity', location: 'a place', occupation: 'a job', marital: 'marital status', date: 'a date' }[kind] || kind;
  return `Looks like ${label}: not identifying alone, but it narrows people down in combination`;
}

// ---------- actions ----------
// keep, drop, hash (same input -> same output, so joins survive), mask, generalize
// (with a risk.js step), scrub (formats inside free text).
export const ACTIONS = {
  keep: 'Keep', drop: 'Drop the column', hash: 'Pseudonymize (salted hash, joins still work)',
  mask: 'Mask (keep the last 4 or the domain)', generalize: 'Generalize', scrub: 'Scrub inside the text',
};
export function recommend(c, { isJoinKey = false } = {}) {
  if (c.category === 'key') return { action: 'hash', why: 'IDs can be looked up elsewhere; a salted hash keeps joins' };
  if (c.category === 'secret') return { action: 'drop', why: 'secrets have no analytic value' };
  if (c.category === 'text') return { action: 'scrub', why: 'keep the text, hide what is inside it' };
  if (c.category === 'quasi') {
    const ladder = STEPS[c.kind] || STEPS.other;
    return { action: 'generalize', step: ladder[0][0], why: 'coarser values keep the trend and hide the person' };
  }
  if (c.category === 'direct') {
    if (isJoinKey || /EMAIL|USERNAME|ID_NUMBER/.test(c.type)) return { action: 'hash', why: isJoinKey ? 'it links tables; a salted hash keeps the joins' : 'often used to count or join people; a salted hash keeps that' };
    if (/PHONE|CREDIT_CARD|IP_ADDRESS/.test(c.type)) return { action: 'mask', why: 'the last digits are enough to tell rows apart for support' };
    return { action: 'drop', why: 'rarely needed for analysis' };
  }
  return { action: 'keep', why: '' };
}

// ---------- the whole dataset ----------
// tables: [{ name, format, cols, rows, totalRows?, stats?: {col: {rows, nonEmpty, distinct}} }]
// relations: [{ from: [table, col], to: [table, col] }], found from matching values
// when not given (the same finder as the related-files workspace).
export function mapDataset(tables, { relations = null, modelSpans, k = 5 } = {}) {
  const profiled = tables.map((t) => t.cols.map((col, j) => {
    const p = profileColumn(col, t.rows.map((r) => r[j]), { stats: t.stats?.[col], modelSpans: modelSpans?.[t.name]?.[col] });
    return { name: col, profile: p, ...classify(p) };
  }));
  if (!relations) {
    const roles = {};
    tables.forEach((t, i) => { roles[t.name] = Object.fromEntries(profiled[i].map((c) => [c.name, roleFor(c)])); });
    relations = tables.length > 1 ? suggestRelations(tables, roles).filter((r) => plausibleJoin(tables, r)).map(({ from, to }) => ({ from, to })) : [];
  }
  const joinCols = new Set(relations.flatMap((r) => [r.from.join('.'), r.to.join('.')]));
  const out = { tables: [], relations };
  tables.forEach((t, i) => {
    const columns = profiled[i].map((c) => {
      const isJoinKey = joinCols.has(`${t.name}.${c.name}`);
      if (isJoinKey && c.category === 'none') { c.category = 'key'; c.confidence = 'medium'; c.reasons.push('it links to another table'); }
      const rec = recommend(c, { isJoinKey });
      return { ...c, joinKey: isJoinKey, action: rec.action, step: rec.step || null, why: rec.why };
    });
    const entry = { name: t.name, format: t.format || 'csv', rows: t.totalRows ?? t.rows.length, sampledRows: t.rows.length, sampleKind: t.firstRows ? 'first rows' : 'sample', columns };
    entry.risk = riskFor(t, entry, k);
    applyRiskPlan(entry);
    out.tables.push(entry);
  });
  return out;
}
// Row numbers collide by chance: patients.id 1..60 all appear in visits.id 1..150.
// A join whose names don't match is kept only when the child side repeats (a real
// foreign key) and isn't a plain counter.
function plausibleJoin(tables, { from: [ct, cc], to: [pt, pc] }) {
  const a = cc.toLowerCase(), b = pc.toLowerCase(), parent = pt.toLowerCase().replace(/s$/, '');
  if (a === b || a.endsWith(b) || a.replace(/_?id$/, '') === parent) return true;
  const t = tables.find((x) => x.name === ct), j = t.cols.indexOf(cc);
  const vals = t.rows.map((r) => String(r[j] ?? '').trim()).filter(Boolean);
  return new Set(vals).size < vals.length && !vals.every((v) => /^\d+$/.test(v));
}
// The related-files workspace's roles: what can link two tables.
const roleFor = (c) => (c.category === 'key' ? 'id' : ['EMAIL', 'USERNAME', 'PHONE'].includes(c.type) ? c.type : c.category === 'none' ? 'keep' : 'other');

// Quasi-identifiers get the generalization the risk check suggests, and are kept
// as they are when the check doesn't need them changed.
export function applyRiskPlan(entry) {
  const steps = entry.risk?.suggestion?.steps || {};
  for (const c of entry.columns) {
    if (c.category !== 'quasi') continue;
    if (steps[c.name]) {
      c.action = steps[c.name] === 'drop' ? 'drop' : 'generalize';
      c.step = steps[c.name] === 'drop' ? null : steps[c.name];
      c.why = `the risk check needs it ${steps[c.name] === 'drop' ? 'dropped' : `cut to ${stepLabel(c, steps[c.name])}`} to put every row in a group of ${entry.risk.k}+`;
    } else if (entry.risk?.qi.includes(c.name)) {
      c.action = 'keep'; c.step = null; c.why = `the risk check reaches groups of ${entry.risk.k}+ without changing it`;
    } else {
      c.action = 'keep'; c.step = null; c.why = 'not in the risk check; add it if it could be known about a person';
    }
  }
}
const stepLabel = (c, step) => ((STEPS[c.kind] || STEPS.other).find(([s]) => s === step) || [, step])[1];

// Risk on the quasi-identifiers the map found (not 'date' or 'occupation' unless asked).
export const DEFAULT_QI = new Set(['birth_date', 'zip', 'age', 'gender', 'race', 'location', 'marital']);
export function riskFor(t, entry, k = 5, qi = null, sensitive = undefined) {
  qi = qi || entry.columns.filter((c) => c.category === 'quasi' && DEFAULT_QI.has(c.kind)).map((c) => c.name);
  if (sensitive === undefined) sensitive = entry.columns.find((c) => c.category === 'sensitive')?.name || null;
  if (!qi.length) return { qi, sensitive, k, assessment: null, suggestion: null };
  const kinds = Object.fromEntries(entry.columns.filter((c) => qi.includes(c.name)).map((c) => [c.name, c.kind]));
  const table = { cols: t.cols, rows: t.rows };
  const assessment = assess(table, qi, { sensitive, k });
  const suggestion = suggest(table, qi, { k, kinds, sensitive });
  return { qi, sensitive, k, kinds, assessment, suggestion, sampled: t.rows.length < (t.totalRows ?? t.rows.length) };
}

// Totals for the summary tiles.
export function summary(map) {
  const cols = map.tables.flatMap((t) => t.columns);
  const by = (cat) => cols.filter((c) => c.category === cat).length;
  return {
    tables: map.tables.length, columns: cols.length, rows: map.tables.reduce((n, t) => n + t.rows, 0),
    personal: cols.filter((c) => !['none', 'key'].includes(c.category)).length,
    direct: by('direct'), quasi: by('quasi'), sensitive: by('sensitive'), text: by('text'), secret: by('secret'), keys: by('key'),
    lowConfidence: cols.filter((c) => c.confidence === 'low').length,
    atRisk: map.tables.reduce((n, t) => n + (t.risk?.assessment?.atRisk || 0), 0),
  };
}

// ---------- exports ----------
const ident = (s) => `"${String(s).replace(/"/g, '""')}"`;
const sqlStr = (s) => `'${String(s).replace(/'/g, "''")}'`;

// A data contract: one entry per column, with what it holds, how sure, why, and
// what to do. JSON Schema in data-map/contract.schema.json.
export function contract(map, { generatedAt = new Date().toISOString() } = {}) {
  return {
    $schema: 'https://chadtollison.github.io/privacy-tools/data-map/contract.schema.json',
    version: CONTRACT_VERSION,
    generated_at: generatedAt,
    generator: 'privacy-tools data map (https://chadtollison.github.io/privacy-tools/data-map/)',
    note: 'Column names, counts and patterns only. No values from the data are included.',
    relations: map.relations.map((r) => ({ from: { table: r.from[0], column: r.from[1] }, to: { table: r.to[0], column: r.to[1] } })),
    datasets: map.tables.map((t) => ({
      name: t.name, format: t.format, rows: t.rows, sampled_rows: t.sampledRows,
      columns: t.columns.map((c) => ({
        name: c.name,
        pii: {
          category: c.category, type: c.type, kind: c.kind || null, types_inside: c.types || [],
          confidence: c.confidence, reasons: c.reasons,
          evidence: { values_sampled: c.evidence.sampled, values_matched: c.evidence.matched, values_containing: c.evidence.contains, name_hint: c.evidence.byName },
        },
        profile: { non_empty: c.profile.nonEmpty, distinct: c.profile.distinct, pattern: c.category === 'none' || c.category === 'key' ? c.profile.shape : null },
        join_key: c.joinKey,
        action: { kind: c.action, step: c.action === 'generalize' ? c.step : null },
      })),
      risk: t.risk?.assessment ? {
        quasi_identifiers: t.risk.qi, sensitive: t.risk.sensitive, k_target: t.risk.k,
        k: t.risk.assessment.k, rows_at_risk: t.risk.assessment.atRisk, unique_rows: t.risk.assessment.unique, l: t.risk.assessment.l,
        computed_on: t.risk.sampled ? 'sample' : 'all rows',
      } : null,
    })),
  };
}

// dbt schema.yml with PII metadata on every column. The scrubpii dbt package's
// safe_select() macro reads meta.scrubpii to build the masking SQL.
export function dbtSchema(map) {
  const y = (s) => (/^[A-Za-z_][\w]*$/.test(s) ? s : JSON.stringify(s));
  const L = ['version: 2', '', 'models:'];
  for (const t of map.tables) {
    L.push(`  - name: ${y(t.name)}`, `    description: "Personal data map by privacy-tools; ${t.columns.filter((c) => !['none', 'key'].includes(c.category)).length} of ${t.columns.length} columns hold personal data."`, '    columns:');
    for (const c of t.columns) {
      L.push(`      - name: ${y(c.name)}`);
      const pii = !['none', 'key'].includes(c.category);
      if (pii || c.category === 'key') L.push(`        tags: [${pii ? 'pii' : 'key'}${c.category !== 'key' ? `, ${c.category}` : ''}]`);
      L.push('        meta:', '          scrubpii:', `            category: ${c.category}`);
      if (c.type) L.push(`            type: ${c.type}`);
      if (c.kind) L.push(`            kind: ${c.kind}`);
      L.push(`            confidence: ${c.confidence}`, `            action: ${c.action}`);
      if (c.action === 'generalize' && c.step) L.push(`            step: ${c.step}`);
      if (c.action === 'hash' && hashNormalize(c)) L.push(`            normalize: ${hashNormalize(c)}`);
    }
  }
  return L.join('\n') + '\n';
}

// SQL for one column under its action (DuckDB dialect; the dbt macros emit the same
// shapes for other warehouses). salt: a secret string, so hashes can't be reversed
// by hashing every possible email.
// How a hashed column is normalized first: emails ignore case, every other value is
// hashed exactly, so "AbC123" and "abc123" stay two different IDs.
export const hashNormalize = (c) => (c.normalize !== undefined ? c.normalize : c.type === 'EMAIL' ? 'lower' : null);
export function columnSql(c, { salt = 'change-me' } = {}) {
  const col = ident(c.name), v = `CAST(${col} AS VARCHAR)`, digits = `regexp_replace(${v}, '[^0-9]', '', 'g')`;
  switch (c.action) {
    case 'drop': return null;
    case 'hash': return hashNormalize(c) === 'lower' ? `sha256(${sqlStr(salt)} || lower(trim(${v})))` : `sha256(${sqlStr(salt)} || trim(${v}))`;
    case 'mask':
      if (c.type === 'EMAIL') return `'***@' || split_part(${v}, '@', 2)`;
      if (c.type === 'IP_ADDRESS') return `regexp_replace(${v}, '[.:][0-9a-fA-F]+$', '.0')`;
      if (/PHONE|CREDIT_CARD|SSN|IBAN|ID_NUMBER|ACCOUNT/.test(c.type || '')) return `CASE WHEN ${col} IS NULL THEN NULL ELSE '****' || right(${digits}, 4) END`;
      if (/PERSON/.test(c.type || '')) return `left(${v}, 1) || '***'`;
      return `regexp_replace(${v}, '[A-Za-z0-9]', '*', 'g')`;
    case 'generalize': {
      const step = c.step || 'drop';
      if (step === 'drop') return `'*'`;
      if (step === 'zip3' || step === 'zip2') return `CASE WHEN length(${digits}) >= ${step === 'zip3' ? 3 : 2} THEN left(${digits}, ${step === 'zip3' ? 3 : 2}) || '${step === 'zip3' ? '**' : '***'}' ELSE ${v} END`;
      const date = `COALESCE(TRY_CAST(${v} AS DATE), CAST(try_strptime(${v}, ['%m/%d/%Y', '%d.%m.%Y', '%B %d, %Y', '%b %d, %Y']) AS DATE))`;
      if (step === 'year') return `CAST(year(${date}) AS VARCHAR)`;
      if (step === 'month') return `strftime(${date}, '%Y-%m')`;
      if (step === 'decade') return `CAST(year(${date}) // 10 * 10 AS VARCHAR) || 's'`;
      const w = /^band(\d+)$/.exec(step)?.[1];
      if (w) { const lo = `CAST(floor(TRY_CAST(replace(${v}, ',', '') AS DOUBLE) / ${w}) * ${w} AS BIGINT)`; return `CAST(${lo} AS VARCHAR) || '-' || CAST(${lo} + ${w - 1} AS VARCHAR)`; }
      return v;
    }
    case 'scrub': {
      // Formats only: emails, card-like and SSN-like numbers, phone-like numbers.
      // Names inside text need the model: scrubpii in Python or the dbt plug-in.
      let e = v;
      e = `regexp_replace(${e}, '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}', '[EMAIL]', 'g')`;
      e = `regexp_replace(${e}, '\\b[0-9]{3}-[0-9]{2}-[0-9]{4}\\b', '[SSN]', 'g')`;
      e = `regexp_replace(${e}, '\\b(?:[0-9][ -]?){13,19}\\b', '[CREDIT_CARD]', 'g')`;
      e = `regexp_replace(${e}, '(?:\\+?1[ .-]?)?\\(?[0-9]{3}\\)?[ .-]?[0-9]{3}[ .-][0-9]{4}', '[PHONE]', 'g')`;
      return e;
    }
    default: return col;
  }
}

export function safeSql(map, { salt = 'change-me', schemaSuffix = '_safe' } = {}) {
  const L = [
    '-- Safe views generated by the privacy-tools data map (DuckDB SQL).',
    '-- Replace the salt with a secret of your own and keep it out of version control:',
    '-- the same salt gives the same hash, so joins between tables keep working.',
    '-- "scrub" only catches formats (emails, SSNs, card and phone numbers). Names in free',
    '-- text need scrubpii: pip install scrubpii, or the dbt plug-in.',
  ];
  for (const t of map.tables) {
    const cols = t.columns.map((c) => [c, columnSql(c, { salt })]).filter(([, e]) => e !== null);
    L.push('', `CREATE OR REPLACE VIEW ${ident(t.name + schemaSuffix)} AS`, 'SELECT');
    if (!cols.length) L.push('  NULL AS no_columns_kept');
    cols.forEach(([c, e], i) => L.push(`  ${e === ident(c.name) ? e : `${e} AS ${ident(c.name)}`}${i < cols.length - 1 ? ',' : ''}${c.action !== 'keep' ? `  -- ${c.action}${c.step ? ` (${c.step})` : ''}` : ''}`));
    L.push(`FROM ${ident(t.name)};`);
    const dropped = t.columns.filter((c) => c.action === 'drop').map((c) => c.name);
    if (dropped.length) L.push(`-- dropped: ${dropped.join(', ')}`);
  }
  return L.join('\n') + '\n';
}

// A recipe (see ../recipe.js): the map's actions as a file that `scrubpii recipe run`
// and the browser both apply. Column names and actions only.
export function makeRecipe(map, { unlisted = 'error' } = {}) {
  return {
    scrubpii_recipe: 1,
    generated_by: 'privacy-tools data map (https://chadtollison.github.io/privacy-tools/data-map/)',
    salt_env: 'SCRUBPII_SALT',
    unlisted,
    tables: Object.fromEntries(map.tables.map((t) => [t.name, {
      columns: Object.fromEntries(t.columns.map((c) => {
        const a = { action: c.action };
        if (c.action === 'generalize') a.step = c.step || 'drop';
        if (c.action === 'mask') a.type = c.type;
        if (c.action === 'hash' && hashNormalize(c)) a.normalize = hashNormalize(c);
        if (c.category !== 'none') a.holds = c.type || c.kind || c.category;
        return [c.name, a];
      })),
    }])),
  };
}

export function markdownReport(map) {
  const s = summary(map);
  const L = ['# Personal data map', '',
    `${s.tables} ${s.tables === 1 ? 'table' : 'tables'}, ${s.columns} columns, ${s.rows.toLocaleString('en-US')} rows. ` +
    `${s.personal} columns hold personal data: ${s.direct} direct identifiers, ${s.quasi} quasi-identifiers, ${s.sensitive} sensitive, ${s.text} free text, ${s.secret} secrets.`,
    '', 'No values from the data appear in this report.'];
  if (map.relations.length) L.push('', '**Joins:** ' + map.relations.map((r) => `\`${r.from.join('.')}\` → \`${r.to.join('.')}\``).join(', '));
  for (const t of map.tables) {
    L.push('', `## ${t.name}`, '', `${t.format.toUpperCase()}, ${t.rows.toLocaleString('en-US')} rows${t.sampledRows < t.rows ? ` (${t.sampledRows.toLocaleString('en-US')} sampled)` : ''}.`, '',
      '| Column | Holds | Confidence | Why | Action |', '|---|---|---|---|---|');
    for (const c of t.columns) {
      const holds = c.type ? `${CATEGORIES[c.category].label}: ${typeInfo(c.type).name}` : c.kind ? `${CATEGORIES[c.category].label}: ${c.kind.replace('_', ' ')}` : CATEGORIES[c.category].label;
      L.push(`| \`${c.name.replace(/\|/g, '\\|')}\` | ${holds} | ${c.confidence} | ${c.reasons.join('; ').replace(/\|/g, '\\|')} | ${c.action}${c.step ? ` (${c.step})` : ''} |`);
    }
    const r = t.risk;
    if (r?.assessment) {
      L.push('', `**Re-identification risk** on ${r.qi.map((q) => `\`${q}\``).join(', ')}${r.sampled ? ' (on a sample)' : ''}: k = ${r.assessment.k} (target ${r.k}), ${r.assessment.atRisk.toLocaleString('en-US')} rows in groups smaller than ${r.k}, ${r.assessment.unique.toLocaleString('en-US')} unique.`);
      if (r.suggestion?.plan.length) L.push(`Suggested: ${r.suggestion.plan.map((p) => `${p.column} → ${p.label}`).join(', ')}${r.suggestion.reached ? ` (every group then has ${r.k}+ rows)` : ''}.`);
    }
  }
  return L.join('\n') + '\n';
}

// A table name from a file name: "Customer Export (May).csv" -> "customer_export_may".
export function tableName(file, taken = new Set()) {
  let base = file.replace(/\.[^.]+$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'table';
  if (/^\d/.test(base)) base = `t_${base}`;
  let name = base, n = 2;
  while (taken.has(name)) name = `${base}_${n++}`;
  taken.add(name);
  return name;
}

// ---------- reading JSON ----------
// An array of objects, or one object per line (JSON Lines). Nested objects become
// dotted columns ("address.zip"); arrays are kept as JSON text.
export function parseJson(text) {
  const src = text.replace(/^\uFEFF/, '').trim();
  let records;
  if (src.startsWith('[')) records = JSON.parse(src);
  else if (src.startsWith('{') && !/\}\s*\n\s*\{/.test(src)) {
    const o = JSON.parse(src);
    // {"customers": [...]} -> the first array of objects inside
    const arr = Object.values(o).find((v) => Array.isArray(v) && v.length && typeof v[0] === 'object');
    records = arr || [o];
  } else records = src.split(/\r?\n/).filter((l) => l.trim()).map((l, i) => { try { return JSON.parse(l); } catch { throw new Error(`line ${i + 1} is not valid JSON`); } });
  if (!Array.isArray(records)) throw new Error('expected a list of records');
  const cols = [], seen = new Set(), rows = [];
  const flat = (o, prefix, out) => {
    for (const [k, v] of Object.entries(o)) {
      const key = prefix ? `${prefix}.${k}` : k;
      if (v && typeof v === 'object' && !Array.isArray(v)) flat(v, key, out);
      else out[key] = v == null ? '' : Array.isArray(v) ? JSON.stringify(v) : String(v);
    }
    return out;
  };
  const flats = records.filter((r) => r && typeof r === 'object').map((r) => flat(Array.isArray(r) ? { value: r } : r, '', {}));
  for (const f of flats) for (const k of Object.keys(f)) if (!seen.has(k)) { seen.add(k); cols.push(k); }
  for (const f of flats) rows.push(cols.map((c) => f[c] ?? ''));
  return { cols, rows };
}
