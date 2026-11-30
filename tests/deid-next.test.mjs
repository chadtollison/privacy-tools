// De-Identifier: SSNs in every format, health-data mode, batches with one key, review,
// and the risk fix. Same exact detector as deid.test.mjs: the rules plus a name list.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { detectRules } from '../engine.js?v=pt4';
import { ssnSpans } from '../de-identify/ssn.js';
import { findDates, shiftDate, offsetFor, oneWayEdits, zip3 } from '../de-identify/health.js';
import { deidentify, deidentifyBatch, reidentify, lockKey, unlockKey, scanFile, planAll, build, tableOf } from '../de-identify/core.js';
import { findRisk } from '../risk-panel.js';

const NAMES = ['Maria Lopez', 'Tom Baker', 'Priya Raman', 'James Carter'];
async function detect(text) {
  const spans = detectRules(text).map((s) => ({ start: s.start, end: s.end, text: s.text, type: s.type }));
  for (const n of NAMES) for (const m of text.matchAll(new RegExp(n, 'g'))) spans.push({ start: m.index, end: m.index + n.length, text: n, type: 'PERSON' });
  return spans.sort((a, b) => a.start - b.start);
}
const noRules = async (text) => (await detect(text)).filter((s) => s.type === 'PERSON');
const enc = (s) => new TextEncoder().encode(s);
const dec = (b) => new TextDecoder().decode(b);
const FIX = new URL('./fixtures/deid/', import.meta.url);

// ---------------------------------------------------------------- SSNs
test('SSNs: every case in the shared fixture', () => {
  const { cases } = JSON.parse(readFileSync(new URL('ssn.json', FIX), 'utf8'));
  for (const c of cases) assert.deepEqual(ssnSpans(c.text).map((s) => s.text), c.ssn, c.text);
});

test('SSNs are replaced even when the detector finds none of them', async () => {
  const { cases } = JSON.parse(readFileSync(new URL('ssn.json', FIX), 'utf8'));
  const text = cases.map((c) => c.text).join('\n');
  const r = await deidentify('ssns.txt', enc(text), { detect: async () => [] });
  const out = dec(r.bytes);
  for (const c of cases) for (const v of c.ssn) assert.ok(!out.includes(v), `${v} is still in the copy`);
  assert.match(out, /SSN_\d{3}/);
  // A bare last-4 is replaced where it was found, not everywhere: "2468" elsewhere stays.
  const r2 = await deidentify('t.txt', enc('SSN ending in 2468.\nRoom 2468 is free.'), { detect: async () => [] });
  assert.match(dec(r2.bytes), /^SSN ending in SSN_001\.\nRoom 2468 is free\.$/);
  const back = await reidentify(r.outName, r.bytes, r.payload);
  assert.equal(dec(back.bytes), text);
});

test('SSN wins over a detector find that only overlaps it', async () => {
  const wrong = async (t) => { const i = t.indexOf('536'); return i < 0 ? [] : [{ start: i - 4, end: i + 7, text: t.slice(i - 4, i + 7), type: 'PHONE' }]; };
  const r = await deidentify('t.txt', enc('id: 536-22-8170 ok'), { detect: wrong });
  assert.equal(dec(r.bytes), 'id: SSN_001 ok');
});

test('CSV: an "_ssn" column of plain 9-digit numbers is hidden whole', async () => {
  const csv = 'id,patient_ssn,amount\n1,536228170,10\n2,412551234,20\n';
  const r = await deidentify('s.csv', enc(csv), { detect: async () => [] });
  assert.equal(dec(r.bytes), 'id,patient_ssn,amount\n1,SSN_001,10\n2,SSN_002,20\n');
});

// ---------------------------------------------------------------- health mode
test('dates: every common format is found, and a shift keeps the format', () => {
  const t = 'On 2024-03-05, 03/12/1984, 3/9/24, 12.03.1984, March 12, 1984, Mar. 3rd 2020, 12 March 1984 and 1st Sept 2020. Not 2024-13-01 or 1.2.3.';
  const got = findDates(t, { pivot: 2026 }).map((d) => d.text);
  assert.deepEqual(got, ['2024-03-05', '03/12/1984', '3/9/24', '12.03.1984', 'March 12, 1984', 'Mar. 3rd 2020', '12 March 1984', '1st Sept 2020']);
  const sh = findDates(t, { pivot: 2026 }).map((d) => shiftDate(d, 30));
  assert.deepEqual(sh, ['2024-04-04', '04/11/1984', '04/08/2024', '11.04.1984', 'April 11, 1984', 'April 2nd 2020', '11 April 1984', '1st October 2020']);
  // Shift mode first writes dates one way (02/04/2024, March), so every shift moves back exactly.
  let t2 = t;
  for (const e of oneWayEdits(t, { dates: 'shift', now: 2026 }).reverse()) t2 = t2.slice(0, e.start) + e.to + t2.slice(e.end);
  assert.match(t2, /, 03\/09\/2024, .*March 3rd 2020.*1st September 2020/);
  for (let d = -365; d <= 365; d++) {
    let s2 = t2; for (const x of findDates(t2, { pivot: 2026 }).reverse()) s2 = s2.slice(0, x.start) + shiftDate(x, d) + s2.slice(x.end);
    let back = s2; for (const x of findDates(s2, { pivot: 2026 }).reverse()) back = back.slice(0, x.start) + shiftDate(x, -d) + back.slice(x.end);
    assert.equal(back, t2, `shift ${d}`);
  }
});

test('one-way rules: ZIP to 3 digits (low-population areas to 000), ages over 89, month-year, birth dates of the very old', () => {
  const t = 'Cambridge, MA 02139-1234; zip 03601; ZIP: 90210. A 92-year-old, aged 95, age 45, 101 yrs. Since March 2020. Born 1930-01-02. Seen 2024-03-05.';
  const counts = {};
  const e = oneWayEdits(t, { dates: 'year', now: 2026, counts });
  let out = t;
  for (const x of e.slice().reverse()) out = out.slice(0, x.start) + x.to + out.slice(x.end);
  assert.equal(out, 'Cambridge, MA 021**; zip 000**; ZIP: 902**. A 90+-year-old, aged 90+, age 45, 90+ yrs. Since 2020. Born 1936 or earlier. Seen 2024.');
  assert.deepEqual(counts, { birth90: 1, year: 1, monthYear: 1, age: 3, zip: 3 });
  assert.equal(zip3('05901'), '000**');
});

const VISITS = `patient,dob,zip,age,visit_date,notes
Maria Lopez,1984-03-12,02139,40,2024-01-05,"SSN 536-22-8170; seen 01/05/2024"
Maria Lopez,1984-03-12,02139,40,2024-02-04,follow-up
Tom Baker,1931-07-01,03601,93,2024-01-20,"ZIP 03601, aged 93"
`;

test('health mode, shift: each person moves by one offset, so intervals stay true, and the key moves them back', async () => {
  const r = await deidentify('visits.csv', enc(VISITS), { detect, health: { dates: 'shift' }, now: 2026 });
  const out = dec(r.bytes), t = tableOf(r.file, r.texts);
  assert.doesNotMatch(out, /Maria|Tom Baker|536-22-8170|02139|03601|1984-03-12|01\/05\/2024/);
  // Maria's two visits are still 30 days apart; Tom's ages and birth date are cut, one-way.
  const [a, b] = t.rows.slice(0, 2).map((row) => new Date(row[4]));
  assert.equal((b - a) / 864e5, 30);
  assert.deepEqual(t.rows[2].slice(1, 4), ['1936 or earlier', '000**', '90+']);
  assert.equal(t.rows[0][2], '021**');
  // The note's date moves with its row.
  assert.ok(out.includes(`seen ${new Date(t.rows[0][4]).toISOString().slice(5, 7)}/`));
  assert.equal(r.payload.version, 2);
  assert.equal(r.payload.shift.personColumn, 'patient');
  const days = await offsetFor(r.payload.health.secret, 'Maria Lopez');
  assert.equal((new Date(t.rows[0][4]) - new Date('2024-01-05')) / 864e5, days);
  const locked = await lockKey(r.payload, 'correct horse battery', { iterations: 1000 });
  assert.equal(JSON.parse(locked).version, 2);
  const back = await reidentify(r.outName, r.bytes, await unlockKey(locked, 'correct horse battery'));
  // Everything comes back except the one-way cuts.
  const want = VISITS.replace(/02139/g, '021**').replace('1931-07-01,03601,93', '1936 or earlier,000**,90+').replace('ZIP 03601, aged 93', 'ZIP 000**, aged 90+');
  assert.equal(dec(back.bytes), want);
  assert.equal(back.unshifted, 6);
  assert.deepEqual(back.oneWay, r.payload.oneWay);
});

test('health mode, year only: dates become years (Safe Harbor), and the key brings back the rest', async () => {
  const r = await deidentify('visits.csv', enc(VISITS), { detect, health: { dates: 'year' }, now: 2026 });
  const t = tableOf(r.file, r.texts);
  assert.deepEqual(t.rows.map((x) => x[4]), ['2024', '2024', '2024']);
  assert.equal(t.rows[0][1], '1984');
  assert.equal(r.payload.version, 1, 'nothing to shift back: an older reader can open it');
  assert.equal(r.payload.health.secret, undefined);
  const back = await reidentify(r.outName, r.bytes, r.payload);
  assert.match(dec(back.bytes), /^patient,dob,zip,age,visit_date,notes\nMaria Lopez,1984,021\*\*,40,2024,"SSN 536-22-8170; seen 2024"/);
});

test('health mode in a letter: the dates follow the person it names most', async () => {
  const letter = 'Patient Maria Lopez, born 1984-03-12, seen 2024-01-05 by Tom Baker.\nMaria Lopez returns on January 19, 2024.\n';
  const r = await deidentify('letter.txt', enc(letter), { detect, health: { dates: 'shift' }, now: 2026, secret: btoa('s'.repeat(32)) });
  assert.equal(r.payload.shift.docPerson, 'Maria Lopez');
  const csv = await deidentify('v.csv', enc('patient,visit\nMaria Lopez,2024-01-05\n'), { detect, health: { dates: 'shift' }, now: 2026, secret: btoa('s'.repeat(32)) });
  // Same secret, same person: the same shift in the letter and in the table.
  const inLetter = findDates(dec(r.bytes))[1].text, inTable = tableOf(csv.file, csv.texts).rows[0][1];
  assert.equal(inLetter, inTable);
  assert.equal(dec((await reidentify(r.outName, r.bytes, r.payload)).bytes), letter);
});

// ---------------------------------------------------------------- batches
test('batch: one key, the same person gets the same stand-in in every file', async () => {
  const files = [
    { name: 'clinic/visits.csv', bytes: enc('patient,phone\nMaria Lopez,312-555-0147\nTom Baker,312-555-0199\n') },
    { name: 'clinic/notes/letter.txt', bytes: enc('Dear Tom Baker, Maria Lopez (312-555-0147) is better. Lopez says thanks.\n') },
    { name: 'clinic/broken.docx', bytes: new Uint8Array(10) },
  ];
  const b = await deidentifyBatch(files, { detect });
  assert.deepEqual(b.failed.map((f) => f.name), ['clinic/broken.docx']);
  assert.equal(b.results.length, 2);
  const maria = b.entries.find((e) => e.real === 'Maria Lopez').standIn;
  for (const r of b.results) assert.ok(dec(r.bytes).includes(maria), r.name);
  assert.equal(b.entries.filter((e) => e.real === 'Maria Lopez').length, 1);
  assert.equal(b.payload.batch, true);
  assert.deepEqual(b.payload.files.map((f) => f.output.name), ['clinic/visits.deidentified.csv', 'clinic/notes/letter.deidentified.txt']);
  const locked = await lockKey(b.payload, 'correct horse battery', { iterations: 1000 });
  const payload = await unlockKey(locked, 'correct horse battery');
  for (const [i, r] of b.results.entries()) {
    const back = await reidentify(r.outName.split('/').pop(), r.bytes, payload);
    assert.equal(dec(back.bytes), dec(files[i].bytes));
    assert.equal(back.restoredOriginal, true);
  }
});

test('batch with health mode: shifts agree across files for the same person', async () => {
  const files = [
    { name: 'a.csv', bytes: enc('patient_id,visit\nP-77,2024-01-05\n') },
    { name: 'b.csv', bytes: enc('patient_id,lab_date\nP-77,2024-01-07\nP-78,2024-01-07\n') },
  ];
  const b = await deidentifyBatch(files, { detect, health: { dates: 'shift' }, now: 2026 });
  const da = new Date(tableOf(b.results[0].file, b.results[0].texts).rows[0][1]);
  const rows = tableOf(b.results[1].file, b.results[1].texts).rows;
  assert.equal((new Date(rows[0][1]) - da) / 864e5, 2);
  for (const [i, r] of b.results.entries()) assert.equal(dec((await reidentify(r.outName, r.bytes, b.payload)).bytes), dec(files[i].bytes));
});

// ---------------------------------------------------------------- review
test('review: rejecting a value leaves it everywhere, adding one replaces it everywhere', async () => {
  const text = 'Maria Lopez met Tom Baker at Northside Clinic. Northside Clinic called Maria Lopez.';
  const scan = await scanFile('n.txt', enc(text), { detect });
  const plans = planAll([scan], { reject: new Set(['Tom Baker']), add: [{ text: 'Northside Clinic', type: 'ORGANIZATION' }] });
  const { results, entries } = await build([scan], plans, {});
  const out = dec(results[0].bytes);
  assert.match(out, /^PERSON_001 met Tom Baker at ORGANIZATION_001\. ORGANIZATION_001 called PERSON_001\.$/);
  assert.ok(!entries.some((e) => e.real === 'Tom Baker' || e.real === 'Baker'));
  assert.equal(plans[0][0].filter((s) => s.added).length, 2);
  // An added value inside something found already wins over the overlap.
  const p2 = planAll([scan], { add: [{ text: 'Lopez met Tom', type: 'OTHER' }] });
  assert.ok(p2[0][0].some((s) => s.text === 'Lopez met Tom'));
});

// ---------------------------------------------------------------- risk
test('risk: quasi-identifiers left in a table are flagged, and the fix is applied one-way', async () => {
  const rows = ['patient,age,gender,zip,diagnosis'];
  const people = [['Maria Lopez', 61, 'F', '02139'], ['Tom Baker', 34, 'M', '02139'], ['Priya Raman', 35, 'F', '02141'], ['James Carter', 36, 'M', '02142']];
  for (let i = 0; i < 12; i++) { const [n, a, g, z] = people[i % 4]; rows.push(`${n},${a + (i % 3)},${g},${z},flu`); }
  const csv = rows.join('\n') + '\n';
  const r = await deidentify('t.csv', enc(csv), { detect });
  const table = tableOf(r.file, r.texts), stand = new Set(r.entries.map((e) => e.standIn));
  const kept = (c) => { const j = table.cols.indexOf(c); return !table.rows.some((row) => stand.has(row[j])); };
  const risk = findRisk(table, { kept, k: 5 });
  assert.deepEqual(risk.qi, ['age', 'gender', 'zip']);
  assert.ok(risk.assessment.atRisk > 0);
  assert.ok(risk.suggestion.plan.length);
  const fixed = await deidentify('t.csv', enc(csv), { detect, fix: risk.suggestion.steps });
  const t2 = tableOf(fixed.file, fixed.texts);
  assert.equal(findRisk(t2, { kept, k: 5 }).assessment.atRisk, 0);
  assert.ok(fixed.payload.oneWay.generalized > 0);
});

test('a batch key made by `scrubpii deidentify --health` opens here and moves the dates back', async () => {
  const payload = await unlockKey(readFileSync(new URL('from-python-batch.key.json', FIX), 'utf8'), 'fixture passphrase');
  assert.equal(payload.batch, true);
  for (const name of ['health.csv', 'letter.txt']) {
    const out = name.replace('.', '.deidentified.');
    const back = await reidentify(out, readFileSync(new URL(`from-python-batch/${out}`, FIX)), payload);
    assert.equal(back.matches, true, name);
    assert.equal(dec(back.bytes), readFileSync(new URL(`expected.${name}`, FIX), 'utf8'), name);
  }
});
