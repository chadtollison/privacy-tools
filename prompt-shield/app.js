// Prompt Shield: tokenize a prompt in the browser, restore the AI's answer.
import { detect, apply, restore, typeInfo, esc } from '../engine.js?v=pt2';
import { $, loadModel, copy, typeInto } from '../ui.js?v=pt2';

const SAMPLES = [
  'Write a short, friendly email to Maria Lopez (maria.lopez@lopezdesign.co, 312-555-0147) saying her refund of $240 to the card 4111 1111 1111 1111 went through and her order is cancelled.',
  "I manage Daniel Okafor. His SSN is 123-45-6789 and he lives at 42 Wallaby Way. He asked whether he can move his 401k. Draft a reply to daniel.okafor@gmail.com explaining the options.",
  'Why does this fail? The webhook posts to 10.0.4.17, and the test charge on 4111 1111 1111 1111 for jo.kim@acme.io gets declined. My email is dev.lee@acme.io.',
];

const prompt = $('prompt'), answer = $('answer'), safeBox = $('safe'), realBox = $('real');
let engine = 'model', ready = false, convo = new Map(), key = new Map(), types = new Map(), safeText = '', runId = 0;

const tokHtml = (s) => esc(s).replace(/&lt;([A-Z_]+_\d+)&gt;/g, '<span class="tok">&lt;$1&gt;</span>');

async function update() {
  const id = ++runId, text = prompt.value;
  const spans = await detect(text, { fast: engine === 'fast' || !ready });
  if (id !== runId) return;
  key = new Map(convo);
  for (const s of spans) types.set(s.text, s.type);
  safeText = apply(text, spans, 'token', key).text;
  safeBox.innerHTML = text.trim() ? tokHtml(safeText) : '<span class="empty">Your safe prompt shows up here as you type.</span>';
  const n = spans.length;
  $('found-line').textContent = n ? `Hid ${n} item${n === 1 ? '' : 's'} on your device` : 'Nothing hidden yet';
  renderKey(); renderAnswer();
}

function renderKey() {
  $('key-count').textContent = key.size;
  $('key-rows').innerHTML = [...key].map(([tok, v]) => `<tr><td><span class="tok">${esc(tok)}</span></td><td>${esc(v)}</td><td>${esc(typeInfo(types.get(v) || 'ID').name)}</td></tr>`).join('');
}

function renderAnswer() {
  const a = answer.value;
  if (!a.trim()) { realBox.innerHTML = '<span class="empty">The AI\'s answer with the real names and numbers back in shows up here.</span>'; return; }
  // Mark the restored values so it is clear what was put back.
  const back = new Map([...key].map(([t, v]) => [t.replace(/[<>]/g, ''), v]));
  realBox.innerHTML = esc(a).replace(/(?:&lt;|\[)\s*([A-Za-z_]+_\d+)\s*(?:&gt;|\])/g, (m, t) => {
    const v = back.get(t.toUpperCase());
    return v ? `<mark class="pii swapped" style="--c:${typeInfo(types.get(v) || 'ID').color}">${esc(v)}</mark>` : m;
  });
}

let timer;
const schedule = (ms = 200) => { clearTimeout(timer); timer = setTimeout(update, ms); };
prompt.addEventListener('input', () => schedule());
answer.addEventListener('input', renderAnswer);
document.querySelectorAll('[data-sample]').forEach((b) => b.addEventListener('click', () => { prompt.value = SAMPLES[+b.dataset.sample]; answer.value = ''; update(); }));
document.querySelectorAll('[data-engine]').forEach((b) => b.addEventListener('click', () => {
  engine = b.dataset.engine;
  document.querySelectorAll('[data-engine]').forEach((x) => x.setAttribute('aria-pressed', x === b));
  update();
}));
const commit = () => { convo = new Map(key); };
$('copy-safe').addEventListener('click', (e) => { commit(); copy(e.target, () => safeText); });
document.querySelectorAll('[data-open]').forEach((b) => b.addEventListener('click', async () => {
  commit();
  try { await navigator.clipboard.writeText(safeText); } catch { /* copy may be blocked; still open */ }
  window.open(b.dataset.open, '_blank', 'noopener');
}));
$('copy-real').addEventListener('click', (e) => copy(e.target, () => restore(answer.value, key)));
$('new-chat').addEventListener('click', () => { convo = new Map(); types = new Map(); prompt.value = ''; answer.value = ''; update(); prompt.focus(); });

// "Watch it work": type a prompt, then play an AI reply that uses the placeholders.
$('try').addEventListener('click', async () => {
  document.getElementById('shield').scrollIntoView({ behavior: 'smooth', block: 'start' });
  answer.value = '';
  await typeInto(prompt, SAMPLES[0], () => schedule(0));
  await update();
  const tok = (re) => [...key.keys()].find((t) => re.test(t)) || '';
  const who = tok(/PERSON|NAME/) || 'there', card = tok(/CARD/), mail = tok(/EMAIL/);
  const reply = `Subject: Your refund is on its way\n\nHi ${who},\n\nGood news: your refund of $240 has been sent to the card ${card || 'on file'}, and your order is cancelled. You'll get a confirmation at ${mail || 'your email'} shortly.\n\nThanks for your patience!`;
  await new Promise((r) => setTimeout(r, 700));
  await typeInto(answer, reply, renderAnswer);
  renderAnswer();
});

prompt.value = SAMPLES[0];
update();
loadModel($('status'), { onReady: () => { ready = true; update(); } });
