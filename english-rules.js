// Plain-English redaction rules, read in the browser with no AI model.
// The same reader as scrubpii's teach() in Python (scrubpii/src/scrubpii/_english.py).
//   redact any ###-#####-##-RC as an RC code     (# digit, @ letter, ? letter or digit, * any run)
//   hide codes like AB-1234 as order number
//   redact 8 digit numbers after "member" as member id
//   redact Globex, Initech and Umbrella as client
//   never redact support@acme.com
//   redact PO then 3 to 9 digits as po number      (pieces in order: words, counts, separators)
//   redact TIG, an optional dash, then 2 to 5 numbers (case sensitive)
//   regex: INV-\d{4,8}   or   /inv-\d+/i as invoice     (your own regex, as written)

const REDACT = /^(?:please\s+)?(?:redact|hide|mask|remove|scrub|block|blank out|black out|censor|flag|catch|find|treat)(?:\s+|$)/i;
const ALLOW = /^(?:(?:never|don'?t|do not|please don'?t)\s+(?:redact|hide|mask|remove|scrub|touch|flag)|keep|allow|ignore|skip|leave)(?:\s+|$)/i;
const QUOTES = /^["'“”‘’`]+|["'“”‘’`]+$/g;
const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\\-]/g, '\\$&');
const n = (k, one, many) => `${k} ${k === 1 ? one : many}`;

const HINT = 'Try something like: redact PO then 3 to 9 digits, or: redact any ###-#####-##-RC as an RC code (# is a digit, @ a letter)';
export class RuleError extends Error {
  constructor(why, hint = HINT) { super(hint ? `${why}. ${hint}` : why); }
}

const typeName = (label) => (label.replace(/\b(?:please|thanks?|thank you)\b/gi, '').replace(/[^A-Za-z]+/g, '_').replace(/^_+|_+$/g, '').toUpperCase()) || 'CUSTOM';
const splitList = (s) => s.trim().split(/\s*,\s*(?:and\s+|or\s+)?|\s+(?:and|or)\s+/).map((p) => p.trim().replace(QUOTES, '').trim()).filter(Boolean);

function shape(t, example = false) {
  const rx = [], said = [];
  let i = 0;
  while (i < t.length) {
    const c = t[i];
    let j = i; while (j < t.length && t[j] === c) j++;
    let k = j - i;
    if (c === '#' || (example && /\d/.test(c))) {
      if (example) { j = i; while (j < t.length && /\d/.test(t[j])) j++; k = j - i; }
      rx.push(k === 1 ? '\\d' : `\\d{${k}}`); said.push(n(k, 'digit', 'digits'));
    } else if (c === '@' && !example) {
      rx.push(k === 1 ? '[A-Za-z]' : `[A-Za-z]{${k}}`); said.push(n(k, 'letter', 'letters'));
    } else if (c === '?' && !example) {
      rx.push(k === 1 ? '[A-Za-z0-9]' : `[A-Za-z0-9]{${k}}`); said.push(n(k, 'letter or digit', 'letters or digits'));
    } else if (c === '*' && !example) {
      rx.push('[A-Za-z0-9]+'); said.push('any letters or digits'); j = i + 1;
    } else if (/\s/.test(c)) {
      while (j < t.length && /\s/.test(t[j])) j++;
      rx.push('\\s+'); said.push('a space');
    } else {
      const special = example ? /[\s0-9]/ : /[#@?*\s]/;
      j = i; while (j < t.length && !special.test(t[j])) j++;
      const lit = t.slice(i, j); rx.push(reEsc(lit)); said.push(`"${lit}"`);
    }
    i = j;
  }
  return [`(?<![A-Za-z0-9])${rx.join('')}(?![A-Za-z0-9])`, said.join(', then ')];
}


// ---------- pieces in order: "PO then 3 to 9 digits", "TIG, optional dash, 2-5 numbers" ----------
const NUMWORDS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20 };
const NUM = '(\\d+|an?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty)';
const UNIT = '((?:letters?|characters?|chars?)\\s+or\\s+(?:digits?|numbers?)|(?:digits?|numbers?)\\s+or\\s+letters?|alphanumerics?(?:\\s+characters?)?|(?:capital|upper[- ]?case|lower[- ]?case|small)\\s+letters?|letters?|characters?|chars?|digits?|numbers?|numerals?|nums?)(?:\\s+(?:long|numbers?|codes?))?';
const END = '(?=$|[\\s,;)])';
const toNum = (w) => (/^\d+$/.test(w) ? +w : NUMWORDS[w.toLowerCase()]);
const COUNTS = [
  [`(?:between\\s+|from\\s+)?${NUM}\\s*(?:-|–|to|through|or|and)\\s*${NUM}[\\s-]*${UNIT}`, (m) => [toNum(m[1]), toNum(m[2]), m[3]]],
  [`(?:up\\s+to|at\\s+most|no\\s+more\\s+than|max(?:imum)?(?:\\s+of)?)\\s+${NUM}[\\s-]*${UNIT}`, (m) => [1, toNum(m[1]), m[2]]],
  [`(?:at\\s+least|min(?:imum)?(?:\\s+of)?)\\s+${NUM}[\\s-]*${UNIT}`, (m) => [toNum(m[1]), Infinity, m[2]]],
  [`${NUM}\\s*(?:\\+|or\\s+more)[\\s-]*${UNIT}`, (m) => [toNum(m[1]), Infinity, m[2]]],
  [`(?:exactly\\s+)?${NUM}[\\s-]*${UNIT}`, (m) => [toNum(m[1]), toNum(m[1]), m[2]]],
  [`(?:some|any(?:\\s+number\\s+of)?|one\\s+or\\s+more|several|a\\s+few)\\s+${UNIT}`, (m) => [1, Infinity, m[1]]],
  [UNIT, (m) => (/s$/i.test(m[1]) ? [1, Infinity, m[1]] : [1, 1, m[1]])],
].map(([src, f]) => [new RegExp(`^(?:an?\\s+)?${src}${END}`, 'i'), f]);
const SEPS = { dash: '-', hyphen: '-', minus: '-', space: ' ', blank: ' ', dot: '.', period: '.', 'full stop': '.', slash: '/', backslash: '\\', underscore: '_', colon: ':', 'plus sign': '+', 'hash': '#', 'pound sign': '#', 'number sign': '#' };
const SEPNAME = '(full stop|plus sign|pound sign|number sign|dash|hyphen|minus|space|blank|dot|period|slash|backslash|underscore|colon|hash|separator)s?';
const SEP_RE = new RegExp(`^(?:an?\\s+)?${SEPNAME}((?:\\s*(?:,|/|\\bor\\b)\\s*(?:an?\\s+)?${SEPNAME})*)${END}`, 'i');
const OPT_PRE = /^(?:an?\s+)?(?:optional(?:ly)?|maybe|possibly|perhaps)\s+/i;
const OPT_POST = /^(?:\s*\(optional\)|\s+(?:is\s+)?optional|\s+if\s+any|\s+or\s+nothing)(?=$|[\s,;])/i;
const JOIN = /^(?:\s+|,|;|\band\s+then\b|\bthen\b|\bfollowed\s+by\b|\bplus\b|\band\b|\bwith\b|\bnext\b)+/i;
const CASED = /capital|upper|lower|small/i;
const SEP_ANY = ['-', ' ', '.', '_', '/'];

function sepClass(chars) {
  const set = [...new Set(chars)];
  if (set.length === 1) return set[0] === ' ' ? '\\s' : reEsc(set[0]);
  return `[${set.map((c) => (c === ' ' ? '\\s' : c === '-' ? '\\-' : c.replace(/[\]\\^]/g, '\\$&'))).join('')}]`;
}
const sepWord = (c) => ({ '-': 'a dash', ' ': 'a space', '.': 'a dot', '/': 'a slash', '\\': 'a backslash', _: 'an underscore', ':': 'a colon', '+': 'a plus sign', '#': 'a # sign' }[c]);

function unitOf(word) {
  const w = word.toLowerCase();
  if (/or|alphanumeric|^char/.test(w)) return ['[A-Za-z0-9]', 'letter or digit', 'letters or digits', 'A1B2C3D4E5F6G7H8'];
  if (/letter/.test(w)) {
    if (/capital|upper/.test(w)) return ['[A-Z]', 'capital letter', 'capital letters', 'ABCDEFGHIJKLMNOP'];
    if (/lower|small/.test(w)) return ['[a-z]', 'lowercase letter', 'lowercase letters', 'abcdefghijklmnop'];
    return ['[A-Za-z]', 'letter', 'letters', 'ABCDEFGHIJKLMNOP'];
  }
  return ['\\d', 'digit', 'digits', '1234567890123456'];
}
const quant = (a, b) => (a === b ? (a === 1 ? '' : `{${a}}`) : b === Infinity ? (a === 0 ? '*' : a === 1 ? '+' : `{${a},}`) : `{${a},${b}}`);
const countSaid = (a, b, one, many) => (a === b ? n(a, one, many) : b === Infinity ? `${a} or more ${many}` : `${a} to ${b} ${many}`);

// Returns null when the phrase isn't a list of pieces with at least one count in it.
export function readPieces(text) {
  const pieces = []; let r = text.trim(), sawThen = false, gap = null, m;
  while (r) {
    if ((m = JOIN.exec(r))) { if (/then|followed/i.test(m[0])) sawThen = true; gap = (gap || '') + m[0]; r = r.slice(m[0].length); continue; }
    let optional = false;
    if ((m = OPT_PRE.exec(r))) { optional = true; r = r.slice(m[0].length); }
    let piece = null;
    if ((m = /^["“”‘’`']([^"“”‘’`']+)["“”‘’`']/.exec(r))) piece = { kind: 'lit', text: m[1], len: m[0].length };
    if (!piece) for (const [re, f] of COUNTS) {
      if ((m = re.exec(r))) { let [a, b, u] = f(m); if (a > b) [a, b] = [b, a]; piece = { kind: 'count', a, b, unit: u, len: m[0].length }; break; }
    }
    if (!piece && (m = SEP_RE.exec(r))) {
      const names = [m[1], ...[...(m[2] || '').matchAll(new RegExp(SEPNAME, 'gi'))].map((x) => x[1])];
      const chars = names.flatMap((x) => (/separator/i.test(x) ? SEP_ANY : [SEPS[x.toLowerCase()]]));
      piece = { kind: 'sep', chars, len: m[0].length };
    }
    if (!piece) { m = /^[^\s,;]+/.exec(r); piece = { kind: 'lit', text: m[0], len: m[0].length, bare: true }; }
    r = r.slice(piece.len);
    if ((m = OPT_POST.exec(r))) { optional = true; r = r.slice(m[0].length); }
    piece.optional = optional;
    // Plain words with only a space between them ("Order No") stay one phrase.
    const last = pieces[pieces.length - 1];
    if (piece.bare && !optional && last && last.bare && !last.optional && gap && !gap.trim()) last.text += ` ${piece.text}`;
    else pieces.push(piece);
    gap = '';
  }
  if (!pieces.some((p) => p.kind === 'count')) {
    if (sawThen) throw new RuleError("I couldn't tell how many digits or letters come after \"then\"", 'Say it like: PO then 3 to 9 digits, or TIG then 2 letters');
    return null;
  }
  return pieces;
}

// Pieces -> { rx, said, examples, cased }. ci: letters in your words match in any case.
function buildPieces(pieces, ci) {
  const cased = pieces.some((p) => p.kind === 'count' && CASED.test(p.unit));
  const lit = (s) => (ci && cased ? [...s].map((c) => (/[a-z]/i.test(c) ? `[${c.toUpperCase()}${c.toLowerCase()}]` : reEsc(c))).join('') : reEsc(s));
  const rx = [], said = [], ex = ['', ''];
  for (const p of pieces) {
    let part, words, sample;
    if (p.kind === 'lit') {
      part = lit(p.text).replace(/ /g, '\\s+'); words = `"${p.text}"`; sample = p.text;
    } else if (p.kind === 'count') {
      if (p.b !== Infinity && p.b > 200) throw new RuleError(`${p.b} is more ${unitOf(p.unit)[2]} than a rule can look for (200 at most)`, '');
      if (p.b === 0) throw new RuleError('a count of 0 matches nothing', '');
      const [cls, one, many, pool] = unitOf(p.unit);
      part = cls + quant(p.a, p.b); words = countSaid(p.a, p.b, one, many);
      sample = pool.repeat(Math.ceil(Math.max(p.a, 1) / pool.length) + 1).slice(0, Math.max(p.a, 1));
    } else {
      part = sepClass(p.chars); const ws = [...new Set(p.chars)].map(sepWord);
      words = ws.length > 3 ? 'a separator (dash, space, dot, underscore or slash)' : ws.join(' or '); sample = p.chars[0];
    }
    if (p.optional) { part = `(?:${part})?`; words = `${p.kind === 'lit' ? 'optionally ' : 'optionally '}${words}`; }
    rx.push(part); said.push(words);
    ex[0] += p.optional ? '' : sample; ex[1] += sample;
  }
  const body = rx.join('');
  if (new RegExp(`^(?:${body})$`).test('')) throw new RuleError('every piece of that rule is optional, so it would match empty text', 'Make at least one piece required');
  const first = pieces[0], lastP = pieces[pieces.length - 1];
  const edgeL = first.kind === 'sep' ? '' : '(?<![A-Za-z0-9])', edgeR = lastP.kind === 'sep' ? '' : '(?![A-Za-z0-9])';
  return { rx: `${edgeL}${body}${edgeR}`, said: said.join(', then ') + ', with nothing else in between', examples: [...new Set(ex)], cased, hasWords: pieces.some((p) => p.kind === 'lit') };
}

function what(rest, ci = true) {
  let r = rest.trim().replace(QUOTES, '');
  const m0 = /^(?:any|all|every|each|the)\s+/i.exec(r);
  const anyWord = !!m0; if (m0) r = r.slice(m0[0].length);
  let m = /^(?:\w+\s+){0,3}?(?:that\s+)?(?:look(?:s|ing)?\s+like|shaped\s+like|formatted\s+like|like|such\s+as|in\s+the\s+form(?:at)?\s+(?:of\s+)?)\s*(.+)$/i.exec(r);
  if (m && !/[#@?*]/.test(m[1])) {
    const ex = m[1].trim().replace(QUOTES, ''); const [rx, said] = shape(ex, true);
    return { rx, said: `anything shaped like ${ex}: ${said}` };
  }
  if (m) r = m[1].trim().replace(QUOTES, '');
  m = /^(\d+)\s*(?:-|to|or)\s*(\d+)[\s-]*digits?(?:\s+\w+)?$/i.exec(r) || /^(?:\w+\s+)?(?:with|of)\s+(\d+)\s*(?:-|to|or)\s*(\d+)\s+digits$/i.exec(r);
  if (m) { const [a, b] = [+m[1], +m[2]].sort((x, y) => x - y); return { rx: `(?<!\\d)\\d{${a},${b}}(?!\\d)`, said: `any number with ${a} to ${b} digits` }; }
  m = /^(\d+)[\s-]*digits?(?:\s+\w+)?$/i.exec(r) || /^(?:\w+\s+)?(?:with|of)\s+(\d+)\s+digits$/i.exec(r);
  if (m) return { rx: `(?<!\\d)\\d{${+m[1]}}(?!\\d)`, said: `any ${+m[1]}-digit number` };
  if (/^(?:numbers?|digits)$/i.test(r)) return { rx: '(?<!\\d)\\d+(?!\\d)', said: 'any number' };
  m = /^(?:e-?mails?|e-?mail addresses)\s+(?:at|from|ending\s+(?:in|with)|on|@)\s+@?(\S+)$/i.exec(r);
  if (m) { const d = m[1].replace(QUOTES, '').replace(/^@/, ''); return { rx: `[\\w.%+-]+@(?:[\\w-]+\\.)*${reEsc(d)}(?![\\w.-]*\\w)`, said: `any email address at ${d}` }; }
  m = /^(?:\w+\s+)?(?:that\s+)?(?:starts?|starting|begins?|beginning)\s+with\s+(\S+)$/i.exec(r);
  if (m) { const p = m[1].replace(QUOTES, ''); return { rx: `(?<![A-Za-z0-9])${reEsc(p)}[A-Za-z0-9_-]+`, said: `anything starting with ${p}` }; }
  m = /^(?:\w+\s+)?(?:that\s+)?(?:ends?|ending)\s+(?:with|in)\s+(\S+)$/i.exec(r);
  if (m) { const p = m[1].replace(QUOTES, ''); return { rx: `[A-Za-z0-9_-]+${reEsc(p)}(?![A-Za-z0-9])`, said: `anything ending with ${p}` }; }
  const pieces = readPieces(r);
  if (pieces) return buildPieces(pieces, ci);
  if (/^(?:[\w.%+-]+@[\w-]+(?:\.[\w-]+)+|https?:\/\/\S+|www\.\S+)$/.test(r)) return { words: [r], said: `"${r}"` };
  if ((/[#@?*]/.test(r) && !/\s/.test(r.trim())) || /#/.test(r)) { const [rx, said] = shape(r); return { rx, said }; }
  if (anyWord && /\d/.test(r) && !/\s/.test(r)) { const [rx, said] = shape(r, true); return { rx, said: `anything shaped like ${r}: ${said}` }; }
  const words = splitList(r);
  if (!words.length) throw new RuleError("I couldn't find what to redact");
  return { words, said: `the exact words ${words.map((w) => `"${w}"`).join(', ')}` };
}

const CASE_ON = /\s*\(?\b(?:case[- ]sensitive|match(?:ing)?\s+case|exact\s+case|same\s+case|exactly\s+as\s+written)\b\)?/i;
const CASE_OFF = /\s*\(?\b(?:case[- ]insensitive|any\s+case|ignore\s+case|ignoring\s+case|upper\s+or\s+lower\s*case)\b\)?/i;
const RAW = /^(?:(?:a\s+)?(?:regex|regexp|regular\s+expression|pattern)\s*:?\s+)(.+?)$|^\/(.+)\/([a-z]*)(?:\s+(?:as|labeled|called)\s+(?:an?\s+|the\s+)?(.+?))?$/i;

// Your own regex, used as written. /x/i style flags are honored; "regex: x" is case-sensitive.
function rawRule(m, action, sentence) {
  let src, flags = '', label = null;
  if (m[2] !== undefined) { src = m[2]; flags = m[3]; label = m[4] || null; }
  else {
    src = m[1].trim();
    const lm = /\s+(?:as|labeled|called)\s+(?:an?\s+|the\s+)?([A-Za-z][A-Za-z _-]*)$/i.exec(src);
    if (lm) { label = lm[1]; src = src.slice(0, lm.index); }
    if (CASE_OFF.test(src) && !/[\\[(]/.test(src.match(CASE_OFF)[0])) { flags = 'i'; src = src.replace(CASE_OFF, ''); }
  }
  if (/[^gimsuy]/.test(flags)) throw new RuleError(`"${flags}" isn't a regex flag I can use (only i, m, s and u)`, '');
  const ci = flags.includes('i');
  let re;
  try { re = new RegExp(src, `g${[...new Set(flags.replace(/[gy]/g, ''))].join('')}`); }
  catch (e) { throw new RuleError(`that regex doesn't work: ${e.message.replace(/^Invalid regular expression: /, '')}`, 'Check the brackets and backslashes, or describe it in words instead, like: PO then 3 to 9 digits'); }
  if (re.test('')) throw new RuleError('that regex matches empty text, so it would match everywhere', 'Make sure something in it is required, like \\d+ instead of \\d*');
  re.lastIndex = 0;
  const type = label ? typeName(label) : 'CUSTOM';
  const caseSaid = ci ? 'any case' : 'exact case';
  const explain = action === 'allow' ? `Never redact text matching your regex /${src}/ (${caseSaid})` : `Redact text matching your regex /${src}/ (${caseSaid}), labeled [${type}]`;
  return { action, type, re, context: [], explain, sentence: sentence.trim(), source: src, caseSensitive: !ci, raw: true, examples: [] };
}

export function parseRule(sentence) {
  let s = sentence.trim().replace(/[.!]+$/, '');
  if (!s) throw new RuleError('the rule is empty');
  let action = 'redact', m = ALLOW.exec(s);
  if (m) { action = 'allow'; s = s.slice(m[0].length); }
  else if ((m = REDACT.exec(s))) s = s.slice(m[0].length);
  if ((m = RAW.exec(s.trim()))) return rawRule(m, action, sentence);
  if (/^\/.*\/[a-z]*$/i.test(s.trim()) || /^\/[^/]+$/.test(s.trim())) throw new RuleError('that looks like a regex but it isn\'t closed with a /', 'Write it like /PO\\d{3,9}/ or regex: PO\\d{3,9}');
  let caseSensitive = false;
  if ((m = CASE_ON.exec(s))) { caseSensitive = true; s = (s.slice(0, m.index) + s.slice(m.index + m[0].length)).trim(); }
  else if ((m = CASE_OFF.exec(s))) s = (s.slice(0, m.index) + s.slice(m.index + m[0].length)).trim();
  s = s.replace(/[\s,]+$/, '');
  let label = null;
  m = /\s+(?:as|label(?:l)?ed(?:\s+as)?|called|named|with the label)\s+(?:an?\s+|the\s+)?([^"]+?)\s*$/i.exec(s);
  if (m && action === 'redact') { label = m[1]; s = s.slice(0, m.index); }
  let context = [];
  m = /\s+(?:that\s+comes?\s+|when\s+(?:it\s+)?(?:comes?\s+)?|if\s+(?:it\s+)?(?:comes?\s+)?)?(?:right\s+|just\s+)?(?:after|following|next\s+to|near|preceded\s+by|behind)\s+(?:the\s+)?(?:words?\s+|phrases?\s+|labels?\s+)?(.+)$/i.exec(s);
  if (m) { context = splitList(m[1]).map((c) => c.toLowerCase()); s = s.slice(0, m.index); }
  const w = what(s, !caseSensitive);
  const type = label ? typeName(label) : 'CUSTOM';
  const source = w.rx || `(?<![\\w])(?:${[...w.words].sort((a, b) => b.length - a.length).map(reEsc).join('|')})(?![\\w])`;
  // Capital/lowercase pieces need a case-sensitive regex; your words then carry their own [Pp][Oo] classes.
  const flags = caseSensitive || w.cased ? 'g' : 'gi';
  const caseSaid = caseSensitive ? ' (exact case)' : w.cased && !w.hasWords ? '' : ' (any case)';
  const explain = action === 'allow' ? `Never redact ${w.said}${caseSaid}`
    : `Redact ${w.said}${context.length ? ` when it comes right after ${context.map((c) => `'${c}'`).join(' or ')}` : ''}${caseSaid}, labeled [${type}]`;
  return { action, type, re: new RegExp(source, flags), context, explain, sentence: sentence.trim(), source, caseSensitive, examples: w.examples || (w.words ? w.words.slice(0, 2) : []) };
}

const contextOk = (rule, low, start) => {
  const before = low.slice(Math.max(0, start - 40), start);
  return rule.context.some((c) => new RegExp(`${reEsc(c)}[\\s:#.\\-]*(?:[a-z.]{1,6}[\\s:#.\\-]+){0,2}$`).test(before));
};

// Spans the rules find: { type, start, end, why }.
export function ruleSpans(text, rules) {
  const low = text.toLowerCase(), out = [];
  for (const r of rules) {
    if (r.action !== 'redact') continue;
    for (const m of text.matchAll(r.re)) {
      if (!m[0]) continue;
      if (r.context.length && !contextOk(r, low, m.index)) continue;
      out.push({ type: r.type, start: m.index, end: m.index + m[0].length, why: `your rule: "${r.sentence}"` });
    }
  }
  return out;
}

export function isAllowed(value, rules) {
  return rules.some((r) => r.action === 'allow' && new RegExp(`^(?:${r.re.source})$`, r.re.flags.replace('g', '')).test(value.trim()));
}
