// Health-data mode: the date, ZIP code and age rules of HIPAA's Safe Harbor method
// (45 CFR 164.514(b)(2)), done the same way here and in python/src/scrubpii/deid.py.
//
//   dates  'year'   every full date becomes its year (Safe Harbor). One-way.
//          'shift'  every full date moves by one random number of days per person, so
//                   the gap between two visits stays true. The key holds the secret the
//                   shifts come from, so re-identifying moves them back. Shifted dates
//                   keep their month and day, which Safe Harbor itself doesn't allow.
//   ZIP    the first 3 digits stay (02139 -> 021**), and the 17 three-digit areas the
//          HHS guidance lists as under 20,000 people become 000**. One-way.
//   ages   over 89 become 90+, and so do birth dates, birth months and birth years of
//          people 90 or older ("1936 or earlier"). One-way.
// Month-and-year dates ("March 1984") become the year in both modes. One-way.
// Shift mode writes numeric dates in full first (2/4/24 -> 02/04/2024), so they move back exactly.

export const LOW_POP_ZIP3 = ['036', '059', '063', '102', '203', '556', '692', '790', '821', '823', '830', '831', '878', '879', '884', '890', '893'];

// ---------------------------------------------------------------- dates
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const MON = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const DATE_RES = [
  ['ymd', /(?<![\d/.-])(\d{4})([-/.])(\d{1,2})\2(\d{1,2})(?![\d])(?!\2\d)/g],
  ['mdy', /(?<![\d/.-])(\d{1,2})([/-])(\d{1,2})\2(\d{4}|\d{2})(?![\d])(?!\2\d)/g],
  ['dmy.', /(?<![\d/.-])(\d{1,2})(\.)(\d{1,2})\.(\d{4})(?![\d])(?!\.\d)/g],
  ['Mdy', new RegExp(`(?<![A-Za-z])(${MON})(\\.?) (\\d{1,2})(st|nd|rd|th)?(,?) (\\d{4})(?![\\d])`, 'gi')],
  ['dMy', new RegExp(`(?<![\\w])(\\d{1,2})(st|nd|rd|th)? (${MON})(\\.?)(,?) (\\d{4})(?![\\d])`, 'gi')],
];
const MONTH_YEAR = new RegExp(`(?<![\\w])(${MON})(\\.?),? (\\d{4})(?![\\d])`, 'gi');
const monthOf = (s) => MONTHS.findIndex((m) => m.startsWith(s.toLowerCase().slice(0, 3))) + 1;
const daysIn = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const pad = (n) => String(n).padStart(2, '0');
const caseLike = (word, src) => (src === src.toUpperCase() ? word.toUpperCase() : src === src.toLowerCase() ? word.toLowerCase() : word[0].toUpperCase() + word.slice(1));

// Every full date in a text: [{ start, end, y, m, d, render(y, m, d) }]. pivot settles
// two-digit years: 00..pivot%100 are 20xx, the rest 19xx. render() writes the date in its
// own format but always the same way (02/04/2024, never 2/4/24; March 3, never Mar. 03),
// so a shifted date reads back exactly: shift mode first writes every date that way.
export function findDates(text, { pivot = 2026 } = {}) {
  const out = [];
  for (const [kind, re] of DATE_RES) {
    for (const g of text.matchAll(re)) {
      let y, m, d, render;
      if (kind === 'ymd') {
        [y, m, d] = [+g[1], +g[3], +g[4]];
        const sep = g[2];
        render = (Y, M, D) => `${Y}${sep}${pad(M)}${sep}${pad(D)}`;
      } else if (kind === 'mdy') {
        [m, d, y] = [+g[1], +g[3], +g[4]];
        const sep = g[2];
        if (g[4].length === 2) y += y <= pivot % 100 ? 2000 : 1900;
        render = (Y, M, D) => `${pad(M)}${sep}${pad(D)}${sep}${Y}`;
      } else if (kind === 'dmy.') {
        [d, m, y] = [+g[1], +g[3], +g[4]];
        render = (Y, M, D) => `${pad(D)}.${pad(M)}.${Y}`;
      } else if (kind === 'Mdy') {
        [m, d, y] = [monthOf(g[1]), +g[3], +g[6]];
        const name = g[1], ord = g[4], comma = g[5];
        render = (Y, M, D) => `${monthName(M, name)} ${D}${ord ? ordinal(D, ord) : ''}${comma} ${Y}`;
      } else {
        [d, m, y] = [+g[1], monthOf(g[3]), +g[6]];
        const name = g[3], ord = g[2], comma = g[5];
        render = (Y, M, D) => `${D}${ord ? ordinal(D, ord) : ''} ${monthName(M, name)}${comma} ${Y}`;
      }
      if (!(y >= 1800 && y <= 2200 && m >= 1 && m <= 12 && d >= 1 && d <= daysIn(y, m))) continue;
      if (out.some((o) => g.index < o.end && g.index + g[0].length > o.start)) continue;
      out.push({ start: g.index, end: g.index + g[0].length, text: g[0], y, m, d, render });
    }
  }
  return out.sort((a, b) => a.start - b.start);
}
// The month in full, in the original's capitals ("Mar." is written "March": "May" can't say
// whether it was short, so only the full name reads back the same way).
const monthName = (M, src) => caseLike(MONTHS[M - 1], src);
function ordinal(D, src) {
  const t = D % 100 >= 11 && D % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][D % 10] || 'th';
  return src === src.toUpperCase() ? t.toUpperCase() : t;
}
export function shiftDate(dt, days) {
  const t = new Date(Date.UTC(dt.y, dt.m - 1, dt.d + days));
  return dt.render(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

// Days to shift one person's dates by: from an HMAC of the person with the key's
// secret, so the same person moves the same way in every file the key covers.
// Between -365 and +365, never 0.
export async function offsetFor(secretB64, person) {
  const key = await crypto.subtle.importKey('raw', Uint8Array.from(atob(secretB64), (c) => c.charCodeAt(0)), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(normPerson(person))));
  const n = ((mac[0] << 24) | (mac[1] << 16) | (mac[2] << 8) | mac[3]) >>> 0;
  return (n % 731) - 365 || 1;
}
export const normPerson = (p) => String(p).normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();

// Edits that move every full date in text by days: [{ start, end, to }].
export const shiftEdits = (text, days, opts) => findDates(text, opts).map((dt) => ({ start: dt.start, end: dt.end, to: shiftDate(dt, days) }));

// ---------------------------------------------------------------- the one-way rules
const BIRTH_WORDS = /\b(born|birth|dob|d\.o\.b)\b/i;
const BIRTH_YEAR = /\b(?:born|birth(?:[ _-]?year)?|year of birth|yob|dob|d\.o\.b\.?)\b[^\d\n]{0,12}?(?<!\d)(\d{4})(?![\d/.-]\d|\d)/gid;
const AGE_RES = [
  /(?<![\d.,])(\d{2,3})(?![.,]\d)(?=[- ]?(?:years?|yrs?|y\/o|yo|y\.o\.)(?![A-Za-z]))/gid,
  /(?<![A-Za-z])(?:aged?|age:)\s?(\d{2,3})(?!\d|[.,]\d)/gid,
];
const ZIP_RE = /(?:(?<![A-Za-z])[A-Z]{2},? |(?<![A-Za-z])(?:[Zz][Ii][Pp](?: ?[Cc]ode)?|[Pp]ostal [Cc]ode|ZIP)[:#]? ?)(\d{5})(?:-\d{4})?(?!\d)/gd;
export const zip3 = (z) => { const d = String(z).replace(/\D/g, '').slice(0, 3); return d.length < 3 ? z : `${LOW_POP_ZIP3.includes(d) ? '000' : d}**`; };

// The one-way health edits for a piece of free text. counts gets year/monthYear/zip/age/birth90.
// birthContext(start) -> true when a date at start is a birth date (a dob column).
export function oneWayEdits(text, { dates = 'year', now = new Date().getUTCFullYear(), pivot = now, counts = {}, birthContext } = {}) {
  const edits = [];
  const add = (start, end, to, what) => {
    if (edits.some((e) => start < e.end && end > e.start)) return;
    edits.push({ start, end, to }); counts[what] = (counts[what] || 0) + 1;
  };
  const full = findDates(text, { pivot });
  for (const dt of full) {
    const birth = birthContext ? birthContext(dt.start) : BIRTH_WORDS.test(text.slice(Math.max(0, dt.start - 20), dt.start));
    if (birth && dt.y <= now - 90) add(dt.start, dt.end, `${now - 90} or earlier`, 'birth90');
    else if (dates === 'year') add(dt.start, dt.end, String(dt.y), 'year');
    else if (dt.render(dt.y, dt.m, dt.d) !== dt.text) add(dt.start, dt.end, dt.render(dt.y, dt.m, dt.d), 'format');
  }
  const birthAt = (a) => (birthContext ? birthContext(a) : BIRTH_WORDS.test(text.slice(Math.max(0, a - 20), a)));
  for (const g of text.matchAll(MONTH_YEAR)) {
    const a = g.index, b = a + g[0].length, y = +g[3];
    if (y < 1800 || y > 2200 || full.some((d) => a < d.end && b > d.start)) continue;
    // A birth month and year of someone 90 or older shows the age just as a full date does.
    if (birthAt(a) && y <= now - 90) add(a, b, `${now - 90} or earlier`, 'birth90');
    else add(a, b, String(y), 'monthYear');
  }
  // A birth year on its own ("born in 1930", "Birth year: 1930") of someone 90 or older:
  // HHS counts a year that shows an age over 89 as part of that age.
  for (const g of text.matchAll(BIRTH_YEAR)) {
    const y = +g[1];
    if (y >= 1800 && y <= now - 90) add(g.indices[1][0], g.indices[1][1], `${now - 90} or earlier`, 'birth90');
  }
  for (const re of AGE_RES) {
    for (const g of text.matchAll(re)) {
      const n = +g[1];
      if (n < 90 || n > 130) continue;
      add(g.indices[1][0], g.indices[1][1], '90+', 'age');
    }
  }
  for (const g of text.matchAll(ZIP_RE)) {
    const a = g.indices[1][0], b = g.index + g[0].length;
    add(a, b, zip3(g[1]), 'zip');
  }
  return edits.sort((x, y) => x.start - y.start);
}

// A CSV/TSV header that holds ZIP codes, ages or birth dates.
export const ZIP_COL = /zip|postal|postcode|post_code/i;
export const AGE_COL = /(^|[^a-z])age($|[^a-z])|^age_?years$/i;
export const BIRTH_COL = /dob|birth|bday/i;
// The column whose value says whose row it is: an ID first, then a name.
const PERSON_ID_COL = /^(patient|client|customer|member|subject|person|participant)[ _-]?(id|no|number|#)$|^(mrn|medical[ _-]?record[ _-]?(number|no)?)$/i;
const PERSON_NAME_COL = /^(?!.*(doctor|clinician|physician|provider|nurse|agent|staff|author|owner|contact|guardian)).*(patient|client|customer|member|subject|person|participant|^name$|full[ _-]?name)/i;
// The ID column and the name column of a table, each -1 when there is none.
export function personColumns(header) {
  const id = header.findIndex((h) => PERSON_ID_COL.test(h.trim()));
  const name = header.findIndex((h, j) => j !== id && PERSON_NAME_COL.test(h.trim()) && !PERSON_ID_COL.test(h.trim()));
  return { id, name };
}
export function personColumn(header) {
  let j = header.findIndex((h) => PERSON_ID_COL.test(h.trim()));
  if (j < 0) j = header.findIndex((h) => PERSON_NAME_COL.test(h.trim()));
  return j;
}
