// Related-files workspace: the logic, with no DOM so tests/related.test.mjs can run it.
// Several CSV files that point at each other (customers, orders, tickets) get the same
// fake value for the same real value everywhere, so IDs, keys and joins keep working.
import { fakeFor, emailLike, setFakeSeed } from '../../engine.js?v=pt4';

// ---------- CSV ----------
export const DELIMITERS = [',', '\t', ';', '|'];
// Split CSV text into records, quote-aware: a delimiter or line break inside quotes
// is part of the value. Stops after `max` records when given.
function records(src, delim, max = Infinity) {
  const rows = []; let row = [], cell = '', q = false, quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (q) { if (c === '"' && src[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"' && !cell) { q = true; quoted = true; }
    else if (c === delim) { row.push(cell); cell = ''; quoted = false; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = ''; quoted = false;
      if (rows.length >= max) return { rows, open: false };
    } else cell += c;
  }
  if (cell || quoted || row.length) { row.push(cell); rows.push(row); }
  return { rows, open: q };
}
// Which delimiter the file uses: the one that splits the first records (read
// quote-aware, so "last, first" in a quoted header doesn't count) into the same
// number of columns, more than one. Ties go to more columns, then to the comma.
export function sniffDelimiter(src) {
  let best = { d: ',', score: -1 };
  for (const d of DELIMITERS) {
    const { rows } = records(src, d, 25);
    const sample = rows.filter((r) => !(r.length === 1 && r[0] === ''));
    if (!sample.length) continue;
    const n = sample[0].length;
    if (n < 2) continue;
    const same = sample.filter((r) => r.length === n).length / sample.length;
    const score = same * 1000 + Math.min(n, 999);
    if (score > best.score) best = { d, score };
  }
  return best.d;
}
// Header names, each unique. A repeat gets the first free "_2", "_3"… checked against
// every name in the header, so "name,name,name_2" becomes "name,name_3,name_2".
export function uniqueHeaders(header) {
  const names = header.map((h, i) => h.trim() || `column_${i + 1}`);
  const taken = new Set(), firsts = new Set(names), out = [];
  for (const h of names) {
    if (!taken.has(h)) { taken.add(h); out.push(h); continue; }
    let n = 2; while (taken.has(`${h}_${n}`) || firsts.has(`${h}_${n}`)) n++;
    taken.add(`${h}_${n}`); out.push(`${h}_${n}`);
  }
  return out;
}
// opts.delim: ',', '\t', ';' or '|' to skip sniffing.
export function parseCsv(src, opts = {}) {
  src = src.replace(/^\uFEFF/, '');
  const delim = DELIMITERS.includes(opts.delim) ? opts.delim : sniffDelimiter(src);
  const { rows, open } = records(src, delim);
  while (rows.length && rows[rows.length - 1].every((c) => c === '')) rows.pop();
  if (open) throw new Error('a quoted value never ends');
  // Two columns with one name would be ambiguous in relationships: number the repeats.
  const cols = uniqueHeaders(rows.shift() || []);
  let ragged = 0;
  const body = rows.map((r) => {
    if (r.length !== cols.length) ragged++;
    const out = r.slice(0, cols.length);
    while (out.length < cols.length) out.push('');
    return out;
  });
  return { cols, rows: body, delim, ragged };
}
const cell = (v, d) => (v.includes(d) || /["\n\r]/.test(v) || /^\s|\s$/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
export const toCsv = (t) => [t.cols, ...t.rows].map((r) => r.map((v) => cell(v, t.delim || ',')).join(t.delim || ',')).join('\r\n') + '\r\n';

// ---------- what each column holds ----------
export const ROLES = [
  ['keep', 'Keep as is'], ['id', 'ID (keep, or re-key)'], ['date', 'Date (can shift)'], ['text', 'Free text (find inside)'],
  ['PERSON', 'Name'], ['EMAIL', 'Email'], ['PHONE', 'Phone'], ['ADDRESS', 'Street address'], ['LOCATION', 'City / place'],
  ['DATE_OF_BIRTH', 'Date of birth'], ['SSN', 'SSN'], ['CREDIT_CARD', 'Card number'], ['IBAN', 'IBAN'], ['IP_ADDRESS', 'IP address'], ['USERNAME', 'Username'],
];
const NAME_HINTS = [
  [/(^|_)(id|key|no|number|num|ref|code)$|^id$|_id$/i, 'id'],
  [/dob|birth/i, 'DATE_OF_BIRTH'], [/ssn|social/i, 'SSN'], [/e-?mail/i, 'EMAIL'], [/phone|mobile|cell|tel(ephone)?$/i, 'PHONE'],
  [/card|^cc$|^pan$/i, 'CREDIT_CARD'], [/iban/i, 'IBAN'], [/(^|_)ip(_|$)|ip_?addr/i, 'IP_ADDRESS'],
  [/street|address|addr|ship_?to|bill_?to/i, 'ADDRESS'], [/^city$|_city$|town/i, 'LOCATION'],
  [/^(full_?)?name$|first_?name|last_?name|customer_?name|contact|^person$|agent$/i, 'PERSON'], [/user_?name|login|handle/i, 'USERNAME'],
  [/date|_at$|_on$|time|created|updated|opened|closed|shipped/i, 'date'],
  [/body|note|comment|message|description|subject|text|summary/i, 'text'],
];
export function guessRole(name, values) {
  const hint = NAME_HINTS.find(([re]) => re.test(name))?.[1];
  const vals = values.filter((v) => v.trim()).slice(0, 200);
  if (hint === 'id' && /card|phone/i.test(name)) return /card/i.test(name) ? 'CREDIT_CARD' : 'PHONE';
  if (hint) return hint === 'date' && vals.length && vals.filter((v) => parseDate(v)).length < vals.length * 0.8 ? 'keep' : hint;
  if (!vals.length) return 'keep';
  const share = (re) => vals.filter((v) => re.test(v.trim())).length / vals.length;
  if (share(/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i) > 0.8) return 'EMAIL';
  if (vals.filter((v) => parseDate(v)).length / vals.length > 0.8) return 'date';
  if (share(/\s/) > 0.5 && vals.some((v) => v.length > 40)) return 'text';
  return 'keep';
}

// ---------- relationships ----------
// A relationship is { from: [table, col], to: [table, col] }: from's values point at to's.
// The same value written two ways is still the same value: emails ignore case, and
// phone, card and SSN numbers ignore spacing and dashes.
const DIGITS = /PHONE|CREDIT_CARD|CARD|SSN/;
const norm = (v, role) => (role === 'EMAIL' ? v.trim().toLowerCase() : DIGITS.test(role) ? v.replace(/\D/g, '') || v.trim() : v.trim());
// Put new digits into an old layout: "(312) 555-0147" + "2025550123" -> "(202) 555-0123".
const reshape = (orig, fake) => { const d = fake.replace(/\D/g, ''); if (d.length !== orig.replace(/\D/g, '').length) return fake; let i = 0; return orig.replace(/\d/g, () => d[i++]); };
export function suggestRelations(tables, roles) {
  const out = [];
  const colVals = (t, c) => { const j = t.cols.indexOf(c); return t.rows.map((r) => r[j]).filter((v) => v && v.trim()); };
  for (const parent of tables) for (const pc of parent.cols) {
    const role = roles[parent.name]?.[pc];
    if (!['id', 'EMAIL', 'USERNAME', 'PHONE'].includes(role)) continue;
    const pv = colVals(parent, pc).map((v) => norm(v, role));
    const pset = new Set(pv);
    if (pv.length < 2 || pset.size !== pv.length) continue;   // a parent column must be a key: every value once
    for (const child of tables) {
      if (child === parent) continue;
      for (const cc of child.cols) {
        if (roles[child.name]?.[cc] !== role && !(role === 'id' && roles[child.name]?.[cc] === 'keep')) continue;
        const cv = colVals(child, cc).map((v) => norm(v, role));
        if (!cv.length) continue;
        const hit = cv.filter((v) => pset.has(v)).length / cv.length;
        const named = cc.toLowerCase() === pc.toLowerCase() || cc.toLowerCase().endsWith(pc.toLowerCase()) || cc.toLowerCase().replace(/_?id$/, '') === parent.name.toLowerCase().replace(/s$/, '');
        if (hit >= 0.8 && (named || new Set(cv).size >= 3)) {
          out.push({ from: [child.name, cc], to: [parent.name, pc], match: hit, auto: true });
        }
      }
    }
  }
  // Drop the reverse of a link already found (a 1:1 pair shows up both ways).
  return out.filter((r, i) => !out.slice(0, i).some((s) => s.from[0] === r.to[0] && s.from[1] === r.to[1] && s.to[0] === r.from[0] && s.to[1] === r.from[1]));
}

// Columns joined by relationships form one group, and one group shares one role and one map.
export function groups(tables, relations) {
  const parent = new Map();
  const id = (t, c) => `${t}\u0000${c}`;
  const find = (x) => { while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x))); x = parent.get(x); } return x; };
  for (const t of tables) for (const c of t.cols) parent.set(id(t.name, c), id(t.name, c));
  for (const r of relations) { const a = find(id(...r.from)), b = find(id(...r.to)); if (a !== b) parent.set(a, b); }
  return (t, c) => find(id(t, c));
}

// ---------- dates ----------
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
export function parseDate(s) {
  const v = s.trim(); let m;
  if ((m = /^(\d{4})-(\d{2})-(\d{2})(?:([T ])(\d{2}):(\d{2})(?::(\d{2})(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/.exec(v))) {
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[5] || 0), +(m[6] || 0), +(m[7] || 0)));
    if (d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) return null;
    return { d, fmt: (x) => `${x.toISOString().slice(0, 10)}${m[4] ? `${m[4]}${x.toISOString().slice(11, m[7] ? 19 : 16)}${m[8] ? m[8] : ''}${m[9] || ''}` : ''}` };
  }
  if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(v))) {
    const d = new Date(Date.UTC(+m[3], +m[1] - 1, +m[2]));
    if (d.getUTCMonth() !== +m[1] - 1 || d.getUTCDate() !== +m[2]) return null;
    const pad = m[1].length === 2 || m[2].length === 2;
    const p = (n) => (pad ? String(n).padStart(2, '0') : String(n));
    return { d, fmt: (x) => `${p(x.getUTCMonth() + 1)}/${p(x.getUTCDate())}/${x.getUTCFullYear()}` };
  }
  if ((m = /^([A-Za-z]{3,9})\.? (\d{1,2}), (\d{4})$/.exec(v)) && MONTHS.includes(m[1].slice(0, 3).toLowerCase())) {
    const mo = MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()), d = new Date(Date.UTC(+m[3], mo, +m[2]));
    if (d.getUTCDate() !== +m[2]) return null;
    const full = m[1].length > 3;
    const NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    return { d, fmt: (x) => `${full ? NAMES[x.getUTCMonth()] : NAMES[x.getUTCMonth()].slice(0, 3)} ${x.getUTCDate()}, ${x.getUTCFullYear()}` };
  }
  return null;
}
const DAY = 864e5;
function shiftDate(s, days) {
  const p = parseDate(s);
  if (!p) return null;
  const lead = s.match(/^\s*/)[0], trail = s.match(/\s*$/)[0];
  return lead + p.fmt(new Date(p.d.getTime() + days * DAY)) + trail;
}
// A seeded number in [-max, -min] ∪ [min, max] days.
function offsetFor(key, seed, min = 20, max = 400) {
  let h = 2166136261;
  for (const c of `${seed}|${key}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  const n = min + (h % (max - min + 1));
  return (h >>> 11) & 1 ? n : -n;
}

// ---------- IDs ----------
// A new ID with the same shape: digits become digits, letters letters, punctuation
// stays, and a leading letter prefix ("A-48213") is kept so the ID still reads like
// one. A number of two or more digits keeps a nonzero first digit (so 1234 never
// becomes 0567 and then 567 in a spreadsheet), and a leading zero stays a zero.
//
// Every ID of one shape gets its own slot in the space of IDs with that shape, so
// two different IDs can never get the same new one (the old version hashed each ID
// and, after 50 collisions, kept the last try, which merged IDs in dense ranges).
const DIGIT = '0123456789', NONZERO = '123456789', LOWER = 'abcdefghijklmnopqrstuvwxyz', UPPER = LOWER.toUpperCase();
function idShape(v) {
  const prefix = v.match(/^[A-Za-z]{1,4}(?=[-_]?\d)/)?.[0] || '';
  const slots = [...prefix].map((c) => c);          // a string is a fixed character
  const rest = v.slice(prefix.length);
  for (let i = 0; i < rest.length; i++) {
    const c = rest[i];
    if (/\d/.test(c)) {
      const runStart = i === 0 || !/\d/.test(rest[i - 1]);
      const longRun = /\d/.test(rest[i + 1] || '');
      slots.push(runStart && longRun ? (c === '0' ? '0' : NONZERO) : DIGIT);
    } else if (/[a-z]/.test(c)) slots.push(LOWER);
    else if (/[A-Z]/.test(c)) slots.push(UPPER);
    else slots.push(c);
  }
  const sets = slots.map((x) => (x.length > 1 ? x : null));
  const size = sets.reduce((n, x) => (x ? n * BigInt(x.length) : n), 1n);
  return { key: slots.map((x) => (x.length > 1 ? `[${x[0]}${x.length}]` : x)).join(''), slots, size };
}
const toIndex = (v, shape) => shape.slots.reduce((n, x, i) => (x.length > 1 ? n * BigInt(x.length) + BigInt(x.indexOf(v[i])) : n), 0n);
function fromIndex(n, shape) {
  const out = [];
  for (let i = shape.slots.length - 1; i >= 0; i--) {
    const x = shape.slots[i];
    if (x.length > 1) { const b = BigInt(x.length); out.push(x[Number(n % b)]); n /= b; } else out.push(x);
  }
  return out.reverse().join('');
}
function hash(s) {
  let h = 0xcbf29ce484222325n;
  for (const c of s) h = BigInt.asUintN(64, (h ^ BigInt(c.charCodeAt(0))) * 0x100000001b3n);
  return h;
}
// One ID map for a set of distinct (trimmed) IDs: an injective real -> new map where
// no ID keeps its own value. IDs with no letters or digits (like "-") can't change,
// so they stay as they are and are reported.
export function rekeyAll(values, salt, seed) {
  const map = new Map(), kept = [];
  const byShape = new Map();
  for (const v of values) {
    const sh = idShape(v);
    if (!byShape.has(sh.key)) byShape.set(sh.key, { sh, vals: [] });
    byShape.get(sh.key).vals.push(v);
  }
  for (const { sh, vals } of byShape.values()) {
    if (sh.size < 2n) { for (const v of vals) { map.set(v, v); kept.push(v); } continue; }
    const taken = new Set();   // indexes given out
    const own = new Map(vals.map((v) => [v, toIndex(v, sh)]));
    const given = [];
    for (const v of vals) {
      let n = hash(`${seed}|id|${salt}|${v}`) % sh.size;
      // Walk to the next free slot. There always is one: no shape holds more IDs than it has slots.
      let steps = 0n;
      while (taken.has(n) || n === own.get(v)) {
        n = (n + 1n) % sh.size;
        if (++steps > sh.size) { n = -1n; break; }
      }
      if (n === -1n) {
        // Only this ID's own slot is left (every ID of this shape is in use): swap with an earlier one.
        const u = given[0];
        if (!u) throw new Error(`Can't re-key ${JSON.stringify(v)}: it is the only ID of its format, and its format has no other value.`);
        const nu = own.get(v);
        n = u.n; u.n = nu; taken.add(nu); map.set(u.v, fromIndex(nu, sh));
      }
      taken.add(n); given.push({ v, n }); map.set(v, fromIndex(n, sh));
    }
  }
  // Belt and braces: the map must be one-to-one.
  if (new Set(map.values()).size !== map.size) throw new Error('Re-keying would merge two IDs, so it was stopped.');
  return { map, kept };
}

// Keep the original's capitalization style on an email ("Maria.Lopez@X.com" stays capitalized).
function caseLike(real, fake) {
  if (real === real.toLowerCase()) return fake.toLowerCase();
  if (real === real.toUpperCase()) return fake.toUpperCase();
  return fake.replace(/(^|[._@-])([a-z])/g, (m, a, b) => a + b.toUpperCase());
}

// ---------- the transform ----------
// tables: [{ name, cols, rows, delim }]
// cfg: { roles: {table: {col: role}}, relations, seed, rekeyIds, dateShift: 'off'|'global'|'entity', root }
// detect: async (text) => spans, for free-text columns (the in-browser model + rules)
export async function transform(tables, cfg, detect, onProgress = () => {}) {
  const { roles, relations, seed = '', rekeyIds = false, dateShift = 'off' } = cfg;
  setFakeSeed(seed);
  const groupOf = groups(tables, relations);
  // One role per group: the parent side of a relationship decides.
  const roleOf = (t, c) => {
    const g = groupOf(t, c);
    for (const r of relations) if (groupOf(...r.to) === g) return roles[r.to[0]]?.[r.to[1]] || 'keep';
    return roles[t]?.[c] || 'keep';
  };

  const swaps = new Map();   // type|normalized real -> fake  (shared across every file)
  const used = new Map();    // fake -> real, so two people never share a stand-in
  const log = new Map();     // real -> { fake, type, where: Set }
  // A stand-in nobody else has. Retries re-seed the generator rather than change the
  // value, so a date stays a date and a phone keeps its digits count.
  const keyOf = (f, type) => (DIGITS.test(type) ? f.replace(/\D/g, '') : f.toLowerCase());
  function uniqueFake(type, r) {
    let f;
    for (let salt = 0; salt < 80; salt++) {
      setFakeSeed(salt ? `${seed}~${salt}` : seed);
      f = fakeFor({ type, text: r });
      const k = keyOf(f, type);
      if (k !== keyOf(r, type) && (!used.has(k) || used.get(k) === r)) { used.set(k, r); setFakeSeed(seed); return f; }
    }
    setFakeSeed(seed);
    // Out of published test cards: make a Luhn-valid number in the 4000 00xx test range.
    if (/CARD|CREDIT/.test(type)) {
      const n = r.replace(/\D/g, '').length || 16;
      for (let k = 0; k < 1e4; k++) {
        const body = ('400000' + String(used.size * 7919 + k).padStart(n - 7, '0')).slice(0, n - 1);
        let sum = 0; for (let i = 0; i < body.length; i++) { let d = +body[body.length - 1 - i]; if (i % 2 === 0) { d *= 2; if (d > 9) d -= 9; } sum += d; }
        const c = body + ((10 - (sum % 10)) % 10);
        if (!used.has(c)) { used.set(c, r); return c; }
      }
    }
    return f;
  }
  const note = (real, fake, type, where) => {
    const k = real.trim();
    if (!log.has(k)) log.set(k, { fake: fake.trim(), type, where: new Set() });
    log.get(k).where.add(where);
  };
  function record(real, type) {
    const k = `${/PERSON|NAME/.test(type) ? 'PERSON' : type}|${norm(real, type)}`;
    if (swaps.has(k)) return swaps.get(k);
    let fake;
    const r = norm(real, type);
    if (/PERSON/.test(type) && !/\s/.test(r)) {
      // "Maria" on its own, after "Maria Lopez": the first name of Maria Lopez's stand-in.
      for (const [sk, f] of swaps) {
        if (!sk.startsWith('PERSON|') || !/\s/.test(sk)) continue;
        const rp = sk.slice(7).split(/\s+/), fp = f.split(/\s+/);
        if (rp[0] === r) { fake = fp[0]; break; }
        if (rp[rp.length - 1] === r) { fake = fp[fp.length - 1]; break; }
      }
    }
    if (!fake && type === 'EMAIL') {
      // maria.lopez@… after Maria Lopez becomes jordan.brooks@example.com.
      for (const [sk, f] of swaps) {
        if (!sk.startsWith('PERSON|') || !/\s/.test(sk)) continue;
        const cand = emailLike(r, sk.slice(7), f);
        if (cand && (!used.has(cand) || used.get(cand) === r)) { fake = cand; used.set(cand, r); break; }
      }
    }
    fake ??= uniqueFake(type, r);
    swaps.set(k, fake);
    return fake;
  }
  const swapValue = (v, type) => {
    if (!v.trim() || /^(null|none|n\/a|na|-)$/i.test(v.trim())) return v;
    const lead = v.match(/^\s*/)[0], trail = v.match(/\s*$/)[0];
    let f = record(v.trim(), type);
    if (type === 'EMAIL') f = caseLike(v.trim(), f);
    else if (DIGITS.test(type)) f = reshape(v.trim(), f);
    return lead + f + trail;
  };

  // Which root row (a customer, say) each row belongs to, for per-entity date shifts.
  const entityOf = cfg.dateShift === 'entity' ? entityResolver(tables, relations, cfg.root, roleOf) : () => null;

  // No stand-in may equal a real value of the same kind anywhere in the files: a test
  // card that is one customer's real number must not become another customer's fake.
  tables.forEach((t) => t.cols.forEach((c, j) => {
    const role = roleOf(t.name, c);
    if (/^[A-Z]/.test(role)) for (const r of t.rows) if (r[j]?.trim()) { const k = keyOf(norm(r[j], role), role); if (!used.has(k)) used.set(k, norm(r[j], role)); }
  }));

  // Work order: name columns first, so emails and free text can follow the names.
  const order = (role) => (role === 'PERSON' ? 0 : role === 'text' ? 2 : 1);
  const out = tables.map((t) => ({ ...t, rows: t.rows.map((r) => r.slice()) }));
  const jobs = [];
  tables.forEach((t, ti) => t.cols.forEach((c, j) => jobs.push({ t, ti, c, j, role: roleOf(t.name, c) })));
  jobs.sort((a, b) => order(a.role) - order(b.role));
  const changed = tables.map((t) => t.rows.map(() => new Set()));
  const marks = tables.map((t) => t.rows.map(() => ({})));
  const idMaps = new Map();   // group -> Map(real -> new)
  const dateIssues = [], idIssues = [];
  // Every ID in a group (a key and the columns pointing at it) is known before any is
  // rewritten, so the new IDs can be handed out one-to-one across all the files.
  if (rekeyIds) {
    const vals = new Map();
    tables.forEach((t) => t.cols.forEach((c, j) => {
      if (roleOf(t.name, c) !== 'id') return;
      const g = groupOf(t.name, c);
      if (!vals.has(g)) vals.set(g, new Set());
      for (const r of t.rows) if (r[j]?.trim()) vals.get(g).add(r[j].trim());
    }));
    for (const [g, set] of vals) {
      const { map, kept } = rekeyAll([...set], g, seed);
      idMaps.set(g, map);
      if (kept.length) idIssues.push(`${kept.length} ID${kept.length === 1 ? '' : 's'} with no letters or digits kept as is: ${kept.slice(0, 3).map((x) => JSON.stringify(x)).join(', ')}`);
    }
  }

  let done = 0;
  for (const job of jobs) {
    const { t, ti, c, j, role } = job;
    const where = `${t.name}.${c}`;
    if (role === 'keep') { done++; continue; }
    if (role === 'text') {
      // Free text: read each distinct value once, in one batch, with the detector.
      const uniq = [...new Set(t.rows.map((r) => r[j]).filter((v) => v.trim()))];
      const joined = uniq.join('\n');
      const found = joined ? await detect(joined, (f) => onProgress((done + f) / jobs.length, where)) : [];
      // Values already replaced in other columns are replaced in the text too, even when
      // the detector misses them: "88 Harbor Road" in a ticket is the customer's address.
      const known = [...log].filter(([v]) => v.length > 3);
      // First and last names on their own too ("Thanks, Priya"), matched with their capital letter.
      for (const [v, { type }] of log) if (type === 'PERSON' && /\s/.test(v)) for (const part of v.split(/\s+/)) if (part.length > 3 && /^\p{Lu}/u.test(part) && !log.has(part)) known.push([part, { type, exactCase: true }]);
      known.sort((a, b) => b[0].length - a[0].length);
      const spans = found.slice();
      for (const [v, { type, exactCase }] of known) {
        const re = new RegExp(`(?<![\\w@.-])${v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w@-])`, exactCase ? 'g' : 'gi');
        for (const m of joined.matchAll(re)) {
          const a = m.index, b = a + m[0].length;
          if (!spans.some((x) => x.start < b && x.end > a)) spans.push({ start: a, end: b, text: m[0], type });
        }
      }
      spans.sort((x, y) => x.start - y.start);
      const result = new Map();
      let start = 0, si = 0;
      for (const v of uniq) {
        const end = start + v.length; let s = '', pos = start; const m = [];
        while (si < spans.length && spans[si].start < end) {
          const sp = spans[si++]; if (sp.start < start || sp.end > end) continue;
          const type = /PERSON|NAME|PER$/.test(sp.type) ? 'PERSON' : /PHONE/.test(sp.type) ? 'PHONE' : /CARD|CREDIT/.test(sp.type) ? 'CREDIT_CARD' : /SSN/.test(sp.type) ? 'SSN' : sp.type;
          const raw = record(sp.text, type);
          const f = type === 'EMAIL' ? caseLike(sp.text, raw) : DIGITS.test(type) ? reshape(sp.text, raw) : raw;
          note(sp.text, f, sp.type, where);
          s += joined.slice(pos, sp.start); m.push([s.length, s.length + f.length]); s += f; pos = sp.end;
        }
        s += joined.slice(pos, end);
        result.set(v, { s, m });
        start = end + 1;
      }
      out[ti].rows.forEach((r, i) => { const x = result.get(r[j]); if (x && x.s !== r[j]) { r[j] = x.s; changed[ti][i].add(j); marks[ti][i][j] = x.m; } });
    } else if (role === 'id') {
      if (rekeyIds) {
        const map = idMaps.get(groupOf(t.name, c));
        out[ti].rows.forEach((r, i) => {
          const v = r[j], k = v.trim(); if (!k) return;
          const n = map.get(k);
          if (n === k) return;
          r[j] = v.replace(k, n); changed[ti][i].add(j);
        });
      }
    } else if (role === 'date') {
      if (dateShift !== 'off') {
        out[ti].rows.forEach((r, i) => {
          const v = r[j]; if (!v.trim()) return;
          const ent = entityOf(t.name, i);
          const days = offsetFor(dateShift === 'global' || ent == null ? 'all' : ent, seed);
          const s = shiftDate(v, days);
          if (s == null) { dateIssues.push(`${where} row ${i + 2}: "${v}"`); return; }
          r[j] = s; changed[ti][i].add(j);
        });
      }
    } else {
      out[ti].rows.forEach((r, i) => {
        const v = r[j]; const f = swapValue(v, role);
        if (f !== v) { r[j] = f; changed[ti][i].add(j); note(v, f, role, where); }
      });
    }
    done++;
    onProgress(done / jobs.length, where);
  }
  return { tables: out, changed, marks, log, dateIssues, idIssues, roleOf, idMaps, entityOf };
}

// Follow relationships from any row up to the root table's row. Returns (table, rowIndex) -> root key.
export function entityResolver(tables, relations, rootName, roleOf) {
  const byName = Object.fromEntries(tables.map((t) => [t.name, t]));
  const index = new Map();   // "table.col" -> Map(normalized value -> row index)
  const idx = (t, c) => {
    const k = `${t}\u0000${c}`;
    if (!index.has(k)) {
      const tb = byName[t], j = tb.cols.indexOf(c), role = roleOf(t, c), m = new Map();
      tb.rows.forEach((r, i) => { const v = norm(r[j] || '', role); if (v && !m.has(v)) m.set(v, i); });
      index.set(k, m);
    }
    return index.get(k);
  };
  const memo = new Map();
  const resolve = (t, i, depth = 0) => {
    if (t === rootName) return `${t}#${i}`;
    if (depth > 6) return null;
    const k = `${t}#${i}`;
    if (memo.has(k)) return memo.get(k);
    memo.set(k, null);
    let res = null;
    for (const r of relations) {
      if (r.from[0] !== t) continue;
      const tb = byName[t], v = norm(tb.rows[i][tb.cols.indexOf(r.from[1])] || '', roleOf(t, r.from[1]));
      const pi = idx(...r.to).get(v);
      if (pi === undefined) continue;
      res = resolve(r.to[0], pi, depth + 1);
      if (res) break;
    }
    memo.set(k, res);
    return res;
  };
  return resolve;
}

// ---------- checks ----------
// Before vs after: every relationship still joins exactly as before, keys are still
// unique, row counts match, date gaps are unchanged, and no hidden value survived.
export function validate(before, after, relations, result, cfg) {
  const checks = [];
  const roleOf = result.roleOf;
  const col = (t, c) => { const j = t.cols.indexOf(c); return t.rows.map((r) => r[j]); };
  const tb = (set, name) => set.find((t) => t.name === name);
  for (let i = 0; i < before.length; i++) {
    checks.push({ kind: 'rows', ok: before[i].rows.length === after[i].rows.length, label: `${before[i].name}: ${after[i].rows.length} rows, same as before` });
  }
  for (const r of relations) {
    const role = roleOf(...r.to);
    const stats = (set) => {
      const parent = col(tb(set, r.to[0]), r.to[1]).map((v) => norm(v, role)), child = col(tb(set, r.from[0]), r.from[1]).map((v) => norm(v, role));
      const pset = new Set(parent.filter(Boolean));
      const filled = child.filter(Boolean);
      // Which parent row each child row joins to, so the check is row-for-row, not just a count.
      const pos = new Map(); parent.forEach((v, i) => { if (v && !pos.has(v)) pos.set(v, i); });
      return { orphans: filled.filter((v) => !pset.has(v)).length, joined: filled.length - filled.filter((v) => !pset.has(v)).length, unique: pset.size === parent.filter(Boolean).length, pairs: child.map((v) => (v ? pos.get(v) ?? -1 : -2)).join(',') };
    };
    const b = stats(before), a = stats(after);
    checks.push({
      kind: 'join', rel: r,
      ok: b.joined === a.joined && b.orphans === a.orphans && b.unique === a.unique && b.pairs === a.pairs,
      label: `${r.from.join('.')} → ${r.to.join('.')}: ${a.joined} rows join${a.orphans ? `, ${a.orphans} point nowhere (as before)` : ''}`,
      detail: b.pairs === a.pairs ? 'every row joins to the same row as before' : `before ${b.joined} joined / ${b.orphans} orphans, after ${a.joined} / ${a.orphans}`,
    });
  }
  // Keys that were unique stay unique (a fake that collided would merge two people).
  for (let i = 0; i < before.length; i++) for (const c of before[i].cols) {
    const bv = col(before[i], c).filter((v) => v.trim()), av = col(after[i], c).filter((v) => v.trim());
    const role = roleOf(before[i].name, c);
    if (role === 'keep' || role === 'text' || role === 'date' || bv.length < 2) continue;
    const bu = new Set(bv.map((v) => norm(v, role))).size, au = new Set(av.map((v) => norm(v, role))).size;
    if (bu !== au) checks.push({ kind: 'distinct', ok: false, label: `${before[i].name}.${c}: ${bu} distinct values became ${au}` });
  }
  checks.push({ kind: 'distinct', ok: !checks.some((c) => c.kind === 'distinct' && !c.ok), label: 'Distinct values stay distinct in every replaced column (no two people merged)' });
  // Date gaps.
  if (cfg.dateShift !== 'off') {
    let pairs = 0, broken = 0;
    const groupsOfDates = new Map();
    before.forEach((t, ti) => t.cols.forEach((c, j) => {
      if (roleOf(t.name, c) !== 'date') return;
      t.rows.forEach((row, i) => {
        const pb = parseDate(row[j] || ''), pa = parseDate(after[ti].rows[i][j] || '');
        if (!pb || !pa) return;
        const ent = cfg.dateShift === 'global' ? 'all' : result.entityOf(t.name, i) ?? 'all';
        if (!groupsOfDates.has(ent)) groupsOfDates.set(ent, []);
        groupsOfDates.get(ent).push([pb.d.getTime(), pa.d.getTime()]);
      });
    }));
    for (const list of groupsOfDates.values()) for (let k = 1; k < list.length; k++) {
      pairs++;
      if (list[k][0] - list[0][0] !== list[k][1] - list[0][1]) broken++;
    }
    checks.push({ kind: 'dates', ok: !broken, label: cfg.dateShift === 'global' ? `Every date moved by the same amount: ${pairs} gaps between dates unchanged` : `Each ${cfg.root ? cfg.root.replace(/s$/, '') : 'record'}'s dates moved together: ${pairs} gaps unchanged${broken ? `, ${broken} changed` : ''}` });
    if (result.dateIssues.length) checks.push({ kind: 'dates', ok: false, warn: true, label: `${result.dateIssues.length} value${result.dateIssues.length === 1 ? '' : 's'} in date columns weren't dates and were left as is: ${result.dateIssues.slice(0, 3).join('; ')}` });
  }
  if (result.idIssues?.length) for (const m of result.idIssues) checks.push({ kind: 'distinct', ok: false, warn: true, label: m });
  // Leak check: no replaced value appears anywhere in the output.
  // Whole words only, and not a value that is also one of the stand-ins (a real "Morgan" vs the fake "Morgan").
  const outText = after.map((t) => t.rows.map((r) => r.join(' \u0001 ')).join('\n')).join('\n').toLowerCase();
  const fakes = new Set([...result.log.values()].flatMap((x) => x.fake.toLowerCase().split(/[^a-z0-9@.]+/)));
  const hidden = [...result.log.keys()].filter((v) => v.length > 3);
  const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const left = hidden.filter((v) => !fakes.has(v.toLowerCase()) && new RegExp(`(?<![\\w@.-])${esc(v.toLowerCase())}(?![\\w@-])`).test(outText));
  checks.push({ kind: 'leak', ok: !left.length, label: left.length ? `${left.length} replaced value${left.length === 1 ? '' : 's'} still appear somewhere: ${left.slice(0, 4).join(', ')}` : `None of the ${hidden.length} replaced values appear anywhere in the new files` });
  return checks;
}

// Whether the new files may be downloaded as they are: every check that isn't only
// a warning passed. Returns the failed checks (empty when export is fine).
export const blockingFailures = (checks) => checks.filter((c) => !c.ok && !c.warn);

// ---------- zip (stored, no compression), for "download all" ----------
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
export function zip(files) {
  const enc = new TextEncoder(), parts = [], central = [];
  let offset = 0;
  const now = new Date(), dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1), dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  for (const { name, data } of files) {
    const nb = enc.encode(name), db = typeof data === 'string' ? enc.encode(data) : data, crc = crc32(db);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
    h.setUint16(10, dosTime, true); h.setUint16(12, dosDate, true); h.setUint32(14, crc, true); h.setUint32(18, db.length, true); h.setUint32(22, db.length, true);
    h.setUint16(26, nb.length, true); h.setUint16(28, 0, true);
    parts.push(new Uint8Array(h.buffer), nb, db);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true);
    c.setUint16(12, dosTime, true); c.setUint16(14, dosDate, true); c.setUint32(16, crc, true); c.setUint32(20, db.length, true); c.setUint32(24, db.length, true);
    c.setUint16(28, nb.length, true); c.setUint32(42, offset, true);
    central.push(new Uint8Array(c.buffer), nb);
    offset += 30 + nb.length + db.length;
  }
  const size = central.reduce((s, x) => s + x.length, 0);
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, offset, true);
  return new Blob([...parts, ...central, new Uint8Array(e.buffer)], { type: 'application/zip' });
}

export { fakeFor };
