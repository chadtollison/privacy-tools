// Putting the real values back into an AI's answer, including while it streams.
// Pure functions with no DOM, so tests/chat.test.mjs can run them in Node.

// A placeholder as the AI might write it back: <PERSON_1>, [PERSON_1], {PERSON_1},
// < person_1 >, or bare PERSON_1. Small models re-space and re-case them.
const TOKEN_RE = /(?:(?:<|\[|\{\{?)\s*)?\b([A-Za-z]+(?:_[A-Za-z]+)*_\d+)\b(?:\s*(?:>|\]|\}\}?))?/g;

// The end of a chunk that could be the start of a placeholder ("<PERS", "[EMAIL_", "CARD_1").
// It's held back until the next chunk shows how it ends, so a split token never flashes.
const PARTIAL_RE = /(?:(?:<|\[|\{\{?)\s*[A-Za-z_]*\d*|\b[A-Z][A-Z_]*\d*|(?:<|\[|\{\{?)\s*[A-Za-z]+(?:_[A-Za-z]+)*_\d+\s*)$/;

// Split an answer into text and placeholder pieces.
// key: Map of '<PERSON_1>' -> real value. Returns [{ text } | { text, token, real }].
// A placeholder that isn't in the key (the AI made one up) comes back with real: null.
export function pieces(answer, key) {
  const byName = new Map();
  for (const [tok, real] of key) {
    const m = /^<([A-Z_]+_\d+)>$/.exec(tok);
    if (m) byName.set(m[1], [tok, real]);
  }
  const out = [];
  let pos = 0;
  for (const m of answer.matchAll(TOKEN_RE)) {
    const name = m[1].toUpperCase();
    const hit = byName.get(name);
    const bracketed = /^[<[{]/.test(m[0]);
    // A bare word like COVID_19 is only a placeholder when it's one we made.
    if (!hit && !(bracketed && /^[A-Z]+(?:_[A-Z]+)*_\d+$/.test(m[1]))) continue;
    if (m.index > pos) out.push({ text: answer.slice(pos, m.index) });
    out.push({ text: m[0], token: hit ? hit[0] : `<${name}>`, real: hit ? hit[1] : null });
    pos = m.index + m[0].length;
  }
  if (pos < answer.length) out.push({ text: answer.slice(pos) });
  return out;
}

// The answer as plain text with the real values back in.
export function restoreText(answer, key) {
  return pieces(answer, key).map((p) => (p.token ? p.real ?? p.text : p.text)).join('');
}

// While streaming: how much of the text so far is safe to show. The rest might be
// the first half of a placeholder. When the stream ends, show everything.
export function settled(textSoFar, done = false) {
  if (done) return textSoFar;
  const m = PARTIAL_RE.exec(textSoFar);
  return m ? textSoFar.slice(0, m.index) : textSoFar;
}

// Which real values appear in a request body as sent (the leak check).
// JSON escapes quotes, slashes and non-ASCII, so check both spellings.
export function leaks(body, realValues) {
  const found = [];
  for (const v of realValues) {
    if (!v) continue;
    const json = JSON.stringify(v).slice(1, -1);
    if (body.includes(v) || body.includes(json)) found.push(v);
  }
  return found;
}
