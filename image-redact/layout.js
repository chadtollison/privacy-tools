// From words with boxes (OCR, or a PDF's own text) to text the detector can read,
// and from the detector's finds back to boxes on the image. No DOM, so tests can run it.

// words: [{ text, x0, y0, x1, y1, line }] in reading order. Returns { text, words }
// where each word also gets start/end offsets into text.
export function layout(words) {
  let text = '', prevLine = null;
  const out = [];
  for (const w of words) {
    if (!w.text.trim()) continue;
    // A line that continues the one above it (same column, no gap) joins with a space,
    // so a card number wrapped over two lines still reads as one number.
    // A word broken with a hyphen at the end of a line ("harborline-" / "insurance.com") rejoins.
    if (prevLine !== null) text += w.line === prevLine ? ' ' : w.flows ? (/[-‐]$/.test(text) ? '' : ' ') : '\n';
    out.push({ ...w, start: text.length, end: text.length + w.text.length });
    text += w.text;
    prevLine = w.line;
  }
  return { text, words: out };
}

// Spans (character ranges) -> one box per span per line, padded a little so the
// edges of letters don't peek out. Boxes are in the same pixel space as the words.
export function spansToBoxes(spans, words, { pad = 3, maxW = Infinity, maxH = Infinity } = {}) {
  const boxes = [];
  for (const s of spans) {
    const hit = words.filter((w) => w.start < s.end && w.end > s.start);
    const byLine = new Map();
    for (const w of hit) {
      // A span that starts or ends inside a word (an email inside "<maria@x.co>") covers
      // only its share of that word, measured by characters.
      // Character widths are a guess, and OCR glues stray marks onto words (":Maria"), so
      // only trim a word when 3+ characters fall outside the find, and then leave a margin
      // of one character: covering a stray bracket is fine, uncovering a letter is not.
      const cw = (w.x1 - w.x0) / Math.max(1, w.text.length);
      const pre = Math.max(s.start, w.start) - w.start, post = w.end - Math.min(s.end, w.end);
      const x0 = w.x0 + (pre >= 3 ? cw * (pre - 1) : 0), x1 = w.x1 - (post >= 3 ? cw * (post - 1) : 0);
      const cur = byLine.get(w.line);
      if (cur) { cur.x0 = Math.min(cur.x0, x0); cur.x1 = Math.max(cur.x1, x1); cur.y0 = Math.min(cur.y0, w.y0); cur.y1 = Math.max(cur.y1, w.y1); }
      else byLine.set(w.line, { x0, x1, y0: w.y0, y1: w.y1 });
    }
    // OCR sometimes splits a letter off a word and files it under a line of its own
    // ("M" + "aria"). Pull in tiny fragments that sit right against a box's ends.
    for (const r of byLine.values()) {
      const h = r.y1 - r.y0;
      for (let grew = true; grew;) {
        grew = false;
        for (const w of words) {
          if (hit.includes(w) || w.text.length > 2) continue;
          const ov = Math.min(r.y1, w.y1) - Math.max(r.y0, w.y0);
          if (ov < 0.5 * Math.min(h, w.y1 - w.y0)) continue;
          const left = w.x1 >= r.x0 - h * 0.4 && w.x0 < r.x0, right = w.x0 <= r.x1 + h * 0.4 && w.x1 > r.x1;
          if (!left && !right) continue;
          r.x0 = Math.min(r.x0, w.x0); r.x1 = Math.max(r.x1, w.x1); r.y0 = Math.min(r.y0, w.y0); r.y1 = Math.max(r.y1, w.y1);
          hit.push(w); grew = true;
        }
      }
    }
    let part = 0;
    for (const r of byLine.values()) {
      part++;
      const x = Math.max(0, r.x0 - pad), y = Math.max(0, r.y0 - pad);
      boxes.push({ x, y, w: Math.min(maxW - x, r.x1 - r.x0 + pad * 2), h: Math.min(maxH - y, r.y1 - r.y0 + pad * 2), type: s.type, text: s.text, source: s.rule ? 'rule' : 'model', score: s.score, check: s.check?.msg || '', part, parts: byLine.size });
    }
  }
  return boxes;
}

// Tesseract's block tree -> flat words in reading order, one line id per text line.
// Words it is unsure of are kept: a missed SSN is worse than a stray box.
export function wordsFromTesseract(data, scale = 1) {
  const words = [];
  let line = 0;
  for (const block of data.blocks || []) for (const para of block.paragraphs || []) for (const ln of para.lines || []) {
    line++;
    for (const w of ln.words || []) {
      const b = w.bbox;
      words.push({ text: w.text, x0: b.x0 / scale, y0: b.y0 / scale, x1: b.x1 / scale, y1: b.y1 / scale, line, conf: w.confidence });
    }
  }
  return words;
}

// pdf.js text items -> words, in the rendered page's pixel space.
// transform maps PDF space to the canvas (viewport.transform). Each item is a run of
// text on one baseline; its width is split across characters evenly.
export function wordsFromPdfText(items, transform) {
  const [a, b, c, d, e, f] = transform;
  const apply = (x, y) => [a * x + c * y + e, b * x + d * y + f];
  const words = [];
  let line = 0, lastY = null;
  for (const it of items) {
    if (!it.str || !it.str.trim()) { if (it.hasEOL) lastY = null; continue; }
    const [, , , fh, tx, ty] = it.transform;
    const h = Math.abs(it.height || fh || 10), w = it.width || h * 0.5 * it.str.length;
    if (lastY === null || Math.abs(ty - lastY) > h * 0.5) line++;
    lastY = it.hasEOL ? null : ty;
    const cw = w / it.str.length;
    for (const m of it.str.matchAll(/\S+/g)) {
      const [x0, y1] = apply(tx + cw * m.index, ty - h * 0.22);
      const [x1, y0] = apply(tx + cw * (m.index + m[0].length), ty + h * 0.9);
      words.push({ text: m[0], x0: Math.min(x0, x1), x1: Math.max(x0, x1), y0: Math.min(y0, y1), y1: Math.max(y0, y1), line });
    }
  }
  return words;
}

// OCR on a screenshot often reads straight across a sidebar, a message and a details
// panel as one line. Split lines at wide gaps, group the pieces into columns by where
// they start, and read each column top to bottom. Each piece becomes its own line;
// a piece that sits right under the previous one in its column "flows" from it.
export function reorder(words) {
  const lines = new Map();
  for (const w of words) { if (!lines.has(w.line)) lines.set(w.line, []); lines.get(w.line).push(w); }
  const segs = [];
  for (const ws of lines.values()) {
    ws.sort((a, b) => a.x0 - b.x0);
    const h = Math.max(4, median(ws.map((w) => w.y1 - w.y0)));
    let cur = [ws[0]];
    for (let i = 1; i < ws.length; i++) {
      if (ws[i].x0 - ws[i - 1].x1 > h * 2.2) { segs.push(cur); cur = []; }
      cur.push(ws[i]);
    }
    segs.push(cur);
  }
  const info = segs.map((ws) => ({ ws, x0: Math.min(...ws.map((w) => w.x0)), y0: Math.min(...ws.map((w) => w.y0)), y1: Math.max(...ws.map((w) => w.y1)), h: Math.max(4, median(ws.map((w) => w.y1 - w.y0))) }));
  // Columns: pieces whose left edges line up (within about one line height).
  const cols = [];
  for (const s of info.sort((a, b) => a.x0 - b.x0)) {
    const c = cols.find((k) => Math.abs(k.x0 - s.x0) <= Math.max(12, s.h * 1.2));
    if (c) c.segs.push(s); else cols.push({ x0: s.x0, segs: [s] });
  }
  const out = [];
  let id = 0;
  for (const c of cols) {
    c.segs.sort((a, b) => a.y0 - b.y0);
    let prev = null;
    for (const s of c.segs) {
      id++;
      const flows = !!prev && s.y0 - prev.y1 < s.h * 1.4 && s.y0 > prev.y0;
      s.ws.forEach((w, i) => out.push({ ...w, line: id, flows: i === 0 && flows }));
      prev = s;
    }
  }
  return out;
}
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };
