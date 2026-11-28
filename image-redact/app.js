// Image Redactor: OCR a screenshot or scanned PDF in the browser, find personal data,
// let the visitor adjust the boxes, and download a flattened copy.
import { detect, typeInfo, esc } from '../engine.js?v=pt2';
import { $, loadModel, download } from '../ui.js?v=pt2';
import { layout, reorder, spansToBoxes, wordsFromTesseract, wordsFromPdfText } from './layout.js?v=i1';
import { imagePdf } from './pdf-writer.js?v=i1';

const TESS = 'https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/tesseract.esm.min.js';
const TESS_OPTS = {
  workerPath: 'https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/worker.min.js',
  corePath: 'https://cdn.jsdelivr.net/npm/tesseract.js-core@6.0.0',
  langPath: 'https://cdn.jsdelivr.net/npm/@tesseract.js-data/eng@1.0.0/4.0.0_best_int',
};
const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
const MAX_BYTES = 25 * 1024 * 1024, MAX_PAGES = 15, MAX_SIDE = 4200;

let ready = false, pages = [], kind = 'image', baseName = 'image', view = 'edit', selected = null, busy = false, nextId = 1;
loadModel($('status'), { onReady: () => { ready = true; } });
const msg = (t) => { $('msg').textContent = t; };

// ---------- loading the readers ----------
let worker, workerLoading, progressCb = () => {};
function ocrWorker() {
  workerLoading ??= (async () => {
    const mod = await import(TESS);
    const T = mod.default || mod;
    worker = await T.createWorker('eng', 1, { ...TESS_OPTS, logger: (m) => progressCb(m) });
    return worker;
  })().catch((e) => { workerLoading = null; throw e; });
  return workerLoading;
}
let pdfReady;
function pdfjs() {
  pdfReady ??= new Promise((resolve, reject) => {
    if (window.pdfjsLib) { resolve(window.pdfjsLib); return; }
    const s = document.createElement('script');
    s.src = PDFJS + 'pdf.min.js';
    s.onload = () => { window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js'; resolve(window.pdfjsLib); };
    s.onerror = () => { pdfReady = null; reject(new Error("the PDF reader couldn't load (offline?)")); };
    document.head.append(s);
  });
  return pdfReady;
}

// ---------- OCR ----------
// Tesseract reads dark-on-light text at roughly print size best: enlarge small
// screenshots, go grayscale, and flip a mostly dark image.
function prepare(src) {
  const scale = Math.max(1, Math.min(2.5, 2000 / src.width, Math.sqrt(16e6 / (src.width * src.height))));
  const c = document.createElement('canvas');
  c.width = Math.round(src.width * scale); c.height = Math.round(src.height * scale);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, c.width, c.height);
  const img = ctx.getImageData(0, 0, c.width, c.height), d = img.data;
  let sum = 0;
  for (let i = 0; i < d.length; i += 4) { const y = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; d[i] = d[i + 1] = d[i + 2] = y; sum += y; }
  if (sum / (d.length / 4) < 110) for (let i = 0; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = 255 - d[i];
  ctx.putImageData(img, 0, 0);
  return { canvas: c, scale };
}
async function ocr(src, label) {
  progressCb = (m) => {
    if (m.status === 'recognizing text') msg(`${label}: reading the text… ${Math.round(m.progress * 100)}%`);
    else if (/loading|initializ/.test(m.status)) msg(`Loading the text reader (OCR, about 5 MB, only the first time)…`);
  };
  const w = await ocrWorker();
  const { canvas, scale } = prepare(src);
  const { data } = await w.recognize(canvas, {}, { blocks: true });
  return reorder(wordsFromTesseract(data, scale));
}

// ---------- opening files ----------
async function openFile(file) {
  if (busy) return;
  if (file.size > MAX_BYTES) { msg(`That file is ${(file.size / 1e6).toFixed(0)} MB; the limit here is 25 MB.`); return; }
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  if (!isPdf && !/^image\//.test(file.type)) { msg("That isn't an image or a PDF. Try a PNG, JPEG, WebP or PDF."); return; }
  busy = true; selected = null;
  document.body.classList.add('working');
  baseName = (file.name || 'screenshot').replace(/\.[^.]+$/, '') || 'screenshot';
  kind = isPdf ? 'pdf' : 'image';
  const t0 = performance.now();
  try {
    pages = isPdf ? await readPdf(file) : [await readImage(file)];
    for (const [i, p] of pages.entries()) {
      const label = pages.length > 1 ? `Page ${i + 1} of ${pages.length}` : 'Image';
      if (!p.words) p.words = await ocr(p.canvas, label);
      msg(`${label}: finding personal data…`);
      const laid = layout(p.words);
      p.text = laid.text;
      const spans = await detect(laid.text, { fast: !ready });
      const pad = Math.max(2, Math.round(Math.min(p.w, p.h) * 0.004));
      p.found = spansToBoxes(spans, laid.words, { pad, maxW: p.w, maxH: p.h }).map((b) => ({ ...b, on: true }));
      p.boxes = p.found.map((b) => ({ ...b, id: nextId++ }));
    }
    const n = pages.reduce((s, p) => s + p.boxes.length, 0);
    const ocrd = pages.filter((p) => p.source === 'ocr').length;
    msg('');
    $('ocr-meta').textContent = `${pages.length > 1 ? `${pages.length} pages · ` : ''}${ocrd ? `read with OCR${ocrd < pages.length ? ` (${ocrd} of ${pages.length})` : ''}` : "read from the PDF's text"} · ${((performance.now() - t0) / 1000).toFixed(1)} s${ready ? '' : ' · rules only (the AI model is still loading)'}`;
    if (!n) msg(pages.some((p) => p.text.trim()) ? 'Nothing personal was found. Drag on the image to add boxes by hand.' : "No text could be read from this file. Drag on the image to add boxes by hand.");
    setView('edit');
    render();
    $('work').hidden = false;
    $('work').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (e) {
    console.error(e);
    msg(`Couldn't read ${file.name || 'that file'}: ${e.message || e}`);
  } finally { busy = false; document.body.classList.remove('working'); }
}

async function readImage(file) {
  msg('Opening the image…');
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch { throw new Error("the browser can't decode this image"); }
  const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  return { canvas: c, w: c.width, h: c.height, source: 'ocr', words: null };
}

async function readPdf(file) {
  msg('Opening the PDF…');
  const lib = await pdfjs();
  let doc;
  try { doc = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise; }
  catch (e) { throw new Error(/password/i.test(e.message) ? 'it is password-protected' : 'it is not a readable PDF'); }
  if (doc.numPages > MAX_PAGES) msg(`This PDF has ${doc.numPages} pages; the first ${MAX_PAGES} are redacted here.`);
  const out = [];
  for (let n = 1; n <= Math.min(doc.numPages, MAX_PAGES); n++) {
    const page = await doc.getPage(n);
    const base = page.getViewport({ scale: 1 });
    const scale = Math.max(1, Math.min(3, 1700 / base.width));
    const vp = page.getViewport({ scale });
    const c = document.createElement('canvas');
    c.width = Math.round(vp.width); c.height = Math.round(vp.height);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    const tc = await page.getTextContent();
    const words = wordsFromPdfText(tc.items, vp.transform);
    // A page with real text uses it (exact positions); a scanned page gets OCR.
    const hasText = words.length >= 3;
    out.push({ canvas: c, w: c.width, h: c.height, wPt: base.width, hPt: base.height, source: hasText ? 'text' : 'ocr', words: hasText ? words : null });
  }
  return out;
}

// ---------- drawing ----------
function redacted(p) {
  const c = document.createElement('canvas');
  c.width = p.w; c.height = p.h;
  const ctx = c.getContext('2d');
  ctx.drawImage(p.canvas, 0, 0);
  const labels = $('labels').checked;
  for (const b of p.boxes) {
    if (!b.on) continue;
    ctx.fillStyle = '#0b0d10';
    ctx.fillRect(Math.floor(b.x), Math.floor(b.y), Math.ceil(b.w) + 1, Math.ceil(b.h) + 1);
    if (labels && b.h >= 11 && b.w >= 30) {
      const name = (b.type === 'MANUAL' ? 'REDACTED' : typeInfo(b.type).name.toUpperCase());
      const size = Math.min(b.h * 0.55, 16 * Math.max(1, p.w / 1400));
      ctx.save();
      ctx.beginPath(); ctx.rect(b.x, b.y, b.w, b.h); ctx.clip();
      ctx.fillStyle = '#e8eef4'; ctx.font = `700 ${size}px ui-monospace, Menlo, Consolas, monospace`;
      ctx.textBaseline = 'middle';
      ctx.fillText(name, b.x + Math.min(8, b.w * 0.05), b.y + b.h / 2 + 0.5);
      ctx.restore();
    }
  }
  return c;
}

function render() {
  $('pages').innerHTML = pages.map((p, i) => `<figure class="page" data-p="${i}">
    ${pages.length > 1 ? `<figcaption>Page ${i + 1}<small>${p.source === 'ocr' ? 'read with OCR' : 'PDF text'}</small></figcaption>` : ''}
    <div class="stage ${view}" style="aspect-ratio:${p.w} / ${p.h}"><div class="layer before"></div><div class="layer after"></div><div class="boxes"></div><div class="divider" style="--x:50%"><span>Before · After</span></div></div></figure>`).join('');
  document.querySelectorAll('.page').forEach((fig) => {
    const p = pages[+fig.dataset.p];
    const before = p.canvas.cloneNode(); before.getContext('2d').drawImage(p.canvas, 0, 0);
    fig.querySelector('.before').append(before);
  });
  refresh();
}
// Re-draw the boxes, the side list and (in compare view) the redacted layer.
function refresh() {
  document.querySelectorAll('.page').forEach((fig) => {
    const pi = +fig.dataset.p, p = pages[pi];
    fig.querySelector('.boxes').innerHTML = p.boxes.map((b) => {
      const { color } = b.type === 'MANUAL' ? { color: '#ff8fb1' } : typeInfo(b.type);
      return `<div class="rbox${b.on ? '' : ' off'}${selected?.id === b.id ? ' sel' : ''}" data-id="${b.id}" style="left:${(b.x / p.w) * 100}%;top:${(b.y / p.h) * 100}%;width:${(b.w / p.w) * 100}%;height:${(b.h / p.h) * 100}%;--c:${color}" title="${esc(b.text || 'Added by you')}"><span class="rtag">${esc(b.type === 'MANUAL' ? 'Yours' : typeInfo(b.type).name)}</span><button type="button" class="rdel" aria-label="Remove this box">✕</button><i class="handle"></i></div>`;
    }).join('');
    if (view === 'compare') {
      const after = fig.querySelector('.after');
      after.replaceChildren(redacted(p));
    }
  });
  const all = pages.flatMap((p, pi) => p.boxes.map((b) => ({ b, pi })));
  $('found-count').textContent = all.filter(({ b }) => b.on).length;
  $('finds').innerHTML = all.length ? all.map(({ b, pi }) => {
    const { name, color } = b.type === 'MANUAL' ? { name: 'Added by you', color: '#ff8fb1' } : typeInfo(b.type);
    const why = b.type === 'MANUAL' ? 'drawn by hand' : b.check ? b.check.replace(/^✓\s*/, '') : b.source === 'rule' ? 'format rule' : `AI model, ${Math.round((b.score || 0) * 100)}% sure`;
    return `<li class="${b.on ? '' : 'off'}${selected?.id === b.id ? ' sel' : ''}" data-id="${b.id}" style="--c:${color}"><label><input type="checkbox" data-toggle="${b.id}"${b.on ? ' checked' : ''} aria-label="Redact ${esc(b.text || name)}"><span class="ft">${esc(b.text || '(your box)')}</span></label><small>${esc(name)}${b.parts > 1 ? ` · line ${b.part} of ${b.parts}` : ''}${pages.length > 1 ? ` · page ${pi + 1}` : ''} · ${esc(why)}</small></li>`;
  }).join('') : '<li class="none small-note">No boxes. Drag on the image to add one.</li>';
  $('ocr-text').textContent = pages.map((p, i) => (pages.length > 1 ? `--- page ${i + 1} ---\n` : '') + (p.text || '')).join('\n\n') || '(no text found)';
}

// ---------- editing boxes ----------
const findBox = (id) => { for (const p of pages) { const b = p.boxes.find((x) => x.id === id); if (b) return { p, b }; } return {}; };
let drag = null;
$('pages').addEventListener('pointerdown', (e) => {
  if (view !== 'edit') return;
  const stage = e.target.closest('.stage'); if (!stage) return;
  if (e.target.closest('.rdel')) return;
  const pi = +stage.closest('.page').dataset.p, p = pages[pi], r = stage.getBoundingClientRect();
  const k = p.w / r.width;
  const pt = (ev) => [Math.max(0, Math.min(p.w, (ev.clientX - r.left) * k)), Math.max(0, Math.min(p.h, (ev.clientY - r.top) * k))];
  const [x, y] = pt(e);
  const el = e.target.closest('.rbox');
  if (el) {
    const { b } = findBox(+el.dataset.id);
    selected = b;
    drag = { mode: e.target.classList.contains('handle') ? 'resize' : 'move', b, p, pt, x, y, ox: b.x, oy: b.y, ow: b.w, oh: b.h, moved: false };
  } else {
    const b = { id: nextId++, x, y, w: 0, h: 0, type: 'MANUAL', text: '', on: true, manual: true };
    p.boxes.push(b); selected = b;
    drag = { mode: 'draw', b, p, pt, x, y, moved: false };
  }
  stage.setPointerCapture(e.pointerId);
  e.preventDefault();
  refresh();
});
$('pages').addEventListener('pointermove', (e) => {
  if (!drag) return;
  const [x, y] = drag.pt(e), { b, p } = drag;
  const dx = x - drag.x, dy = y - drag.y;
  if (Math.abs(dx) + Math.abs(dy) > 2) drag.moved = true;
  if (drag.mode === 'move') { b.x = Math.max(0, Math.min(p.w - b.w, drag.ox + dx)); b.y = Math.max(0, Math.min(p.h - b.h, drag.oy + dy)); }
  else if (drag.mode === 'resize') { b.w = Math.max(6, Math.min(p.w - b.x, drag.ow + dx)); b.h = Math.max(6, Math.min(p.h - b.y, drag.oh + dy)); }
  else { b.x = Math.min(drag.x, x); b.y = Math.min(drag.y, y); b.w = Math.abs(dx); b.h = Math.abs(dy); }
  const el = document.querySelector(`.rbox[data-id="${b.id}"]`);
  if (el) Object.assign(el.style, { left: `${(b.x / p.w) * 100}%`, top: `${(b.y / p.h) * 100}%`, width: `${(b.w / p.w) * 100}%`, height: `${(b.h / p.h) * 100}%` });
});
const endDrag = () => {
  if (!drag) return;
  const { b, p, mode, moved } = drag;
  if (mode === 'draw' && (b.w < 5 || b.h < 5)) { p.boxes = p.boxes.filter((x) => x !== b); selected = null; }
  else if (mode === 'move' && !moved && !b.on) b.on = true;   // tapping a switched-off box turns it back on
  drag = null;
  refresh();
};
$('pages').addEventListener('pointerup', endDrag);
$('pages').addEventListener('pointercancel', endDrag);
$('pages').addEventListener('click', (e) => {
  const del = e.target.closest('.rdel'); if (!del) return;
  removeBox(+del.closest('.rbox').dataset.id);
});
function removeBox(id) {
  const { p, b } = findBox(id); if (!b) return;
  // A found box is switched off (it stays in the list to switch back on); your own box goes.
  if (b.manual) p.boxes = p.boxes.filter((x) => x !== b); else b.on = false;
  selected = null; refresh();
}
document.addEventListener('keydown', (e) => {
  if (!selected || view !== 'edit' || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) return;
  if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); removeBox(selected.id); }
  if (e.key === 'Escape') { selected = null; refresh(); }
});
$('finds').addEventListener('change', (e) => {
  const t = e.target.closest('[data-toggle]'); if (!t) return;
  const { b } = findBox(+t.dataset.toggle); if (b) { b.on = t.checked; refresh(); }
});
$('finds').addEventListener('click', (e) => {
  const li = e.target.closest('li[data-id]'); if (!li || e.target.closest('input,label')) return;
  const { b } = findBox(+li.dataset.id); if (!b) return;
  selected = b; refresh();
  document.querySelector(`.rbox[data-id="${b.id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
});
$('reset').addEventListener('click', () => { for (const p of pages) p.boxes = p.found.map((b) => ({ ...b, id: nextId++ })); selected = null; refresh(); });
$('labels').addEventListener('change', refresh);

// ---------- before / after ----------
function setView(v) {
  view = v;
  document.querySelectorAll('[data-view]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.view === v));
  document.querySelectorAll('.stage').forEach((s) => { s.classList.toggle('edit', v === 'edit'); s.classList.toggle('compare', v === 'compare'); });
  $('hint').textContent = v === 'edit' ? 'Drag on the image to add a box. Drag a box to move it, its corner to resize. Select a box and press ✕ or Delete to remove it.' : 'Drag the line to compare. This is exactly what the download looks like.';
  if (pages.length) refresh();
}
document.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => setView(b.dataset.view)));
let slide = null;
$('pages').addEventListener('pointerdown', (e) => {
  if (view !== 'compare') return;
  const stage = e.target.closest('.stage'); if (!stage) return;
  slide = stage; stage.setPointerCapture(e.pointerId); moveSlide(e); e.preventDefault();
});
const moveSlide = (e) => {
  if (!slide) return;
  const r = slide.getBoundingClientRect(), x = Math.max(0, Math.min(100, ((e.clientX - r.left) / r.width) * 100));
  slide.style.setProperty('--x', `${x}%`);
};
$('pages').addEventListener('pointermove', moveSlide);
$('pages').addEventListener('pointerup', () => { slide = null; });

// ---------- download ----------
$('download').addEventListener('click', async () => {
  if (!pages.length) return;
  const btn = $('download'), was = btn.textContent;
  btn.disabled = true; btn.textContent = 'Preparing…';
  try {
    if (kind === 'image') {
      const blob = await new Promise((r) => redacted(pages[0]).toBlob(r, 'image/png'));
      download(`${baseName}-redacted.png`, blob);
    } else {
      const out = [];
      for (const p of pages) {
        const blob = await new Promise((r) => redacted(p).toBlob(r, 'image/jpeg', 0.9));
        out.push({ jpeg: new Uint8Array(await blob.arrayBuffer()), width: p.w, height: p.h, wPt: p.wPt, hPt: p.hPt });
      }
      download(`${baseName}-redacted.pdf`, new Blob([imagePdf(out, `${baseName} (redacted)`)], { type: 'application/pdf' }));
    }
  } catch (e) { console.error(e); msg(`Couldn't build the download: ${e.message || e}`); }
  btn.disabled = false; btn.textContent = was;
});

// ---------- input ----------
$('file-in').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) openFile(f); });
const dz = $('drop');
['dragenter', 'dragover'].forEach((ev) => dz.addEventListener(ev, (e) => { if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); dz.classList.add('over'); } }));
['dragleave', 'drop'].forEach((ev) => dz.addEventListener(ev, () => dz.classList.remove('over')));
dz.addEventListener('drop', (e) => { const f = e.dataTransfer?.files[0]; if (!f) return; e.preventDefault(); openFile(f); });
addEventListener('paste', (e) => {
  if (/INPUT|TEXTAREA/.test(document.activeElement?.tagName)) return;
  const item = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith('image/'));
  if (item) { e.preventDefault(); const f = item.getAsFile(); openFile(new File([f], 'pasted-screenshot.png', { type: f.type })); }
});
async function sample(path, name, type) {
  try {
    const r = await fetch(path);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    await openFile(new File([await r.blob()], name, { type }));
  } catch (e) { msg(`Couldn't load the sample: ${e.message}`); }
}
$('try').addEventListener('click', () => sample('samples/support-ticket.png', 'support-ticket.png', 'image/png'));
$('try-pdf').addEventListener('click', () => sample('samples/scanned-letter.pdf', 'scanned-letter.pdf', 'application/pdf'));
