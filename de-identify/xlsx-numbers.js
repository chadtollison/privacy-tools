// Personal data that Excel stores as numbers. The same logic as scrubpii's _xlsx.py.
//
// A phone number, SSN, account number or birth date typed into Excel is often kept as
// a number (<c r="B2"><v>5125550147</v></c>), not as text, so it never reaches the
// text pass. Each number cell is shown the way Excel would (000-00-0000 gives an SSN its
// dashes and leading zero back; a date format turns 33604 into 1992-01-01), then the
// rules check it with its column header, or the label beside it, as context
// ("SSN: 078-05-1120"). A cell they call personal data becomes an inline text cell
// holding that shown value, so the text pass de-identifies it like any other cell.
// Formula cells are left alone.
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unxml = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e] ?? m));
const toxml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const CELL = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
const ATTR = /(\w+)="([^"]*)"/g;
const DATE_IDS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 30, 36, 45, 46, 47, 50, 57]);
const PHONEISH = /phone|mobile|cell|\btel\b|telephone|fax|contact|whatsapp/i;
const SSNISH = /\bssn\b|social security|\bitin\b|\btin\b/i;
const PHONE_CONTEXT = /\b(?:phone|tel|telephone|call|cell|mobile|contact|fax|text|sms)\b/i;

const attrs = (s) => Object.fromEntries([...s.matchAll(ATTR)].map((m) => [m[1], m[2]]));
const texts = (xml, tag) => [...xml.matchAll(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, 'g'))]
  .map((m) => unxml([...m[1].replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join('')));

function formats(styles) {
  const codes = new Map();
  for (const m of styles.matchAll(/<numFmt\b[^>]*numFmtId="(\d+)"[^>]*formatCode="([^"]*)"/g)) codes.set(+m[1], unxml(m[2]));
  const xfs = styles.match(/<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/);
  return [...(xfs ? xfs[1] : '').matchAll(/<xf\b([^>]*)/g)].map((m) => {
    const id = +(attrs(m[1]).numFmtId || 0);
    return codes.get(id) ?? `#builtin${id}`;
  });
}

export function isDateFormat(code) {
  const b = code.match(/^#builtin(\d+)$/);
  if (b) return DATE_IDS.has(+b[1]);
  const plain = code.replace(/"[^"]*"|\\.|\[[^\]]*\]/g, '');
  return /[dy]|m{3,}/i.test(plain) && !/[0#?]/.test(plain);
}

// Digits into a format like 000-00-0000 or (###) ###-####; the digits as they are otherwise.
export function fillFormat(code, digits) {
  for (const section of code.split(';')) {
    const sec = section.replace(/\[[^\]]*\]/g, '').replace(/"([^"]*)"/g, '$1').replace(/\\(.)/g, '$1');
    if (!sec || /[^0#? ()\-./+]/.test(sec)) continue;
    const zeros = (sec.match(/0/g) || []).length;
    const d = zeros ? digits.padStart(zeros, '0') : digits;
    if ((sec.match(/[0#?]/g) || []).length !== d.length) continue;
    let k = 0;
    return [...sec].map((c) => ('0#?'.includes(c) ? d[k++] : c)).join('');
  }
  return digits;
}

const col = (letters) => [...letters].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
const isoDate = (serial, epoch) => new Date(epoch + Math.floor(serial) * 86400000).toISOString().slice(0, 10);

// parts: Map of part name -> XML (the sheets, and if present xl/sharedStrings.xml,
// xl/styles.xml, xl/workbook.xml). rules(text) -> [{ start, end, type }].
// Returns [{ part, start, end, attrs, display, type }] for cells that hold personal data.
export function numberCells(parts, rules) {
  const shared = texts(parts.get('xl/sharedStrings.xml') || '', 'si');
  const fmts = formats(parts.get('xl/styles.xml') || '');
  const epoch = /date1904="(?:1|true)"/.test(parts.get('xl/workbook.xml') || '') ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30);
  const found = [];
  for (const [name, xml] of parts) {
    if (!/^xl\/worksheets\/sheet\d+\.xml$/.test(name)) continue;
    const cells = [];
    for (const m of xml.matchAll(CELL)) {
      const a = attrs(m[1]);
      const ref = (a.r || '').match(/^([A-Z]+)(\d+)$/);
      if (!ref) continue;
      const body = m[2] || '', t = a.t || 'n', v = body.match(/<v>([^<]*)<\/v>/);
      const at = { row: +ref[2], col: col(ref[1]), m, a };
      if (t === 's' && v && /^\s*\d+\s*$/.test(v[1]) && +v[1] < shared.length) cells.push({ ...at, kind: 'text', val: shared[+v[1]] });
      else if (t === 'inlineStr' || t === 'str') cells.push({ ...at, kind: 'text', val: t === 'inlineStr' ? texts(body, 'is').join('') : (v ? unxml(v[1]) : '') });
      else if (t === 'n' && v && !body.includes('<f')) cells.push({ ...at, kind: 'num', val: v[1].trim() });
    }
    if (!cells.some((c) => c.kind === 'num')) continue;
    const firstRow = Math.min(...cells.map((c) => c.row));
    const header = new Map();
    for (const c of cells) if (c.row === firstRow && c.kind === 'text' && c.val.trim()) header.set(c.col, c.val.trim());
    const lastText = new Map();
    for (const c of [...cells].sort((x, y) => x.row - y.row || x.col - y.col)) {
      if (c.kind === 'text') { if (c.val.trim()) lastText.set(c.row, [c.col, c.val.trim()]); continue; }
      const num = Number(c.val);
      if (!Number.isFinite(num)) continue;
      const style = +(c.a.s || 0);
      const code = fmts[style] ?? '#builtin0';
      // The column header, or a label right next to the cell ("Phone" | 5125550147).
      const left = lastText.get(c.row);
      const label = ((c.row !== firstRow && header.get(c.col)) || (left && left[0] === c.col - 1 ? left[1] : '')).slice(0, 80);
      let display;
      if (isDateFormat(code) && num >= 1 && num < 2958466) display = isoDate(num, epoch);
      else if (Number.isInteger(num) && num >= 0) {
        let digits = BigInt(num).toString();
        if (SSNISH.test(label) && digits.length >= 7 && digits.length <= 9) digits = digits.padStart(9, '0');
        display = fillFormat(code, digits);
        if (display.replace(/\D/g, '').length < 7) continue;
      } else continue;
      const context = label ? `${label}: ${display}` : display;
      const off = context.length - display.length;
      for (const e of rules(context)) {
        if (e.end <= off) continue;
        const phoneFmt = /\(\d{3}\)|\d{3}-\d{3}-\d{4}/.test(display);
        if (e.type === 'PHONE' && !(phoneFmt || PHONEISH.test(label) || PHONE_CONTEXT.test(context.slice(0, off)))) continue;
        const keep = Object.entries(c.a).filter(([k]) => k !== 't').map(([k, v]) => `${k}="${v}"`).join(' ');
        found.push({ part: name, start: c.m.index, end: c.m.index + c.m[0].length, attrs: keep, display, type: e.type });
        break;
      }
    }
  }
  return found;
}

export const textCell = (cell, text) =>
  `<c ${cell.attrs} t="inlineStr"><is><t${text !== text.trim() ? ' xml:space="preserve"' : ''}>${toxml(text)}</t></is></c>`;

// The parts with each personal-data number cell rewritten as a text cell, and
// Map(shown value -> type) for those cells.
export function numbersToText(parts, rules) {
  const cells = numberCells(parts, rules);
  const out = new Map(parts), numbers = new Map();
  const byPart = new Map();
  for (const c of cells) { if (!byPart.has(c.part)) byPart.set(c.part, []); byPart.get(c.part).push(c); numbers.set(c.display, c.type); }
  for (const [name, list] of byPart) {
    let xml = parts.get(name);
    for (const c of list.sort((x, y) => y.start - x.start)) xml = xml.slice(0, c.start) + textCell(c, c.display) + xml.slice(c.end);
    out.set(name, xml);
  }
  return { parts: out, numbers, count: cells.length };
}
