// Social Security numbers, in every common way they are written. The De-Identifier runs
// this on top of the detector, so an SSN is replaced even where the model or the shared
// rules don't flag it:
//
//   123-45-6789   123 45 6789   123.45.6789   123–45–6789    the 3-2-4 shape, any one separator
//   SSN: 123456789   social security no. 123456789            9 plain digits after an SSN word
//   XXX-XX-6789   ***-**-6789   xxx xx 6789   SSN *****6789    masked, with the last 4 showing
//   SSN ending in 6789   last 4 of SSN: 6789                  the last 4 alone, when the words say so
//
// Without an SSN word nearby, a 3-2-4 number must look like a real SSN (no 000, 666 or
// 9xx area, no 00 group, no 0000 serial). With one, any 3-2-4 or 9-digit number is
// taken, so ITINs and made-up test numbers are covered too.
// python/src/scrubpii/deid.py mirrors this; both run tests/fixtures/deid/ssn.json.

const SEP = '[-. \\u2013]';
const MASK = '[Xx*#\\u2022]';
// The words that say an SSN follows: SSN, S.S.N., SS#, SS no, Soc Sec, Social Security (number/no/#), taxpayer ID.
const CTX = '(?<![A-Za-z])(?:s\\.?s\\.?n\\.?s?|ss#|ss ?no\\.?|soc(?:ial)?\\.? ?sec(?:urity)?\\.?(?: ?(?:number|num|no\\.?|#))?|taxpayer id(?:entification)?(?: number)?)(?![A-Za-z])';
const WITH_WORD = new RegExp(`${CTX}(?<gap>[^\\d\\n]{0,30}?)(?<v>\\d{3}(?<s1>${SEP}?)\\d{2}\\k<s1>\\d{4}|${MASK}{3}(?<s2>${SEP}?)${MASK}{2}\\k<s2>\\d{4}|(?<l4>\\d{4}))(?!\\d)`, 'gid');
const SHAPE = new RegExp(`(?<![\\w.\\u2013-])(\\d{3})(${SEP})(\\d{2})\\2(\\d{4})(?![\\w\\u2013-]|\\.\\d)`, 'g');
const MASKED = new RegExp(`(?<![\\w*#\\u2022])${MASK}{3}(${SEP})${MASK}{2}\\1\\d{4}(?!\\d)`, 'g');
const LAST4_WORDS = /last|end|final/i;

export const ssnValid = (area, group, serial) => area !== '000' && area !== '666' && area[0] !== '9' && group !== '00' && serial !== '0000';

// [{ start, end, text, type: 'SSN', last4? }], sorted, no overlaps. last4 marks a bare
// "6789": it is replaced where it was found, but not hunted for elsewhere in the file.
export function ssnSpans(text) {
  const out = [];
  for (const m of text.matchAll(WITH_WORD)) {
    const [a, b] = m.indices.groups.v;
    if (m.groups.l4) {
      const before = text.slice(Math.max(0, m.index - 25), a).split(/[.;!?\n]\s/).pop();   // this sentence only
      if (!LAST4_WORDS.test(before)) continue;
    }
    out.push({ start: a, end: b, text: m.groups.v, type: 'SSN', ...(m.groups.l4 ? { last4: true } : {}) });
  }
  for (const m of text.matchAll(SHAPE)) if (ssnValid(m[1], m[3], m[4])) out.push({ start: m.index, end: m.index + m[0].length, text: m[0], type: 'SSN' });
  for (const m of text.matchAll(MASKED)) out.push({ start: m.index, end: m.index + m[0].length, text: m[0], type: 'SSN' });
  out.sort((x, y) => x.start - y.start || (y.end - y.start) - (x.end - x.start));
  const clean = [];
  for (const s of out) if (!clean.length || s.start >= clean[clean.length - 1].end) clean.push(s);
  return clean;
}
