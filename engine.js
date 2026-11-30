// Shared detection engine for every tool on this site.
// The fine-tuned DistilBERT model (models/pii-distilbert-v5) runs in the
// visitor's browser with transformers.js, then checksum and format rules
// double-check it. Nothing is sent to a server.
// transformers.js is loaded only when the model is, so the rules keep working when
// the CDN is blocked or offline. (extension/build.py drops the TF_ lines.)
const TF_URL = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1';
const TF_MODELS = new URL('models/', import.meta.url).href;
let Tensor;
import { parseRule, ruleSpans, isAllowed } from './english-rules.js?v=pt3';
import { FIRST_NAMES, LAST_NAMES, COMMON_WORDS } from './names.js?v=pt5';

const MODEL_ID = 'pii-distilbert-v5';
// The model learned on short texts and finds much more in long ones when it
// reads them in short windows (see benchmarks/compare.md), so pack about 126 pieces.
const MAX_TOKENS = 126;

// Friendly names and colors for the model's labels. Unknown labels still work.
const KNOWN = {
  NAME: ['Name', '#5cdbb6'], PERSON: ['Name', '#5cdbb6'], PER: ['Name', '#5cdbb6'],
  EMAIL: ['Email', '#7aabff'],
  PHONE: ['Phone', '#f0b75a'], PHONE_NUMBER: ['Phone', '#f0b75a'],
  CREDIT_CARD: ['Card number', '#ff7a9c'], CARD: ['Card number', '#ff7a9c'], CC: ['Card number', '#ff7a9c'], CREDIT_CARD_NUMBER: ['Card number', '#ff7a9c'],
  SSN: ['SSN', '#c792ff'], US_SSN: ['SSN', '#c792ff'],
  ADDRESS: ['Address', '#6fd3ff'], LOC: ['Location', '#6fd3ff'], LOCATION: ['Location', '#6fd3ff'],
  DATE: ['Date', '#e6e36a'], DOB: ['Date of birth', '#e6e36a'],
  IP: ['IP address', '#ffa26b'], IP_ADDRESS: ['IP address', '#ffa26b'],
  ACCOUNT: ['Account no.', '#b8e986'], BANK_ACCOUNT: ['Account no.', '#b8e986'],
  IBAN: ['IBAN', '#b8e986'], PASSPORT: ['Passport', '#9fd6ff'], DRIVER_LICENSE: ["Driver's license", '#a0f0c8'],
  API_KEY: ['API key', '#f78fe0'], ID_NUMBER: ['ID number', '#ffd27a'], DATE_OF_BIRTH: ['Date of birth', '#e6e36a'],
  USERNAME: ['Username', '#d6a2ff'], PASSWORD: ['Password', '#ff9f6b'],
  SECRET: ['Secret', '#ff9f6b'], PRIVATE_KEY: ['Private key', '#f78fe0'], PROFILE_URL: ['Profile link', '#9fd6ff'], MAC_ADDRESS: ['MAC address', '#ffa26b'],
};
const tokName = (t) => typeInfo(t).name.toUpperCase().replace(/'/g, '').replace(/[^A-Z]+/g, '_');
const EXTRA_COLORS = ['#ff9f6b', '#9fd6ff', '#d6a2ff', '#a0f0c8', '#ffd27a'];
const typeInfo = (t) => {
  const k = t.toUpperCase();
  if (KNOWN[k]) return { name: KNOWN[k][0], color: KNOWN[k][1] };
  let h = 0; for (const ch of k) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return { name: t.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase()), color: EXTRA_COLORS[h % EXTRA_COLORS.length] };
};
const isCard = (t) => /CARD|CREDIT|^CC$/i.test(t);
const isSsn = (t) => /SSN/i.test(t);
const isPhone = (t) => /PHONE/i.test(t);
const isIban = (t) => /IBAN/i.test(t);
function ibanOk(s) {
  const v = s.replace(/\s+/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(v)) return false;
  let r = 0;
  for (const c of v.slice(4) + v.slice(0, 4)) for (const d of String(parseInt(c, 36))) r = (r * 10 + +d) % 97;
  return r === 1;
}
// Well-known API key formats. Matches are redacted even if the model is unsure.
const API_KEY_RE = /\b(?:(?:sk|pk|rk)_(?:live|test)_[A-Za-z0-9]{16,}|sk-ant-[A-Za-z0-9_-]{32,}|sk-(?:proj-)?[A-Za-z0-9_-]{32,}|(?:AKIA|ASIA)[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,}|glpat-[A-Za-z0-9_-]{20,}|npm_[A-Za-z0-9]{36}|hf_[A-Za-z0-9]{30,}|shp(?:at|ss|ca)_[a-fA-F0-9]{32}|xox[abprs]-[A-Za-z0-9-]{20,}|AIza[0-9A-Za-z_-]{35}|SG\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}|eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,})/g;
// Secrets written as key=value or "key": "value" (passwords, tokens, client secrets).
const SECRET_KV_RE = /\b(?:pass(?:word|wd|phrase)?|pwd|secret|client_?secret|api_?key|apikey|access_?key|secret_?key|access_?token|auth_?token|refresh_?token|private_?key|token)["']?\s*[:=]\s*["']?(?<v>(?![\[<{*•]|\$\{|null\b|none\b|true\b|false\b|undefined\b|redacted\b|xxx)[^\s"',;&<>]{4,})/gi;
const BEARER_RE = /\b(?:Bearer|Basic|Token)\s+(?<v>[A-Za-z0-9._~+\/-]{16,}=*)/g;
const URL_PASS_RE = /\b[a-z][a-z0-9+.-]{1,20}:\/\/[^\s:@\/]{1,64}:(?<v>[^\s@\/]{3,128})@/gi;
const PEM_RE = /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----[\s\S]+?-----END (?:[A-Z]+ )*PRIVATE KEY-----/g;
// Key hints in logs and JSON: user=jalvarez, "name": "Priya Raman".
const USER_KV_RE = /\b(?:user(?:_?name)?|login|uid|owner|assignee|author|handle)["']?\s*[:=]\s*["']?(?<v>[A-Za-z][A-Za-z0-9._-]{2,31})(?![A-Za-z0-9._-]*@)(?=["'\s,;&)}\]]|$)/g;
const NAME_KV_RE = /\b(?:(?:(?:full|first|last|given|family|display|customer|contact|patient|employee)_?name)["']?\s*[:=]\s*["']?(?<v>\p{Lu}[\p{L}'’-]+(?: \p{Lu}[\p{L}'’-]+){0,3})|name["']?\s*[:=]\s*["']?(?<v2>\p{Lu}[\p{L}'’-]+(?: \p{Lu}[\p{L}'’-]+){1,3}))(?=["'\s,;&)}\]]|$)/gu;
const PROFILE_RE = /(?:https?:\/\/)?(?:www\.)?(?:linkedin\.com\/in|facebook\.com|instagram\.com|twitter\.com|x\.com|tiktok\.com\/@|threads\.net\/@)\/?[A-Za-z0-9_.-]{1,60}[A-Za-z0-9_-]/gi;
const IPV6_RE = /(?<![\w:])(?=[0-9A-Fa-f:]*:[0-9A-Fa-f]*:)[0-9A-Fa-f:]{2,39}(?![\w:])/g;
const MAC_RE = /(?<![\w:-])[0-9A-Fa-f]{2}(?:[:-][0-9A-Fa-f]{2}){5}(?![\w]|[:-][0-9A-Fa-f])/g;   // exactly six pairs, not part of a longer chain
const CARD_RE = /\b[2-6]\d{3}(?:[ -]?\d){9,15}\b/g;
const SSN_RE = /(?<![\w.])\d{3}([-. ])\d{2}\1\d{4}(?!\w|\.\d)/g;
const SSN_BARE_RE = /(?:ssn|social security(?: number| no\.?)?)\W{0,12}(?<v>\d{9})\b/gi;
// Phone numbers with a made-up area code still count when the text says they're
// phone numbers ("call 1-800-123-4567") or they're written only the way phones are.
const PHONE_WORDS_RE = /(?:phone|tel\b|tel\.|telephone|call|contact|mobile|cell|fax|text me|whatsapp|reach (?:me|us)|hotline|helpline|toll[- ]free|teléfono|telefono|móvil|movil|llam|téléphone|telefon|handy)/i;
const PHONE_RE = /(?:\+?1[\s.-]?)?(?:\(\d{3}\)|\b\d{3})[\s.-]?\d{3}[\s.-]?\d{4}\b/g;
const FORMATTED_PHONE_RE = /(?<![\w+-])(?:\+?1[ .-])?\(\d{3}\) ?\d{3}[ .-]\d{4}\b|(?<![\w+-])\+?1-\d{3}-\d{3}-\d{4}\b/g;
const INTL_PHONE_RE = /(?<![\w+])(?:\[\+\d{1,3}\]|\+\d{1,3})(?:[ .-]?(?:\(\d{1,5}\)|\d{1,5})){1,5}(?![\w-])/g;
// US health identifiers, each checked the way the issuer checks it.
const NPI_RE = /\bNPI(?:\s*(?:number|no\.?|#))?\W{0,6}(?<v>\d{10})\b/gi;
const MBI_RE = /(?<![A-Z0-9])[1-9][AC-HJKMNP-RT-Y][AC-HJKMNP-RT-Y0-9]\d-?[AC-HJKMNP-RT-Y][AC-HJKMNP-RT-Y0-9]\d-?[AC-HJKMNP-RT-Y]{2}\d{2}(?![A-Z0-9])/gi;
const DEA_RE = /(?<![A-Za-z0-9])[ABCDEFGHJKLMPRSTUX][A-Z9]\d{7}(?![A-Za-z0-9])/g;
const npiOk = (v) => v.length === 10 && luhn('80840' + v);
const deaOk = (v) => { const d = [...v.slice(2)].map(Number); return d.length === 7 && (d[0] + d[2] + d[4] + 2 * (d[1] + d[3] + d[5])) % 10 === d[6]; };
const intlPhoneOk = (v) => { const n = v.replace(/\D/g, '').length; return n >= 8 && n <= 15; };
function ipv6Ok(v) {
  const halves = v.split('::');
  if (halves.length > 2) return false;
  const groups = halves.map((h) => (h ? h.split(':') : []));
  if (groups.flat().some((g) => !/^[0-9a-f]{1,4}$/i.test(g))) return false;
  const n = groups.flat().length;
  return halves.length === 2 ? n <= 7 : n === 8;
}
const ssnOk = (v) => { const m = /^(\d{3})[-. ]?(\d{2})[-. ]?(\d{4})$/.exec(v.trim()); return !!m && m[1] !== '000' && m[1] !== '666' && m[1][0] !== '9' && m[2] !== '00' && m[3] !== '0000'; };
// ---------- names, addresses, personal dates and labeled IDs, found by rules ----------
// These run in every mode, so rules-only tools (Paste Guard, Log Scrubber, scans)
// find the same kinds of personal data as the model does. scrubpii/__init__.py
// carries the same patterns; tests/fixtures/rules.json keeps the two in step.
const UPC = 'A-ZÀ-ÖØ-Þ', LOC_ = 'a-zß-öø-ÿ', LETTER = `A-Za-zÀ-ÖØ-öø-ÿ`;
const NW = `[${UPC}](?:['’][${UPC}])?[${LOC_}]+(?:[${UPC}][${LOC_}]+)?(?:['’-](?!s(?![${LETTER}]))[${UPC}]?[${LOC_}]+)*`;   // one capitalized name word
const PARTICLE = '(?:(?:van|von|de|del|della|di|da|du|der|den|la|le|bin|ibn|al)\\s+)';
const FULL = `${NW}(?:[ \\t]+${PARTICLE}?${NW}){0,2}`;
// Case-insensitive cue words, written out so the same pattern works in Python and JavaScript.
const ci = (s) => s.replace(/[a-zà-ÿ]/g, (c) => (c.toUpperCase() !== c ? `[${c}${c.toUpperCase()}]` : c));
const cues = (list) => list.map(ci).join('|');
const STRONG_CUES = ['my name is', "my name's", 'name is', 'dear', 'attn', 'attention', 'patient', 'customer', 'client', 'applicant',
  'employee', 'tenant', 'cardholder', 'card holder', 'account holder', 'policyholder', 'policy holder', 'beneficiary', 'insured',
  'guarantor', 'spouse', 'emergency contact', 'next of kin', 'signed', 'signature', 'prepared by', 'submitted by', 'reported by',
  'requested by', 'approved by', 'authorized by', 'referred by', 'witness', 'me llamo', 'mi nombre es', "je m'appelle", 'mon nom est',
  'ich heiße', 'ich heisse', 'mein name ist', 'mi chiamo', 'il mio nome è', 'estimado', 'estimada', 'cher', 'chère', 'sehr geehrte',
  'sehr geehrter', 'gentile', 'paciente', 'patiente', 'patient\\(in\\)', 'paziente'];
const GREETINGS = ['hi', 'hello', 'hey', 'dear', 'thanks', 'thank you', 'regards', 'best', 'cheers', 'sincerely', 'love', 'hola', 'bonjour',
  'salut', 'hallo', 'ciao', 'gracias', 'merci', 'danke', 'grazie', 'i am', "i'm", 'this is', 'soy', 'sono', 'je suis', 'ich bin', 'ask', 'call', 'tell', 'cc', 'from', 'with', 'contact'];
const CUE_NAME_RE = new RegExp(`(?<![${LETTER}])(?:${cues(STRONG_CUES)})(?:[ \\t]*[:,-])?[ \\t]+(?:(?:Mr|Mrs|Ms|Miss|Mx|Dr|Prof)\\.?[ \\t]+)?(?<v>${FULL})`, 'g');
const GREET_NAME_RE = new RegExp(`(?<![${LETTER}])(?:${cues(GREETINGS)})[ \\t]*,?[ \\t]+(?<v>${NW})(?![${LETTER}])`, 'g');
const TITLE_NAME_RE = new RegExp(`(?<![${LETTER}.])(?:Mr|Mrs|Ms|Miss|Mx|Dr|Prof|Sr|Sra|Srta|Mme|Mlle|M\\.|Herr|Frau|Sig\\.ra|Sig|Dott\\.ssa|Dott)\\.?[ \\t]+(?<v>${FULL})`, 'g');
const NAME_LABEL_RE = new RegExp(`(?<![${LETTER}])(?<pre>[${LETTER}]+[ _])?(?:${ci('name')}|${ci('nombre')}|${ci('nom')}|${ci('nome')})[ \\t]*[:=][ \\t]*["']?(?<v>${FULL})`, 'g');
// Every run of capitalized words, tried from each word: "Sarah Johnson", "María García López".
const FIRST_LAST_RE = new RegExp(`(?<![${LETTER}0-9'’-])(?=(?<v>${NW}(?:[ \\t]+${PARTICLE}?${NW}){1,2}))`, 'g');
const LAST_FIRST_RE = new RegExp(`(?<![${LETTER}0-9'’-])(?=(?<v>${NW},[ \\t]+${NW}))`, 'g');
const NOT_SURNAME = new Set('street st avenue ave road rd lane ln drive dr court ct way place boulevard blvd inc llc ltd corp co company group university college hospital clinic bank foundation institute school center centre church county city state park river lake mountain airport station hotel monday tuesday wednesday thursday friday saturday sunday january february march april may june july august september october november december'.split(' '));
// "my name is" names any capitalized words; a role word ("Patient", "Dear", "Name:")
// also starts headings ("Patient Intake Form"), so after one a listed name must appear.
const SELF_CUE_RE = /^(?:my name(?: is|'s)|name is|me llamo|mi nombre es|je m'appelle|mon nom est|ich hei(?:ß|ss)e|mein name ist|mi chiamo|il mio nome è)/i;
const hasKnownName = (v) => v.split(/[\s,]+/).some((w) => FIRST_NAMES.has(w) || LAST_NAMES.has(w));
const isCommon = (w) => COMMON_WORDS.has(w.toLowerCase()) || NOT_SURNAME.has(w.toLowerCase());
// Keep a found name up to its last real name word: "Sarah Johnson Said" -> "Sarah Johnson".
function nameValue(v, { needFirst = false, minWords = 1 } = {}) {
  const words = [...v.matchAll(/\S+/g)];
  if (needFirst && !FIRST_NAMES.has(words[0][0])) return false;
  let keep = 0;
  for (let i = 0; i < words.length; i++) {
    const w = words[i][0];
    if (/^(?:van|von|de|del|della|di|da|du|der|den|la|le|bin|ibn|al)$/.test(w)) continue;
    if (i === 0 ? (!FIRST_NAMES.has(w) && !LAST_NAMES.has(w) && isCommon(w)) : (isCommon(w) && !(LAST_NAMES.has(w) && !NOT_SURNAME.has(w.toLowerCase())))) break;
    keep = i + 1;
  }
  if (keep < minWords) return false;
  const last = words[keep - 1];
  return v.slice(0, last.index + last[0].length);
}
const NOT_NAME_PRE = /^(?:file|company|business|product|host|domain|server|display|user|screen|brand|project|app|table|column|field|team|group|org|organization|event|device|bucket|key|class|function|variable|model|street|city|place|store|shop|site|page|item|plan|package|account|bank|school|hospital|medication|drug|pet|dog|cat|ship|vessel|course|room|building)[ _]$/i;
// Dates: numbers, or day + month name + year, in English, Spanish, French, German and Italian.
const MONTHS = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?'
  + '|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre'
  + '|janvier|février|fevrier|mars|avril|mai|juin|juillet|août|aout|septembre|octobre|novembre|décembre|decembre'
  + '|januar|jänner|februar|märz|maerz|juni|juli|oktober|dezember|gennaio|febbraio|aprile|maggio|giugno|luglio|settembre|ottobre|dicembre';
const DATE = `(?:\\d{1,2}[/.-]\\d{1,2}[/.-](?:\\d{4}|\\d{2})(?!\\d)|\\d{4}[/.-]\\d{1,2}[/.-]\\d{1,2}(?!\\d)|(?:${MONTHS})\\.?[ \\t]+\\d{1,2}(?:st|nd|rd|th)?,?[ \\t]+\\d{4}|\\d{1,2}(?:st|nd|rd|th|er|º|°)?\\.?[ \\t]+(?:of[ \\t]+|de[ \\t]+)?(?:${MONTHS})\\.?,?[ \\t]+(?:de[ \\t]+)?\\d{4})`;
const DOB_CUES = 'born(?: on| in)?|d\\.?o\\.?b\\.?|date[ _-]of[ _-]birth|birth[ _-]?date|birthday|bday|b-day|fecha de nacimiento|nacid[oa] el|née? le|date de naissance|geboren(?: am)?|geburtsdatum|geb\\.|data di nascita|nat[oa] il';
const DATE_CUES = 'admitted(?: on)?|admission(?: date)?|date of admission|discharged(?: on)?|discharge(?: date)?|date of discharge|date of service|visit(?:ed)?(?: on| date)?|seen on|appointment(?: on| date)?|date of death|died(?: on)?|deceased(?: on)?|passed away(?: on)?|date of injury|injured on|surgery(?: on| date)?|procedure(?: on| date)?|operated on|treated on|diagnosed on|diagnosis date|fecha de ingreso|fecha de alta|fallecid[oa] el|décédée? le|aufgenommen am|entlassen am|gestorben am|ricoverat[oa] il|dimess[oa] il|decedut[oa] il';
const DOB_RE = new RegExp(`\\b(?:${DOB_CUES})(?:[ \\t]+(?:is|was|of))?\\W{0,4}(?<v>${DATE})`, 'gi');
const PERSONAL_DATE_RE = new RegExp(`\\b(?:${DATE_CUES})(?:[ \\t]+(?:is|was|of))?\\W{0,4}(?<v>${DATE})`, 'gi');
// SSNs written other ways: partly masked, by their last four digits, or as an ITIN.
const MASKED_SSN_RE = /(?<![\w*•#-])(?:[Xx*•#]{3}[-. ]?[Xx*•#]{2}[-. ]?\d{4}|\d{3}[-. ]?[Xx*•#]{2}[-. ]?[Xx*•#]{4})(?![\w*•#])/g;
const SSN_LAST4_RE = /\b(?:ssn|social security(?: number)?|social)(?:[ \t]+(?:number|no\.?|#))?[ \t]+(?:ending(?: in| with)?|ends in|last (?:4|four)(?: digits)?(?: (?:are|is))?)\W{0,3}(?<v>\d{4})\b|\blast (?:4|four)(?: digits)? of (?:my |your |the |his |her |their )?(?:ssn|social(?: security(?: number)?)?)\W{0,6}(?:is[ \t]+)?(?<v2>\d{4})\b/gi;
const itinOk = (v) => /^9\d{2}[-. ]?(?:5\d|6[0-5]|7\d|8[0-8]|9[0-24-9])[-. ]?\d{4}$/.test(v);
// IDs written after what they are: "MRN 4471-22", "account no. 00123456", "passport: X1234567".
const ID_VALUE = '(?<v>(?=[A-Za-z0-9-]*\\d)[A-Za-z0-9](?:[A-Za-z0-9-]{2,22}[A-Za-z0-9]))(?![A-Za-z0-9-])';
const ABBR_ID_RE = new RegExp(`\\b(?<k>MRN|EIN|ITIN|TIN|VIN|NHS(?: [Nn]umber| [Nn]o\\.?)?|NINO|DLN?|SIN|NIF|NIE|DNI|CURP|RFC|PPSN|BSN|AHV|SVNR|PESEL)\\b\\W{0,6}(?:is[ \\t]+)?${ID_VALUE}`, 'g');
const WORD_ID_RE = new RegExp(`\\b(?<k>(?:passport|account|acct\\.?|a/c|routing|aba|driver'?s?[ -]licen[cs]e|driving licen[cs]e|codice fiscale|steuer-?id)(?:[ \\t]?(?:number|num|no\\.?|nr\\.?|n[º°o]\\.?|#|id|code|número|numéro|nummer|numero))?|(?:medical record|patient|chart|bank account|checking|savings|policy|member|subscriber|beneficiary|insurance|health plan|medicaid|medicare|loan|mortgage|employee|staff|student|badge|licen[cs]e|permit|tax|taxpayer|national insurance|national id|citizen|voter|vehicle|license plate|serial|pasaporte|passeport|reisepass|passaporto|cuenta|compte|konto|conto)[ \\t]?(?:number|num|no\\.?|nr\\.?|n[º°o]\\.?|#|id|code|número|numéro|nummer|numero))\\W{0,6}(?:is[ \\t]+)?${ID_VALUE}`, 'gi');
const idType = (k) => (/pass|reisepass/i.test(k) ? 'PASSPORT' : /licen|^DLN?$/i.test(k) ? 'DRIVER_LICENSE' : /acc|acct|a\/c|routing|aba|checking|savings|cuenta|compte|konto|conto/i.test(k) ? 'ACCOUNT' : 'ID_NUMBER');
const idOk = (v) => !/^(?:19|20)\d{2}$/.test(v) && !/^\d{1,3}$/.test(v);
const VIN_RE = /\b(?=[A-HJ-NPR-Z0-9]*\d)(?=[A-HJ-NPR-Z0-9]*[A-HJ-NPR-Z])[A-HJ-NPR-Z0-9]{17}\b/g;
function vinOk(v) {
  const val = (c) => (/\d/.test(c) ? +c : 'ABCDEFGHJKLMNPRSTUVWXYZ'.indexOf(c) >= 0 ? [1, 2, 3, 4, 5, 6, 7, 8, 1, 2, 3, 4, 5, 7, 9, 2, 3, 4, 5, 6, 7, 8, 9]['ABCDEFGHJKLMNPRSTUVWXYZ'.indexOf(c)] : -1);
  const w = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2];
  const sum = [...v].reduce((s, c, i) => s + val(c) * w[i], 0) % 11;
  return (sum === 10 ? 'X' : String(sum)) === v[8];
}
const NINO_RE = /\b(?!BG|GB|NK|KN|TN|NT|ZZ)[A-CEGHJ-PR-TW-Z][A-CEGHJ-NPR-TW-Z] ?\d{2} ?\d{2} ?\d{2} ?[A-D]\b/g;
// Street addresses: US style, European style, PO boxes, "City, ST 12345" and "Address: ...".
const STATES = 'AL|AK|AZ|AR|CA|CO|CT|DE|DC|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|PR|GU|VI';
const CAPW = `[${UPC}][${LETTER}'’-]*`;
const CITY = `${CAPW}(?:[ \\t]${CAPW}){0,2}`;
const SUFFIXES = 'Street|St|Avenue|Ave|Av|Road|Rd|Boulevard|Blvd|Lane|Ln|Drive|Dr|Court|Ct|Way|Place|Pl|Terrace|Ter|Circle|Cir|Highway|Hwy|Parkway|Pkwy|Square|Sq|Trail|Trl|Loop|Alley|Plaza|Pike|Crescent|Cres|Expressway|Expy|Freeway|Fwy|Turnpike|Tpke|Causeway';
const ADDR_UNIT = '(?:,?[ \\t]+(?:Apt|Apartment|Suite|Ste|Unit|Fl|Floor|Rm|Room|Bldg|Building|#)\\.?[ \\t]*#?[ \\t]*[A-Za-z0-9-]{1,6}\\b)?';
const US_TAIL = `(?:,?[ \\t]+${CITY}(?:,[ \\t]*|[ \\t]+)(?:${STATES})\\b(?:[ \\t]+\\d{5}(?:-\\d{4})?)?)?`;
const STREET_RE = new RegExp(`\\b(?!(?:19|20)\\d\\d\\b)\\d{1,6}[A-Za-z]?(?:-\\d{1,5})?,?[ \\t]+(?:(?:N|S|E|W|NE|NW|SE|SW|North|South|East|West)\\.?[ \\t]+)?(?:(?:\\d{1,3}(?:st|nd|rd|th)|${CAPW})[ \\t]+){1,4}?(?:${SUFFIXES})\\.?(?![${LETTER}])(?:[ \\t]+(?:N|S|E|W|NE|NW|SE|SW)\\b\\.?)?${ADDR_UNIT}${US_TAIL}`, 'g');
const EU_TAIL = `(?:,?[ \\t]+\\d{4,5}[ \\t]+${CAPW}(?:[ \\t]${CAPW})?)?`;
const EU_LINK = `(?:(?:de|del|de la|des|du|di|della|dei|degli|delle|le|la|les|el|los|las|d['’])[ \\t]*)`;
const EU_STREET_RE = new RegExp(`(?<![${LETTER}])(?:Calle|C/|Avenida|Avda\\.|Paseo|Plaza|Camino|Carrera|Rue|Boulevard|Chemin|Impasse|Allée|Quai|Via|Viale|Piazza|Corso|Largo|Vicolo|calle|avenida|paseo|rue|chemin|impasse|allée|quai|viale|piazza|corso|vicolo)[ \\t]+${EU_LINK}{0,2}${CAPW}(?:[ \\t]+${EU_LINK}?${CAPW}){0,3},?[ \\t]*(?:n[º°o.]?[ \\t]*)?\\d{1,5}[A-Za-z]?\\b${EU_TAIL}`, 'g');
const FR_STREET_RE = new RegExp(`\\b\\d{1,5}(?:[ \\t]?(?:bis|ter))?,?[ \\t]+(?:rue|avenue|boulevard|bd|place|chemin|impasse|allée|quai|cours|route)[ \\t]+${EU_LINK}?${CAPW}(?:[ \\t]+${EU_LINK}?${CAPW}){0,3}${EU_TAIL}`, 'g');
const DE_STREET_RE = new RegExp(`(?<![${LETTER}])[A-ZÄÖÜ][a-zäöüß]+(?:-[A-ZÄÖÜ][a-zäöüß]+)*(?:straße|strasse|str\\.|weg|gasse|platz|allee|damm|ufer)[ \\t]+\\d{1,4}[a-z]?\\b${EU_TAIL}`, 'g');
const PO_BOX_RE = /\b(?:P\.?[ \t]?O\.?|Post Office)[ \t]*Box[ \t]+\d{1,6}\b/gi;
const CITY_STATE_ZIP_RE = new RegExp(`(?<![${LETTER}])${CITY},[ \\t]*(?:${STATES})[ \\t]+\\d{5}(?:-\\d{4})?\\b`, 'g');
const ADDRESS_KV_RE = new RegExp(`(?<![${LETTER}])(?<pre>(?:email|e-mail|ip|mac|web|url|wallet|bitcoin|btc|eth|server|host|memory)[ _-]?)?(?:${ci('address')}|${ci('addr')}|${ci('dirección')}|${ci('direccion')}|${ci('adresse')}|${ci('indirizzo')}|${ci('anschrift')})["']?[ \\t]*[:=][ \\t]*["']?(?<v>(?=[^\\n"']*\\d)[A-Za-z0-9À-ÿ#][^\\n"';|*(]{5,100}?)(?=[ \\t]*["';|\\n]|[ \\t]*$)`, 'g');
const IBAN_RE = /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,4})?\b/g;
// Area codes in use in the US and Canada (from Google's libphonenumber data).
const AREA_CODES = new Set('201 202 203 204 205 206 207 208 209 210 212 213 214 215 216 217 218 219 220 223 224 225 226 227 228 229 231 234 235 236 239 240 242 246 248 249 250 251 252 253 254 256 260 262 263 267 269 270 272 274 276 279 281 283 284 289 301 302 303 304 305 306 307 308 309 310 312 313 314 315 316 317 318 319 320 321 323 325 326 327 329 330 331 332 334 336 337 339 340 341 343 345 346 347 350 351 352 354 360 361 363 364 365 367 368 369 380 382 385 386 401 402 403 404 405 406 407 408 409 410 412 413 414 415 416 417 418 419 423 424 425 428 430 431 432 434 435 437 438 440 441 442 443 445 447 448 450 458 463 464 468 469 470 472 473 474 475 478 479 480 484 500 501 502 503 504 505 506 507 508 509 510 512 513 514 515 516 517 518 519 520 521 522 523 524 525 526 527 528 529 530 531 533 534 539 540 541 544 548 551 557 559 561 562 563 564 566 567 570 571 572 573 574 575 577 579 580 581 582 584 585 586 587 588 600 601 602 603 604 605 606 607 608 609 610 612 613 614 615 616 617 618 619 620 622 623 626 628 629 630 631 633 636 639 640 641 645 646 647 649 650 651 656 657 658 659 660 661 662 667 669 670 671 672 678 680 681 682 683 689 701 702 703 704 705 706 707 708 709 712 713 714 715 716 717 718 719 720 724 725 726 727 728 730 731 732 734 737 740 742 743 747 753 754 757 758 760 762 763 765 769 770 771 772 773 774 775 778 779 780 781 782 784 785 786 787 800 801 802 803 804 805 806 807 808 809 810 812 813 814 815 816 817 818 819 820 825 826 828 829 830 831 832 833 835 838 839 840 843 844 845 847 848 849 850 854 855 856 857 858 859 860 862 863 864 865 866 867 868 870 872 873 876 877 878 879 888 900 901 902 903 904 905 906 907 908 909 910 912 913 914 915 916 917 918 919 920 925 928 929 930 931 934 936 937 938 939 940 941 942 943 945 947 948 949 951 952 954 956 959 970 971 972 973 978 979 980 983 984 985 986 989'.split(' '));
const isUsPhone = (d) => d.length === 10 && d !== '2147483647' && d !== '4294967295' && AREA_CODES.has(d.slice(0, 3)) && /^[2-9]/.test(d[3]);
// Shapes used to grow a partly-found entity to its full extent.
const SHAPES = [
  [/EMAIL/i, /(?<![\p{L}\p{N}._%+-])(?<!:\/\/[^\s@\/]{0,256})[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/gu],
  [/PHONE/i, /(?:\+?1[\s.-]?)?(?:\(\d{3}\)|\b\d{3})[\s.-]?\d{3}[\s.-]?\d{4}\b/g],
  [/SSN/i, /\b\d{3}-\d{2}-\d{4}\b/g],
  [/CARD|CREDIT/i, /\b\d{4}(?:[ -]?\d{4}){2}[ -]?\d{1,7}\b/g],
  [/IP/i, /\b(?:\d{1,3}\.){3}\d{1,3}\b/g],
  [/IBAN/i, IBAN_RE],
  [/API/i, API_KEY_RE],
  [/PASSWORD/i, /[^\s,;]+(?<![.!?])/g],   // the whole password, symbols included
];

const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const personType = () => Object.keys(id2labelTypes).find((t) => /PERSON|NAME|^PER$/i.test(t)) || 'PERSON';
let tokenizer, model, id2label, id2labelTypes = { PERSON: 1, EMAIL: 1, PHONE: 1, SSN: 1, CREDIT_CARD: 1, IBAN: 1, IP_ADDRESS: 1, API_KEY: 1 };
let userRules = [];

// ---------- validators (same idea as the full service) ----------
function luhn(digits) {
  let sum = 0, dbl = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = +digits[i];
    if (dbl) { d *= 2; if (d > 9) d -= 9; }
    sum += d; dbl = !dbl;
  }
  return sum % 10 === 0;
}
function validate(span) {
  const digits = span.text.replace(/\D/g, '');
  if (isCard(span.type)) {
    if (digits.length < 13 || digits.length > 19) return { ok: false, msg: `✗ ${digits.length} digits, not a card number` };
    return luhn(digits) ? { ok: true, msg: '✓ Passes Luhn checksum' } : { ok: false, msg: '✗ Fails Luhn checksum' };
  }
  if (isSsn(span.type)) {
    if (!ssnOk(span.text)) return { ok: false, msg: '✗ Not a valid SSN format' };
    return { ok: true, msg: '✓ Valid SSN format' };
  }
  if (isPhone(span.type) && digits.length < 7) return { ok: false, msg: '✗ Too few digits for a phone number' };
  if (/EMAIL/i.test(span.type) && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(span.text)) return { ok: false, msg: '✗ Not an email address' };
  if (isIban(span.type)) return ibanOk(span.text) ? { ok: true, msg: '✓ Passes IBAN checksum' } : { ok: false, msg: '✗ Fails IBAN checksum' };
  if (/IP/i.test(span.type)) {
    const parts = span.text.split('.');
    if (parts.length !== 4 || parts.some((p) => !/^\d{1,3}$/.test(p) || +p > 255)) return { ok: false, msg: '✗ Not a valid IP address' };
  }
  return null;
}

// ---------- model ----------
// Split text into words the same way BERT's basic tokenizer does (whitespace and
// punctuation), keeping character offsets so results map back onto the text.
function words(text) {
  const out = [];
  for (const m of text.matchAll(/[\p{L}\p{N}\p{M}]+|[^\s\p{L}\p{N}\p{M}]/gu)) out.push({ text: m[0], start: m.index, end: m.index + m[0].length });
  return out;
}
const pieceCache = new Map();
function pieces(word) {
  let ids = pieceCache.get(word);
  if (!ids) { ids = tokenizer.encode(word, { add_special_tokens: false }); if (pieceCache.size > 20000) pieceCache.clear(); pieceCache.set(word, ids); }
  return ids;
}

// The model runs one call at a time (typing and file jobs share it).
let modelQueue = Promise.resolve();
function runModel(feeds) {
  const next = modelQueue.then(() => model(feeds));
  modelQueue = next.catch(() => {});
  return next;
}

async function classify(text, onProgress) {
  const ws = words(text);
  const cls = tokenizer.cls_token_id ?? 101, sep = tokenizer.sep_token_id ?? 102;
  // Pack words into windows of at most MAX_TOKENS pieces.
  const windows = []; let cur = [], n = 0;
  for (const w of ws) {
    const ids = pieces(w.text);
    if (!ids.length) continue;
    // Start a new window when this one is full, or near full at a sentence end.
    const prev = cur[cur.length - 1];
    const atEnd = prev && /[.!?:;]$|\n/.test(prev.text + text.slice(prev.end, w.start));
    if (cur.length && (n + ids.length > MAX_TOKENS || (atEnd && n > MAX_TOKENS * 0.75))) { windows.push(cur); cur = []; n = 0; }
    cur.push({ ...w, ids: ids.slice(0, MAX_TOKENS) }); n += Math.min(ids.length, MAX_TOKENS);
  }
  if (cur.length) windows.push(cur);

  const labeled = [];
  for (const [wi, win] of windows.entries()) {
    // Let the page breathe (and show progress) on long inputs.
    if (onProgress && wi % 4 === 0) { onProgress(wi / windows.length); await new Promise((r) => setTimeout(r)); }
    const ids = [cls]; const firstIdx = [];
    for (const w of win) { firstIdx.push(ids.length); ids.push(...w.ids); }
    ids.push(sep);
    const shape = [1, ids.length];
    const { logits } = await runModel({
      input_ids: new Tensor('int64', BigInt64Array.from(ids, BigInt), shape),
      attention_mask: new Tensor('int64', new BigInt64Array(ids.length).fill(1n), shape),
    });
    const L = logits.dims[2], data = logits.data;
    win.forEach((w, i) => {
      const off = firstIdx[i] * L;
      let max = -Infinity, arg = 0;
      for (let k = 0; k < L; k++) if (data[off + k] > max) { max = data[off + k]; arg = k; }
      let z = 0; for (let k = 0; k < L; k++) z += Math.exp(data[off + k] - max);
      labeled.push({ ...w, label: id2label[arg] ?? 'O', score: 1 / z });
    });
  }
  return mergeSpans(text, labeled);
}

const NEXT_WORD_RE = new RegExp(`^[ \\t]+(${PARTICLE}?${NW})(?![${LETTER}0-9]|[ \\t]*:)`);
const PREV_WORD_RE = new RegExp(`(?<![${LETTER}0-9'’-])(${NW})[ \\t]+$`);
function growNames(text, spans, index) {
  for (const s of spans) {
    if (!/PERSON|NAME|^PER$/i.test(s.type) || s.custom) continue;
    let grew = false;
    for (let n = 0; n < 2; n++) {
      const m = NEXT_WORD_RE.exec(text.slice(s.end, s.end + 60));
      const w = m && m[1].replace(/^\S+\s+(?=\S)/, (p) => (/^(?:van|von|de|del|della|di|da|du|der|den|la|le|bin|ibn|al)\s/.test(p) ? '' : p));
      if (!m || (isCommon(w) && !LAST_NAMES.has(w)) || NOT_SURNAME.has(w.toLowerCase())) break;
      if (spans.some((o) => o !== s && o.start < s.end + m[0].length && o.end > s.end)) break;
      s.end += m[0].length; grew = true;
    }
    const p = PREV_WORD_RE.exec(text.slice(Math.max(0, s.start - 40), s.start));
    if (p && FIRST_NAMES.has(p[1]) && !spans.some((o) => o !== s && o.end > s.start - p[0].length && o.start < s.start)) { s.start -= p[0].length; grew = true; }
    if (grew) index(s);
  }
}

// Turn per-word labels (B-EMAIL, I-EMAIL, O, ...) into whole entities.
function mergeSpans(text, labeled) {
  const spans = []; let open = null;
  for (const w of labeled) {
    if (w.label === 'O') { open = null; continue; }
    const m = /^([BIESLU])-(.+)$/.exec(w.label);
    const prefix = m ? m[1] : 'I', type = m ? m[2] : w.label;
    const gap = open ? text.slice(open.end, w.start) : '';
    // Continue the open entity for I- tags of the same type, or when the word is
    // glued to it with no space (e.g. the model splits "555-123-4567" across labels).
    const continues = open && !/\n/.test(gap) && ((open.type === type && !'BSU'.includes(prefix)) || gap === ''
      || (open.type === type && /PERSON|NAME/i.test(type) && gap === ' ')); // "José" + "Álvarez" is one name
    if (continues) { open.end = w.end; open.scores.push(w.score); open.votes[type] = (open.votes[type] || 0) + 1; }
    else { open = { type, start: w.start, end: w.end, scores: [w.score], votes: { [type]: 1 } }; spans.push(open); }
    if (prefix === 'E' || prefix === 'L' || prefix === 'S' || prefix === 'U') open = null;
  }
  for (const s of spans) s.type = Object.entries(s.votes).sort((a, b) => b[1] - a[1])[0][0];
  // Format rules: an entity grows to the full email/phone/etc. it is part of,
  // and phone vs SSN is settled by shape.
  const shapes = SHAPES.map(([t, re]) => [t, [...text.matchAll(re)].map((m) => [m.index, m.index + m[0].length])]);
  for (const s of spans) {
    for (const [t, ranges] of shapes) {
      if (!t.test(s.type)) continue;
      const r = ranges.find(([a, b]) => s.start < b && s.end > a);
      if (r) { s.start = Math.min(s.start, r[0]); s.end = Math.max(s.end, r[1]); }
    }
    if (isSsn(s.type) || isPhone(s.type)) {
      const t = text.slice(s.start, s.end).trim(), digits = t.replace(/\D/g, '');
      const ssnType = Object.keys(id2labelTypes).find(isSsn), phoneType = Object.keys(id2labelTypes).find(isPhone);
      if (/^\d{3}-\d{2}-\d{4}$/.test(t) && ssnType) s.type = ssnType;
      else if (digits.length >= 10 && digits.length <= 11 && phoneType) s.type = phoneType;
    }
  }
  // Overlap lookups through buckets, so long texts with thousands of finds stay
  // linear. A span is (re)added after it grows; stale entries are filtered out.
  const B = 256, buckets = new Map();
  const index = (s) => { for (let k = Math.floor(s.start / B); k <= Math.floor((s.end - 1) / B); k++) { let l = buckets.get(k); if (!l) buckets.set(k, l = []); l.push(s); } };
  const overlapping = (a, b) => {
    const out = new Set();
    for (let k = Math.floor(a / B); k <= Math.floor((b - 1) / B); k++) for (const s of buckets.get(k) || []) if (s.start < b && s.end > a) out.add(s);
    return [...out];
  };
  const add = (s) => { spans.push(s); index(s); };
  spans.forEach(index);
  // Safety net: a 10-digit number whose first three digits are a real US or
  // Canadian area code (e.g. 662 in "6626341142") is a phone number. It is
  // redacted even if the model missed it, called it something else, or was unsure.
  const phoneType = Object.keys(id2labelTypes).find(isPhone);
  if (phoneType) {
    for (const [a, b] of shapes.find(([t]) => t.test(phoneType))[1]) {
      const d = text.slice(a, b).replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
      if (!isUsPhone(d)) continue;
      const hits = overlapping(a, b);
      if (!hits.length) { add({ type: phoneType, start: a, end: b, scores: [1], rule: 'found', area: d.slice(0, 3) }); continue; }
      for (const s of hits) {
        if (isPhone(s.type) || validate({ type: s.type, text: text.slice(s.start, s.end) })?.ok === false) {
          s.type = phoneType; s.rule = 'confirmed'; s.area = d.slice(0, 3);
          s.start = Math.min(s.start, a); s.end = Math.max(s.end, b); index(s);
        }
      }
    }
  }
  // Same idea for IBANs (with a valid checksum), well-known API key formats,
  // card numbers that pass Luhn and well-formed SSNs.
  const cardOk = (v) => luhn(v.replace(/\D/g, ''));
  const ipOk = (v) => v.split('.').every((p) => +p <= 255);
  for (const [type, re, ok, why, soft, exact] of [['IBAN', IBAN_RE, ibanOk, 'passes the IBAN checksum'], ['API_KEY', API_KEY_RE, () => true, 'matches a known API key format'],
    ['PRIVATE_KEY', PEM_RE, () => true, 'a private key block'],
    ['PASSWORD', SECRET_KV_RE, (v) => !/^\d{1,6}$/.test(v) && !/[()]|^\$|^(?:process|os|env|config|settings|self|this|input|req|request|args|params|form)\./i.test(v) && !/^[A-Za-z_]\w*\.[A-Za-z_][\w.]*$/.test(v), "a value after 'password', 'secret' or 'token'"],
    ['API_KEY', BEARER_RE, (v) => /\d/.test(v) && /[A-Za-z]/.test(v), 'a bearer token'],
    ['PASSWORD', URL_PASS_RE, () => true, 'a password inside a link', false, true],
    ['CREDIT_CARD', CARD_RE, cardOk, 'passes the Luhn checksum'], ['SSN', SSN_RE, ssnOk, 'valid SSN format'],
    ['EMAIL', /(?<![\p{L}\p{N}._%+-])(?<!:\/\/[^\s@\/]{0,256})[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/gu, () => true, 'email address format'],
    ['IP_ADDRESS', /(?<!\b(?:v|ver|version)\.?\s?)\b(?:\d{1,3}\.){3}\d{1,3}\b(?!\.\d)/gi, ipOk, 'valid IP address'],
    ['IP_ADDRESS', IPV6_RE, ipv6Ok, 'valid IPv6 address'],
    ['PHONE', FORMATTED_PHONE_RE, () => true, 'written like a phone number'],
    ['PHONE', INTL_PHONE_RE, intlPhoneOk, 'international phone number (+country code)'],
    ['PHONE', PHONE_RE, 'context', "phone-shaped number after 'phone', 'call' or 'contact'"],
    ['SSN', SSN_BARE_RE, ssnOk, "9 digits right after 'SSN'"],
    ['ID_NUMBER', NPI_RE, npiOk, 'NPI (provider number) with a valid check digit'],
    ['ID_NUMBER', MBI_RE, () => true, 'Medicare Beneficiary Identifier format'],
    ['ID_NUMBER', DEA_RE, deaOk, 'DEA registration number with a valid check digit'],
    ['MAC_ADDRESS', MAC_RE, () => true, 'MAC address format'],
    ['PROFILE_URL', PROFILE_RE, (v) => !/\/(?:home|login|share|intent|search|explore|hashtag)\/?$/i.test(v), 'a social media profile link'],
    ['DATE_OF_BIRTH', DOB_RE, () => true, "a date right after 'born' or 'DOB'"],
    ['DATE', PERSONAL_DATE_RE, () => true, "a date right after 'admitted', 'discharged', 'died' or 'visit'"],
    ['SSN', MASKED_SSN_RE, () => true, 'a partly masked SSN'],
    ['SSN', SSN_LAST4_RE, () => true, "the last four digits of an SSN"],
    ['ID_NUMBER', SSN_RE, itinOk, 'ITIN (taxpayer number) format'],
    [(m) => idType(m.groups.k), ABBR_ID_RE, idOk, 'an ID number after its label (MRN, EIN, VIN ...)'],
    [(m) => idType(m.groups.k), WORD_ID_RE, idOk, "an ID number after its label ('account no.', 'passport', 'member ID' ...)"],
    ['ID_NUMBER', VIN_RE, vinOk, 'vehicle identification number with a valid check digit'],
    ['ID_NUMBER', NINO_RE, () => true, 'UK National Insurance number format'],
    ['ADDRESS', STREET_RE, () => true, 'a street address (number, street name, street type)', 'same'],
    ['ADDRESS', FR_STREET_RE, () => true, 'a street address (number, street type, name)', 'same'],
    ['ADDRESS', EU_STREET_RE, () => true, 'a street address (street type, name, number)', 'same'],
    ['ADDRESS', DE_STREET_RE, () => true, 'a street address (street name, number)', 'same'],
    ['ADDRESS', PO_BOX_RE, () => true, 'a PO box', 'same'],
    ['ADDRESS', CITY_STATE_ZIP_RE, () => true, "a city, state and ZIP code", 'same'],
    ['ADDRESS', ADDRESS_KV_RE, (v, m) => !m.groups.pre, "a value after 'address:'", 'same'],
    ['USERNAME', USER_KV_RE, (v) => !/^(?:id|null|none|anonymous|guest|system|root|admin|unknown|true|false)$/i.test(v), "a value after 'user='", true],
    ['PERSON', NAME_KV_RE, (v) => !/^(?:Null|None|Unknown|Test|Default|N\/A)$/.test(v), "a value after 'name='", true],
    ['PERSON', NAME_LABEL_RE, (v, m) => { const r = !(m.groups.pre && NOT_NAME_PRE.test(m.groups.pre)) && nameValue(v); return r && hasKnownName(r) && r; }, "a value after 'Name:'", true],
    ['PERSON', TITLE_NAME_RE, (v) => nameValue(v), "a name after 'Mr', 'Ms' or 'Dr'", true],
    ['PERSON', CUE_NAME_RE, (v, m) => { const r = nameValue(v); return r && (SELF_CUE_RE.test(m[0]) || hasKnownName(r)) && r; }, "a name after 'my name is', 'Dear' or 'patient'", true],
    ['PERSON', GREET_NAME_RE, (v) => FIRST_NAMES.has(v) && v, "a first name after 'Hi' or 'Thanks'", true],
    ['PERSON', FIRST_LAST_RE, (v) => nameValue(v, { needFirst: true, minWords: 2 }), 'a known first name and a surname', true],
    ['PERSON', LAST_FIRST_RE, (v) => { const [l, f] = v.split(/,\s+/); return LAST_NAMES.has(l) && FIRST_NAMES.has(f) && !isCommon(l) && v; }, "a surname, then a known first name ('Johnson, Sarah')", true]]) {
    for (const m of text.matchAll(re)) {
      let v = m.groups?.v ?? m.groups?.v2 ?? m[0];
      const a = m[0] === '' ? m.index : m.index + m[0].lastIndexOf(v);   // a lookahead match starts where its value does
      if (ok === 'context') { if (!PHONE_WORDS_RE.test(text.slice(Math.max(0, a - 40), a))) continue; }
      else { const r = ok(v, m); if (!r) continue; if (typeof r === 'string') v = r; }   // a string: the value, trimmed at its end
      const b = a + v.length, t = typeof type === 'function' ? type(m) : type;
      const hits = overlapping(a, b);
      if (!hits.length) { add({ type: t, start: a, end: b, scores: [1], rule: 'found', why }); continue; }
      if (soft === 'same') {   // grows a find of the same kind (an address the model found in part), never relabels another
        for (const s of hits) if (!s.custom && /ADDRESS|LOC/i.test(s.type) && !s.rule) { s.start = Math.min(s.start, a); s.end = Math.max(s.end, b); s.rule = 'confirmed'; s.why = why; s.scores = [1]; index(s); }
        continue;
      }
      if (soft) continue;   // a key hint never overrides what the model or a stronger rule found
      for (const s of hits) {
        if (s.rule) continue;   // an earlier, more specific rule already settled this one
        // A card, SSN, email or IP rule only relabels a find whose own label fails its check.
        if (['PHONE', 'CREDIT_CARD', 'SSN', 'EMAIL', 'IP_ADDRESS'].includes(t) && s.type !== t && validate({ type: s.type, text: text.slice(s.start, s.end) })?.ok !== false) continue;
        s.type = t; s.rule = 'confirmed'; s.why = why; s.scores = [1];
        if (exact) { s.start = a; s.end = b; } else { s.start = Math.min(s.start, a); s.end = Math.max(s.end, b); }
        index(s);
      }
    }
  }
  // A name the model found in part keeps its surname and first name: "Sarah" in
  // "Sarah Johnson\nEmail: ..." grows to "Sarah Johnson", "Johnson" grows back to "Sarah Johnson".
  growNames(text, spans, index);
  // Names the model missed but the text gives away: "Sarah Johnson" next to
  // sarah.johnson@..., and every other mention of a name already found.
  const addName = (a, b, why) => { if (!overlapping(a, b).length) add({ type: personType(), start: a, end: b, scores: [1], rule: 'found', why }); };
  const reEsc = (v) => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const wanted = new Map(), odd = new Set();   // "sarah johnson" -> why; names that aren't plain capitalized words
  const plainName = /^\p{Lu}[\p{L}'’-]*(?:\s+\p{Lu}[\p{L}'’-]*){0,3}$/u;
  for (const e of spans.filter((x) => /EMAIL/i.test(x.type))) {
    const parts = text.slice(e.start, e.end).split('@')[0].split(/[._-]+/).filter((p) => /^\p{L}{2,}$/u.test(p));
    if (parts.length >= 2 && parts.length <= 3) { const k = parts.join(' ').toLowerCase(); if (!wanted.has(k)) wanted.set(k, 'the same name as in an email address'); }
  }
  for (const e of spans.filter((x) => /PERSON|NAME/i.test(x.type) && !x.rule && avg(x.scores) >= 0.5)) {
    const name = text.slice(e.start, e.end);
    if (name.length < 3 || !/^\p{Lu}/u.test(name)) continue;
    if (plainName.test(name)) { const k = name.split(/\s+/).join(' ').toLowerCase(); if (!wanted.has(k)) wanted.set(k, 'the same name found elsewhere in the text'); }
    else if (odd.size < 50) odd.add(name);
  }
  if (wanted.size) {
    // Every run of capitalized words, checked against the wanted names in one pass.
    for (const run of text.matchAll(/(?<![\p{L}\p{N}])\p{Lu}[\p{L}'’-]*(?:\s+\p{Lu}[\p{L}'’-]*)*/gu)) {
      // "Johnson's" and "Johnson-" match "Johnson".
      const words = [...run[0].matchAll(/\S+/g)].map((w) => { const t = w[0].replace(/(?:['’]s)?['’-]*$/u, ''); return [run.index + w.index, run.index + w.index + t.length, t.toLowerCase()]; });
      for (let x = 0; x < words.length; x++) {
        for (let n = Math.min(4, words.length - x); n >= 1; n--) {
          const why = wanted.get(words.slice(x, x + n).map((w) => w[2]).join(' '));
          if (why) { addName(words[x][0], words[x + n - 1][1], why); x += n - 1; break; }
        }
      }
    }
  }
  for (const name of odd) for (const m of text.matchAll(new RegExp(`(?<![\\p{L}\\p{N}])${reEsc(name)}(?![\\p{L}\\p{N}])`, 'gu'))) addName(m.index, m.index + name.length, 'the same name found elsewhere in the text');
  // Your own rules win where they overlap what the model or the rules found.
  for (const c of ruleSpans(text, userRules)) {
    const hits = spans.filter((s) => s.start < c.end && s.end > c.start);
    if (hits.some((h) => h.custom)) continue;            // an earlier rule of yours already has it
    for (const h of hits) { c.start = Math.min(c.start, h.start); c.end = Math.max(c.end, h.end); spans.splice(spans.indexOf(h), 1); }
    spans.push({ type: c.type, start: c.start, end: c.end, scores: [1], rule: 'found', why: c.why, custom: true });
  }
  // Drop entities swallowed by a grown one, then build the results.
  const kept = [];
  for (const s of spans.sort((a, b) => a.start - b.start)) {
    const prev = kept[kept.length - 1];
    if (prev && s.start < prev.end) { prev.end = Math.max(prev.end, s.end); prev.scores.push(...s.scores); }
    else kept.push(s);
  }
  // "1600 Pennsylvania Ave NW, Washington" + "DC 20500" is one address.
  for (let i = kept.length - 1; i > 0; i--) {
    const a = kept[i - 1], b = kept[i];
    if (/ADDRESS|LOC/i.test(a.type) && /ADDRESS|LOC/i.test(b.type) && /^[ ,]{1,3}$/.test(text.slice(a.end, b.start))) {
      a.end = b.end; a.scores.push(...b.scores); kept.splice(i, 1);
    }
  }
  for (let i = kept.length - 1; i >= 0; i--) {
    const s = kept[i];
    // A secret or username grown over its key ("password=hunter2") keeps only the value.
    const kv = /^[A-Za-z_][\w.-]{0,40}["']?\s*[:=](?!\/\/)\s*["']?(?=\S)/.exec(text.slice(s.start, s.end));
    if (kv && /PASSWORD|SECRET|API|USER|TOKEN/i.test(s.type) && s.end - s.start > kv[0].length + 2) s.start += kv[0].length;
    while (s.end > s.start && /["'`]/.test(text[s.end - 1]) && !/["'`]/.test(text[s.start])) s.end--;
    // Model guesses that are too short to be personal data ("Q3", "B", "12").
    const t = text.slice(s.start, s.end);
    if (!s.rule && /ADDRESS|LOC/i.test(s.type) && (t.length <= 3 || /^(?:Q[1-4]|[A-Z]?\d{1,3}[A-Z]?)$/i.test(t))) kept.splice(i, 1);
  }
  return kept.map((s) => {
    const span = { type: s.type, start: s.start, end: s.end, text: text.slice(s.start, s.end), score: s.scores.reduce((a, b) => a + b, 0) / s.scores.length, rule: s.rule === 'found', sure: !!s.rule };
    span.check = s.why ? { ok: true, msg: s.rule === 'found' ? `✓ Caught by a rule (${s.why})` : `✓ ${s.why[0].toUpperCase()}${s.why.slice(1)}` }
      : s.rule === 'found' ? { ok: true, msg: `✓ Caught by the area code rule (${s.area} is a real area code)` }
      : s.rule === 'confirmed' ? { ok: true, msg: `✓ ${s.area} is a real area code` } : validate(span);
    return span;
  }).filter((sp) => !isAllowed(sp.text, userRules));
}

let fakeSeed = '';
const hash = (str) => { let h = 2166136261; for (const c of fakeSeed + str) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h; };
const pick = (arr, h) => arr[h % arr.length];
const FAKE_FIRST = ['Alex', 'Jordan', 'Taylor', 'Morgan', 'Casey', 'Riley', 'Jamie', 'Avery', 'Quinn', 'Rowan', 'Drew', 'Skyler',
  'Harper', 'Elliot', 'Reese', 'Parker', 'Sage', 'Logan', 'Emerson', 'Hayden', 'Kendall', 'Blake', 'Cameron', 'Dakota',
  'Finley', 'Jesse', 'Kai', 'Marlowe', 'Noel', 'Oakley', 'Peyton', 'Remy', 'Sasha', 'Tatum', 'Wren', 'Ari',
  'Ellis', 'Frankie', 'Greer', 'Indy', 'Jules', 'Lane', 'Micah', 'Nico', 'Phoenix', 'Robin', 'Shay', 'Toby'];
const FAKE_LAST = ['Rivera', 'Brooks', 'Hayes', 'Bennett', 'Foster', 'Reed', 'Parker', 'Ellis', 'Morgan', 'Price', 'Shaw', 'Lane',
  'Carter', 'Delgado', 'Fischer', 'Garrison', 'Holloway', 'Ibarra', 'Jensen', 'Kowalski', 'Lindqvist', 'Mercer', 'Navarro', 'Okafor',
  'Pennington', 'Quintero', 'Rasmussen', 'Sandoval', 'Thornton', 'Underwood', 'Vasquez', 'Whitaker', 'Yamada', 'Zimmerman', 'Abbott', 'Calloway',
  'Donovan', 'Esposito', 'Fairbanks', 'Gallagher', 'Hendricks', 'Iverson', 'Keller', 'Lowell', 'Montague', 'Nakamura', 'Ostrowski', 'Prescott'];
const STREETS = ['Maple', 'Cedar', 'Willow', 'Harbor', 'Juniper', 'Lakeview', 'Sycamore', 'Birch', 'Orchard', 'Highland', 'Meadow', 'Ridge', 'Aspen', 'Chestnut', 'Linden', 'Magnolia'];
const SUFFIX = ['Street', 'Avenue', 'Road', 'Lane', 'Drive', 'Court', 'Way', 'Place'];
const CITIES = ['Springfield', 'Riverton', 'Fairview', 'Lakewood', 'Georgetown', 'Ashford', 'Brookside', 'Clearwater', 'Kingsport', 'Millbrook'];
const TEST_CARDS = ['4111 1111 1111 1111', '5500 0000 0000 0004', '3782 822463 10005', '6011 1111 1111 1117', '4012 8888 8888 1881', '5105 1051 0510 5100', '3714 496353 98431', '6011 0009 9013 9424'];
// Put new digits into the old number's shape, so "(415) 555-0198" stays "(xxx) xxx-xxxx".
const intoShape = (shape, digits) => { let i = 0; return shape.replace(/\d/g, () => digits[i++] ?? '0'); };
function fakeFor(s) {
  const t = s.type.toUpperCase(), h = hash(t + '|' + s.text);
  const first = pick(FAKE_FIRST, h), last = pick(FAKE_LAST, h >>> 8);
  if (/USER/.test(t)) return `${first}${last}${h % 100}`.toLowerCase();
  if (/PERSON|NAME|PER$/.test(t)) return s.text.trim().includes(' ') ? `${first} ${last}` : first;
  if (/EMAIL/.test(t)) return `${first}.${last}@example.com`.toLowerCase();
  if (/PHONE/.test(t)) {
    // 555-0100..0199 are reserved for fiction in the US and Canada.
    const d = s.text.replace(/\D/g, ''), tail = `555${'01' + String(h % 100).padStart(2, '0')}`;
    const area = String(200 + (h >>> 5) % 700).replace(/^(\d)(\d)/, (m, a, b) => `${a}${b === '1' ? '2' : b}`);
    if (d.length === 10) return intoShape(s.text, area + tail);
    if (d.length === 11 && d[0] === '1') return intoShape(s.text, '1' + area + tail);
    let k = h; return s.text.replace(/\d/g, (c, i) => (i < 3 && s.text.trim().startsWith('+') ? c : String((k = Math.imul(k ^ 7, 16777619) >>> 0) % 10)));
  }
  if (/SSN/.test(t)) return intoShape(s.text.replace(/\D/g, '').length === 9 ? s.text : '000-00-0000', `9${String(h % 100).padStart(2, '0')}${String((h >>> 7) % 90 + 10)}${String((h >>> 3) % 9000 + 1000)}`); // SSNs never start with 9
  if (/CARD|CREDIT/.test(t)) { // public test card numbers, same length and layout as the real one
    const digits = s.text.replace(/\D/g, '');
    const all = TEST_CARDS.filter((x) => x.replace(/\D/g, '') !== digits), same = all.filter((x) => x.replace(/\D/g, '').length === digits.length);
    const pickd = pick(same.length ? same : all, h), fd = pickd.replace(/\D/g, '');
    if (fd.length === digits.length) { let i = 0; return s.text.replace(/\d/g, () => fd[i++]); }
    return /^\d+$/.test(s.text.trim()) ? fd : s.text.includes('-') ? pickd.replace(/ /g, '-') : pickd;
  }
  if (/IP/.test(t)) return s.text.includes(':') ? `2001:db8::${(h % 65535).toString(16)}` : `203.0.113.${h % 254 + 1}`;  // documentation-only ranges
  if (/MAC/.test(t)) return `00:00:5e:00:53:${(h % 256).toString(16).padStart(2, '0')}`.replace(/:/g, s.text.includes('-') ? '-' : ':'); // documentation-only range
  if (/IBAN/.test(t)) return pick(['GB82 WEST 1234 5698 7654 32', 'DE89 3704 0044 0532 0130 00', 'FR14 2004 1010 0505 0001 3M02 606']
    .filter((x) => x.replace(/\s/g, '') !== s.text.replace(/\s/g, '')), h); // published example IBANs
  if (/PASSPORT/.test(t)) return `X${String(h % 1e8).padStart(8, '0')}`;
  if (/DRIVER|LICEN/.test(t)) return `D${String(h % 1e7).padStart(7, '0')}`;
  if (/DATE|DOB|BIRTH/.test(t)) {
    // Keep the format: 04/12/1985 -> 09/23/1971, 1985-04-12 -> 1971-09-23, March 3, 1990 -> July 19, 1968.
    const y = 1950 + h % 50, mo = 1 + (h >>> 4) % 12, dd = 1 + (h >>> 9) % 28, p2 = (n) => String(n).padStart(2, '0');
    const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    let m;
    if ((m = /^(\d{4})([/.-])(\d{1,2})\2(\d{1,2})$/.exec(s.text))) return `${y}${m[2]}${p2(mo)}${m[2]}${p2(dd)}`;
    if ((m = /^(\d{1,2})([/.-])(\d{1,2})\2(\d{2}|\d{4})$/.exec(s.text))) return `${p2(+m[1] > 12 ? dd : mo)}${m[2]}${p2(+m[1] > 12 ? mo : dd)}${m[2]}${m[4].length === 2 ? String(y).slice(2) : y}`;
    if (/[A-Za-z]/.test(s.text)) return /^\d/.test(s.text) ? `${dd} ${MONTHS[mo - 1]} ${y}` : `${MONTHS[mo - 1]} ${dd}, ${y}`;
    return `${p2(mo)}/${p2(dd)}/${y}`;
  }
  if (/PASSWORD/.test(t)) return '••••••••';
  if (/PRIVATE_KEY/.test(t)) return '-----BEGIN PRIVATE KEY-----\n(removed)\n-----END PRIVATE KEY-----';
  if (/PROFILE|URL/.test(t)) return `https://example.com/@${first}${last}`.toLowerCase();
  if (/ID_NUMBER/.test(t)) { let k = h; return s.text.replace(/\d/g, () => String((k = Math.imul(k ^ 9, 16777619) >>> 0) % 10)); }
  if (/ADDRESS|LOC/.test(t)) {
    const street = `${h % 9000 + 100} ${pick(STREETS, h >>> 3)} ${pick(SUFFIX, h >>> 7)}`;
    if (/\d/.test(s.text) || /\b(st|street|ave|avenue|rd|road|lane|ln|dr|drive|way|blvd)\b/i.test(s.text)) {
      // Keep the extra parts the original had: ", City", ", ST 12345".
      const parts = s.text.split(/,\s*/);
      const rest = parts.slice(1).map((p, i) => (/\d{5}/.test(p) ? p.replace(/[A-Z]{2}/, 'ZZ').replace(/\d{5}(-\d{4})?/, String(10000 + h % 89999)) : i === 0 ? pick(CITIES, h >>> 11) : p.replace(/\p{L}+/gu, () => pick(CITIES, h >>> 13))));
      return [street, ...rest].join(', ');
    }
    return pick(CITIES, h >>> 11);   // a place name on its own ("Denver") becomes another place name
  }
  if (/API/.test(t)) return `sk_example_${(h.toString(16) + (h >>> 5).toString(16)).padEnd(16, '0')}`;
  // Anything else keeps its shape: digits become other digits, letters other letters.
  let k = h;
  return s.text.replace(/[A-Za-z0-9]/g, (c) => {
    k = Math.imul(k ^ c.charCodeAt(0), 16777619) >>> 0;
    if (/\d/.test(c)) return String(k % 10);
    const l = String.fromCharCode(97 + (k % 26));
    return c === c.toUpperCase() ? l.toUpperCase() : l;
  });
}

// A stand-in email for a person's real email, in the same pattern (maria.lopez,
// lopez_maria, mlopez, marial), built from that person's stand-in name. null if the
// address doesn't look like it is made from the name.
export function emailLike(email, realName, fakeName) {
  const local = email.split('@')[0].toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''), L = local.replace(/[^a-z]/g, ''), sep = local.match(/[._-]/)?.[0] ?? '';
  const parts = (n) => n.toLowerCase().normalize('NFD').replace(/[^a-z ]/g, '').trim().split(/\s+/);
  const rp = parts(realName), fp = parts(fakeName);
  const [a, b, fa, fb] = [rp[0], rp[rp.length - 1], fp[0], fp[fp.length - 1]];
  if (!a || !b || a === b || !fa || !fb) return null;
  let fl = null;
  if (a.length > 2 && b.length > 2 && L.includes(a) && L.includes(b)) fl = L.indexOf(a) <= L.indexOf(b) ? fa + sep + fb : fb + sep + fa;
  else if (b.length > 2 && (L === a[0] + b)) fl = fa[0] + (local.replace(/\d+$/, '').length > L.length ? sep : '') + fb;
  else if (a.length > 2 && L === a + b[0]) fl = fa + fb[0];
  else if (a.length > 2 && L === a) fl = fa;
  return fl && `${fl}@example.com`;
}

// A stand-in that no other real value in `used` (fake -> real) already has, so two
// different people never collapse into one fake person.
function fakeUnique(s, used) {
  for (let salt = 0; salt < 60; salt++) {
    const f = fakeFor(salt ? { type: s.type, text: `${s.text}#${salt}` } : s);
    const owner = used.get(f);
    if ((owner === undefined || owner === s.text) && f !== s.text) { used.set(f, s.text); return f; }
  }
  return fakeFor(s);
}
const setFakeSeed = (seed) => { fakeSeed = seed ? `${seed}|` : ''; };

// ---------- public API ----------
export { typeInfo, tokName, fakeFor, fakeUnique, setFakeSeed, luhn, ibanOk, ssnOk, parseRule };
export const isReady = () => !!model;

// Rules only, synchronous: for places that must decide right away (a paste handler).
export function detectRules(text) {
  if (!text.trim()) return [];
  return mergeSpans(text, []).filter((s) => !(s.check && !s.check.ok));
}

// Every find with its score and check, before the confidence and check filters
// (Redact me shows the unsure ones too). fast: rules only.
export async function detectAll(text, { fast = false, onProgress } = {}) {
  if (!text.trim()) return [];
  return (!fast && model) ? classify(text, onProgress) : mergeSpans(text, []);
}
// Rules already read by parseRule (the rules panel hands these over).
export function setParsedRules(rules) { userRules = rules; }

// Every kind of personal data the detector finds, the same in every tool and in
// scrubpii (scrubpii.ENTITY_TYPES). tests/fixtures/all-pii.json has one of each.
export const ENTITY_TYPES = ['PERSON', 'EMAIL', 'PHONE', 'ADDRESS', 'SSN', 'DATE_OF_BIRTH', 'DATE', 'CREDIT_CARD', 'IBAN', 'ACCOUNT',
  'ID_NUMBER', 'PASSPORT', 'DRIVER_LICENSE', 'IP_ADDRESS', 'MAC_ADDRESS', 'USERNAME', 'PASSWORD', 'API_KEY', 'PRIVATE_KEY', 'PROFILE_URL'];

// Load the model once per page. onProgress(fraction, loadedMB, totalMB).
let loading;
export function load(onProgress = () => {}) {
  if (loading) return loading;
  const files = {};
  const progress_callback = (p) => {
    if (p.status === 'progress' && p.total) {
      files[p.file] = [p.loaded, p.total];
      const [l, t] = Object.values(files).reduce((s, [x, y]) => [s[0] + x, s[1] + y], [0, 0]);
      onProgress(l / t, l / 1e6, t / 1e6);
    }
  };
  loading = (async () => {
    const { AutoTokenizer, AutoModelForTokenClassification, env, Tensor: T } = await import(TF_URL);
    Tensor = T;
    env.allowRemoteModels = false;
    env.allowLocalModels = true;
    env.localModelPath = TF_MODELS;
    tokenizer = await AutoTokenizer.from_pretrained(MODEL_ID, { progress_callback });
    model = await AutoModelForTokenClassification.from_pretrained(MODEL_ID, { dtype: 'q8', device: 'wasm', progress_callback });
    id2label = model.config.id2label;
    id2labelTypes = {};
    for (const l of Object.values(id2label)) if (l !== 'O') id2labelTypes[l.replace(/^[BIESLU]-/, '')] = true;
  })().catch((e) => { loading = null; throw e; });   // a failed download can be retried
  return loading;
}

// Plain-English rules ("hide employee IDs like EMP-####"), one per line.
export function setRules(lines) {
  const read = [], errors = [];
  for (const line of lines.map((l) => l.trim()).filter(Boolean)) {
    try { read.push(parseRule(line)); } catch (e) { errors.push({ line, error: e.message }); }
  }
  userRules = read;
  return { rules: read, errors };
}

// Find personal data. With the model loaded (and fast !== true) the model reads
// the text and the rules check it; otherwise only the rules run, which is
// instant and still finds every type in ENTITY_TYPES: names (known first names,
// "Name:", "Dear", "Mr"), street addresses, personal dates, SSNs, IDs and the rest.
//
// recall: true is for de-identification, where a miss costs more than an extra
// redaction: the model's less sure finds count (from 25% instead of 50%), and a
// find it is at least 50% sure of is kept even when its format check fails.
export async function detect(text, { fast = false, threshold, recall = false, onProgress } = {}) {
  if (!text.trim()) return [];
  const min = threshold ?? (recall ? 0.25 : 0.5);
  const spans = (!fast && model) ? await classify(text, onProgress) : mergeSpans(text, []);
  return spans.filter((s) => (s.sure || s.score >= min) && !(s.check && !s.check.ok && !(recall && s.score >= 0.5)));
}

// Replace each span. how: 'label' -> [EMAIL], 'mask' -> ████, 'fake' -> a
// realistic stand-in, 'token' -> <EMAIL_1> (reversible with the returned key).
//
// Text that already looks like a placeholder (a literal "<EMAIL_1>", "[email_1]" or
// bare EMAIL_1 the user wrote) comes back from restore() exactly as written: new
// placeholders skip its number, and one this key already gives a value to becomes
// a placeholder of its own (<TEXT_1>), whose value is the literal text.
export const TOKEN_LIKE = /\b([A-Za-z]+(?:_[A-Za-z]+)*)_(\d+)\b/g;
export function apply(text, spans, how = 'label', key = new Map()) {
  const counts = {};
  for (const tok of key.keys()) { const m = /^<([A-Z_]+)_(\d+)>$/.exec(tok); if (m) counts[m[1]] = Math.max(counts[m[1]] || 0, +m[2]); }
  if (how === 'token') spans = guardLiterals(text, spans, key, counts);
  const byValue = new Map([...key].map(([tok, v]) => [v, tok]));
  let out = '', pos = 0;
  for (const s of spans) {
    let rep;
    if (how === 'token') {
      rep = byValue.get(s.text);
      if (!rep) { const n = tokName(s.type); counts[n] = (counts[n] || 0) + 1; rep = `<${n}_${counts[n]}>`; byValue.set(s.text, rep); key.set(rep, s.text); }
    } else if (how === 'fake') rep = fakeFor(s);
    else if (how === 'mask') rep = '█'.repeat(s.text.length);
    else rep = `[${typeInfo(s.type).name.toUpperCase()}]`;
    out += text.slice(pos, s.start) + rep; pos = s.end;
  }
  return { text: out + text.slice(pos), key };
}

function guardLiterals(text, spans, key, counts) {
  const literal = [];
  let pos = 0;
  const gaps = [...spans.map((s) => { const g = [pos, s.start]; pos = s.end; return g; }), [pos, text.length]];
  for (const [a, b] of gaps) {
    for (const m of text.slice(a, b).matchAll(TOKEN_LIKE)) {
      const name = m[1].toUpperCase(), tok = `<${name}_${m[2]}>`;
      if (key.has(tok) && key.get(tok) !== m[0]) literal.push({ type: 'TEXT', text: m[0], start: a + m.index, end: a + m.index + m[0].length, sure: true });
      else counts[name] = Math.max(counts[name] || 0, +m[2]);
    }
  }
  return literal.length ? [...spans, ...literal].sort((x, y) => x.start - y.start) : spans;
}

// Put real values back where tokens are. Also copes with tokens an AI model
// re-spaced or re-cased, like "< name_1 >" or "[NAME_1]".
export function restore(text, key) {
  const norm = new Map([...key].map(([tok, v]) => [tok.replace(/[<>]/g, '').toUpperCase(), v]));
  return text.replace(/[<\[]\s*([A-Za-z_]+_\d+)\s*[>\]]/g, (m, t) => norm.get(t.toUpperCase()) ?? m);
}

export const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
