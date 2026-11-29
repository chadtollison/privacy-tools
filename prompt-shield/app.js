// Prompt Shield: hide personal data in a prompt in the browser, restore the AI's answer.
// Two ways to hide: placeholders (<NAME_1>) or realistic stand-ins ("Jordan Brooks"),
// which read naturally to the AI and still map back to the real values.
import { detect, fakeFor, emailLike, tokName, typeInfo, esc, setRules } from '../engine.js?v=pt4';
import { rulesPanelHTML, mountRules } from '../rules-ui.js?v=pt4';
import { $, loadModel, copy, typeInto, legend, readText } from '../ui.js?v=pt4';
import { DOC_RE, docText } from '../leak-scanner/office.js?v=pt3';

const SAMPLES = [
  'Write a short, friendly email to Maria Lopez (maria.lopez@lopezdesign.co, 312-555-0147) saying her refund of $240 to the card 4111 1111 1111 1111 went through and her order is cancelled.',
  "I manage Daniel Okafor. His SSN is 123-45-6789 and he lives at 42 Wallaby Way, Sydney. He asked whether he can move his 401k. Draft a reply to daniel.okafor@gmail.com explaining the options.",
  'Why does this fail? The webhook posts to 10.0.4.17 with password=Tr0ub4dor&3, and the test charge on 4111 1111 1111 1111 for jo.kim@acme.io gets declined. My email is dev.lee@acme.io.',
  'Summarize this note for the care team: Patient Aisha Patel (DOB 04/12/1985) called from 617-555-0123 about her refill. Her daughter Leila Patel will pick it up.',
];

const prompt = $('prompt'), answer = $('answer'), safeBox = $('safe'), realBox = $('real');
let engine = 'model', style = 'token', ready = false, runId = 0, safeText = '', lastSpans = [];
// The conversation's key: placeholder or stand-in -> real value. Kept for the whole
// conversation so the same person gets the same stand-in in every message.
let convo = new Map(), key = new Map();
const types = new Map();          // real value -> type
const keep = new Set();           // values the user chose to show
const force = new Map();          // values the user chose to hide -> type

const tokHtml = (t, cls = '') => `<span class="tok ${cls}">${esc(t)}</span>`;

// Find spans, then apply the user's own keep / hide choices.
function effective(text, spans) {
  const out = spans.filter((s) => !keep.has(s.text));
  for (const [v, type] of force) {
    if (!v) continue;
    let i = -1;
    while ((i = text.indexOf(v, i + 1)) !== -1) {
      const a = i, b = i + v.length;
      if (!out.some((s) => s.start < b && s.end > a)) out.push({ type, start: a, end: b, text: v, forced: true });
    }
  }
  return out.sort((a, b) => a.start - b.start);
}

// The stand-in for one real value, the same for the whole conversation.
function standIn(s, k) {
  for (const [rep, v] of k) if (v === s.text) return rep;
  let rep;
  if (style === 'token' || /PASSWORD|SECRET|API|PRIVATE|HIDDEN/i.test(s.type)) {
    const n = tokName(s.type);
    let i = 1; while (k.has(`<${n}_${i}>`)) i++;
    rep = `<${n}_${i}>`;
  } else {
    // A realistic stand-in, never one already used for someone else.
    let salt = 0;
    const firsts = new Set([...k.keys()].map((x) => x.split(' ')[0]));
    // An email that belongs to a hidden person gets an address made from that person's stand-in.
    if (/EMAIL/i.test(s.type)) {
      const local = s.text.split('@')[0].toLowerCase();
      for (const [r, v] of k) {
        if (!/PERSON|NAME/i.test(types.get(v) || '')) continue;
        const parts = v.toLowerCase().split(/\s+/).filter((p) => p.length > 2);
        const cand = emailLike(s.text, v, r) || (parts.some((p) => local.includes(p)) && `${r.toLowerCase().replace(/[^a-z ]/g, '').trim().replace(/\s+/g, '.')}@example.com`);
        if (cand && !k.has(cand)) { k.set(cand, s.text); return cand; }
      }
    }
    do {
      rep = fakeFor({ type: s.type, text: salt ? `${s.text}#${salt}` : s.text });
      salt++;
    } while ((k.has(rep) || (/PERSON|NAME/i.test(s.type) && firsts.has(rep.split(' ')[0])) || rep === s.text) && salt < 50);
  }
  k.set(rep, s.text);
  return rep;
}

async function update() {
  const id = ++runId, text = prompt.value;
  const found = await detect(text, { fast: engine === 'fast' || !ready });
  if (id !== runId) return;
  lastSpans = found;
  const spans = effective(text, found);
  key = new Map(convo);
  let out = '', html = '', pos = 0;
  for (const s of spans) {
    types.set(s.text, s.type);
    const rep = standIn(s, key);
    const { name, color } = typeInfo(s.type);
    out += text.slice(pos, s.start) + rep;
    html += esc(text.slice(pos, s.start)) + `<button type="button" class="hid${style === 'fake' ? ' fake' : ''}" style="--c:${color}" data-v="${esc(s.text)}" title="${esc(name)}: ${esc(s.text)}. Click to keep it in the prompt.">${esc(rep)}</button>`;
    pos = s.end;
  }
  safeText = out + text.slice(pos);
  html += esc(text.slice(pos));
  const kept = found.filter((s) => keep.has(s.text));
  safeBox.innerHTML = text.trim() ? html : '<span class="empty">Your safe prompt shows up here as you type.</span>';
  const n = spans.length;
  $('found-line').textContent = n ? `Hid ${n} item${n === 1 ? '' : 's'} on your device${kept.length ? ` · ${kept.length} kept by you` : ''}` : 'Nothing hidden yet';
  $('safe-legend').innerHTML = legend(spans);
  $('kept').innerHTML = keep.size ? `Showing on purpose: ${[...keep].map((v) => `<button type="button" class="kept-chip" data-v="${esc(v)}" title="Hide it again">${esc(v)} ✕</button>`).join('')}` : '';
  renderKey(); renderAnswer();
}

function renderKey() {
  $('key-count').textContent = key.size;
  $('key-rows').innerHTML = [...key].map(([tok, v]) => `<tr><td>${tokHtml(tok)}</td><td>${esc(v)}</td><td>${esc(typeInfo(types.get(v) || 'ID').name)}</td></tr>`).join('');
}

// Put the real values back. Copes with tokens an AI re-spaced, re-cased, wrapped
// in other brackets or wrote bare (NAME_1), and with stand-ins used by first name only.
function restorePieces(a) {
  const pieces = [];   // [start, end, real, type]
  const byTok = new Map(), byFake = [];
  for (const [rep, v] of key) {
    const m = /^<([A-Z_]+_\d+)>$/.exec(rep);
    if (m) byTok.set(m[1], v); else byFake.push([rep, v]);
  }
  if (byTok.size) {
    for (const m of a.matchAll(/(?:(?:\\?<|\[|\{\{?)\s*)?\b([A-Za-z]+(?:_[A-Za-z]+)*_\d+)\b(?:\s*(?:\\?>|\]|\}\}?))?/g)) {
      const v = byTok.get(m[1].toUpperCase());
      if (v) pieces.push([m.index, m.index + m[0].length, v]);
    }
  }
  if (byFake.length) {
    const all = [...byFake];
    // "Jordan Brooks" also comes back when the AI writes just "Jordan" or "Mr. Brooks".
    for (const [rep, v] of byFake) {
      if (!/PERSON|NAME/i.test(types.get(v) || '') || !rep.includes(' ') || !v.includes(' ')) continue;
      const [rf, ...rl] = rep.split(' '), [vf, ...vl] = v.split(' ');
      if (!byFake.some(([r2]) => r2 !== rep && r2.split(' ')[0] === rf)) all.push([rf, vf]);
      if (!byFake.some(([r2]) => r2 !== rep && r2.endsWith(' ' + rl.join(' ')))) all.push([rl.join(' '), vl.join(' ')]);
    }
    all.sort((x, y) => y[0].length - x[0].length);
    const rx = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
    for (const [rep, v] of all) {
      const re = new RegExp(`(?<![\\w@.])${rx(rep)}(?![\\w@])`, /@/.test(rep) ? 'gi' : 'g');
      for (const m of a.matchAll(re)) {
        const s = m.index, e = s + m[0].length;
        if (!pieces.some(([x, y]) => x < e && y > s)) pieces.push([s, e, v]);
      }
    }
  }
  return pieces.sort((x, y) => x[0] - y[0]);
}

function renderAnswer() {
  const a = answer.value;
  if (!a.trim()) { realBox.innerHTML = '<span class="empty">The AI\'s answer with the real names and numbers back in shows up here.</span>'; $('restored-line').textContent = ''; return; }
  let html = '', pos = 0;
  const pieces = restorePieces(a);
  for (const [s, e, v] of pieces) {
    html += esc(a.slice(pos, s)) + `<mark class="pii swapped" style="--c:${typeInfo(types.get(v) || 'ID').color}" title="Put back from ${esc(a.slice(s, e))}">${esc(v)}</mark>`;
    pos = e;
  }
  realBox.innerHTML = html + esc(a.slice(pos));
  $('restored-line').textContent = pieces.length ? `Put back ${pieces.length} value${pieces.length === 1 ? '' : 's'}` : 'No placeholders found in this answer yet';
}
const restoredText = () => { let out = '', pos = 0; const a = answer.value; for (const [s, e, v] of restorePieces(a)) { out += a.slice(pos, s) + v; pos = e; } return out + a.slice(pos); };

let timer;
const schedule = (ms = 200) => { clearTimeout(timer); timer = setTimeout(update, ms); };
// Your own rules (shared with Redact me and the other tools in this browser).
prompt.closest('.panes').insertAdjacentHTML('afterend', rulesPanelHTML('my-rules'));
const rulesPanel = mountRules(document.getElementById('my-rules'), { getText: () => prompt.value, onChange: (_, lines) => { setRules(lines); schedule(); } });
prompt.addEventListener('input', () => rulesPanel.refresh());
prompt.addEventListener('input', () => schedule());
answer.addEventListener('input', renderAnswer);
document.querySelectorAll('[data-sample]').forEach((b) => b.addEventListener('click', () => { prompt.value = SAMPLES[+b.dataset.sample]; answer.value = ''; hideBtn.hidden = true; update(); }));
const pressGroup = (attr, b) => document.querySelectorAll(`[${attr}]`).forEach((x) => x.setAttribute('aria-pressed', x === b));
document.querySelectorAll('[data-engine]').forEach((b) => b.addEventListener('click', () => { engine = b.dataset.engine; pressGroup('data-engine', b); update(); }));
document.querySelectorAll('[data-style]').forEach((b) => b.addEventListener('click', () => {
  if (style === b.dataset.style) return;
  style = b.dataset.style; pressGroup('data-style', b);
  convo = new Map(); answer.value = ''; update();   // a new style starts a new key
}));

// Click a hidden item to keep it; click a kept chip to hide it again.
safeBox.addEventListener('click', (e) => { const b = e.target.closest('.hid'); if (!b) return; keep.add(b.dataset.v); force.delete(b.dataset.v); update(); });
$('kept').addEventListener('click', (e) => { const b = e.target.closest('.kept-chip'); if (!b) return; keep.delete(b.dataset.v); update(); });
// Select something in the prompt the detector missed and hide it.
const hideBtn = $('hide-sel');
const selected = () => prompt.value.slice(prompt.selectionStart, prompt.selectionEnd).trim();
const syncHide = () => { const s = selected(); hideBtn.hidden = !(s.length >= 2 && s.length <= 80); if (!hideBtn.hidden) hideBtn.textContent = `Hide “${s.length > 24 ? s.slice(0, 22) + '…' : s}”`; };
['select', 'keyup', 'mouseup'].forEach((ev) => prompt.addEventListener(ev, syncHide));
hideBtn.addEventListener('mousedown', (e) => e.preventDefault());
hideBtn.addEventListener('click', () => { const s = selected(); if (!s) return; keep.delete(s); force.set(s, /^\p{Lu}\p{L}+(?:\s\p{Lu}\p{L}+)+$/u.test(s) ? 'PERSON' : 'HIDDEN'); hideBtn.hidden = true; update(); });

const commit = () => { convo = new Map(key); };
$('copy-safe').addEventListener('click', (e) => { commit(); copy(e.target, () => safeText); nudge(); });
document.querySelectorAll('[data-open]').forEach((b) => b.addEventListener('click', async () => {
  commit();
  try { await navigator.clipboard.writeText(safeText); } catch { /* copy may be blocked; still open */ }
  window.open(b.dataset.open, '_blank', 'noopener');
  nudge();
}));
function nudge() { answer.closest('.pane').classList.add('nudge'); setTimeout(() => answer.closest('.pane').classList.remove('nudge'), 2400); }
$('paste-answer').addEventListener('click', async () => {
  try { answer.value = await navigator.clipboard.readText(); renderAnswer(); } catch { answer.focus(); }
});
$('copy-real').addEventListener('click', (e) => copy(e.target, restoredText));
$('new-chat').addEventListener('click', () => { convo = new Map(); types.clear(); keep.clear(); force.clear(); prompt.value = ''; answer.value = ''; update(); prompt.focus(); });

// "Watch it work": type a prompt, then play an AI reply that uses the stand-ins.
$('try').addEventListener('click', async () => {
  document.getElementById('shield').scrollIntoView({ behavior: 'smooth', block: 'start' });
  answer.value = '';
  await typeInto(prompt, SAMPLES[0], () => schedule(0));
  await update();
  const find = (re) => [...key.keys()].find((t) => re.test(t) || re.test(types.get(key.get(t)) || '')) || '';
  const who = (find(/PERSON|NAME/) || 'there').split(' ')[0], card = find(/CARD/), mail = find(/EMAIL/);
  const reply = `Subject: Your refund is on its way\n\nHi ${who},\n\nGood news: your refund of $240 has been sent to the card ${card || 'on file'}, and your order is cancelled. You'll get a confirmation at ${mail || 'your email'} shortly.\n\nThanks for your patience!`;
  await new Promise((r) => setTimeout(r, 700));
  await typeInto(answer, reply, renderAnswer);
  renderAnswer();
});

// Add a document to the prompt: its text is read here and hidden like anything typed.
async function addFile(f) {
  const line = $('found-line');
  try {
    if (f.size > 20 * 1024 * 1024) throw new Error('over 20 MB');
    const text = DOC_RE.test(f.name) ? await docText(f.name, new Uint8Array(await f.arrayBuffer())) : await readText(f);
    prompt.value = (prompt.value.trim() ? prompt.value.replace(/\s*$/, '\n\n') : '') + `--- ${f.name} ---\n${text.trim()}\n`;
    update();
  } catch (e) { line.textContent = `Couldn't read ${f.name}: ${e.message || e}`; }
}
$('attach').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) addFile(f); });
prompt.addEventListener('dragover', (e) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); });
prompt.addEventListener('drop', (e) => { const f = e.dataTransfer?.files[0]; if (!f) return; e.preventDefault(); addFile(f); });

// Keep the conversation (and its key) through a reload or a trip to the AI's tab.
// sessionStorage lives only in this tab on this device and is gone when the tab closes.
const SAVE = 'prompt-shield-convo';
function save() {
  try { sessionStorage.setItem(SAVE, JSON.stringify({ prompt: prompt.value, answer: answer.value, style, convo: [...convo], types: [...types], keep: [...keep], force: [...force] })); } catch { /* storage off */ }
}
addEventListener('pagehide', save);
document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
let saved = null;
try { saved = JSON.parse(sessionStorage.getItem(SAVE) || 'null'); } catch { /* storage off */ }
if (saved && saved.prompt) {
  prompt.value = saved.prompt; answer.value = saved.answer || '';
  style = saved.style === 'fake' ? 'fake' : 'token';
  pressGroup('data-style', document.querySelector(`[data-style="${style}"]`));
  convo = new Map(saved.convo); saved.types.forEach(([a, b]) => types.set(a, b));
  saved.keep.forEach((v) => keep.add(v)); saved.force.forEach(([a, b]) => force.set(a, b));
} else prompt.value = SAMPLES[0];
$('new-chat').addEventListener('click', () => { try { sessionStorage.removeItem(SAVE); } catch { /* storage off */ } });
update().then(() => { if (answer.value) renderAnswer(); });
loadModel($('status'), { onReady: () => { ready = true; update(); } });

// Deep link from the portfolio's "Try a 60-second demo": start the walkthrough right away.
if (location.hash === '#demo') {
  try { history.replaceState(null, '', location.pathname + location.search); } catch { /* keep the hash */ }
  setTimeout(() => $('try').click(), 600);
}
