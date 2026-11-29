// Private AI Chat: a support conversation where personal details are masked in the
// browser, the AI answers in placeholders, and the real values come back on the device.
import { detect, apply, typeInfo, esc } from '../engine.js?v=pt4';
import { $, loadModel, typeInto } from '../ui.js?v=pt4';
import { SCENARIOS, systemPrompt, localPrompt, LOCAL_EXAMPLE } from './scenarios.js?v=c2';
import { pieces, settled, leaks } from './restore.js?v=c1';
import * as brains from './brains.js?v=c2';
import { cloudAllowed, cloudSendAllowed, needsReview, findForSend, reservedTokens } from './gate.js?v=g2';

const msg = $('msg'), sendBtn = $('send'), stopBtn = $('stop');
let scenario = SCENARIOS[0], brain = 'replay', busy = false, controller = null, apiKey = '';
let key = new Map();            // '<PERSON_1>' -> 'Maria Lopez'
const types = new Map();        // real value -> type
const found = new Map();        // real value -> the span that found it (for "why")
let history = [];               // the masked conversation, exactly as a model sees it
let turns = [], shown = -1;
let review = null;              // a cloud request shown for checking before it's sent: { text, turn, prevKey }

// ---------- failure drills ----------
// ?drill=detector-down  the detector download fails
// ?drill=detector-crash the detector throws on the message
// ?drill=missed-name    the detector misses a name, and the check can't know
const DRILLS = {
  'detector-down': 'The privacy detector fails to download.',
  'detector-crash': 'The privacy detector crashes while reading the message.',
  'missed-name': 'The privacy detector misses a name.',
};
const drill = DRILLS[new URLSearchParams(location.search).get('drill')] ? new URLSearchParams(location.search).get('drill') : '';
let detector = 'loading';       // 'loading' | 'ready' | 'failed'
let detectorReady;
function startDetector() {
  detector = 'loading';
  detectorReady = loadModel($('status'), { fail: drill === 'detector-down' ? 'Drill: the detector download was made to fail.' : '' })
    .then((ok) => { detector = ok ? 'ready' : 'failed'; syncHint(); return ok; });
}
startDetector();
async function detectForDrill(text) {
  if (drill === 'detector-crash') throw new Error('Drill: the detector was made to crash on this message');
  const spans = await detect(text);
  // The drill drops the first name the detector found, as if it had missed it.
  if (drill === 'missed-name') { const p = spans.find((x) => /NAME|PERSON/.test(x.type)); return spans.filter((x) => x.text !== p?.text); }
  return spans;
}
if (drill) {
  $('drill-banner').hidden = false;
  $('drill-what').textContent = DRILLS[drill];
  document.querySelectorAll('[data-drill]').forEach((a) => a.setAttribute('aria-current', a.dataset.drill === drill ? 'true' : 'false'));
}

// ---------- scenario picker ----------
$('scenarios').innerHTML = SCENARIOS.map((s, i) => `<button type="button" class="scenario" data-i="${i}" aria-pressed="${i === 0}"><small>${esc(s.tag)}</small><b>${esc(s.title)}</b></button>`).join('');
$('scenarios').addEventListener('click', (e) => {
  const b = e.target.closest('.scenario'); if (!b || busy) return;
  pickScenario(SCENARIOS[+b.dataset.i]);
});
function pickScenario(s) {
  scenario = s;
  document.querySelectorAll('.scenario').forEach((x) => x.setAttribute('aria-pressed', x.dataset.i === String(SCENARIOS.indexOf(s))));
  resetConversation();
  msg.value = s.message;
  syncHint();
}

// ---------- which AI ----------
const NOTES = {
  replay: 'Plays an answer recorded for the original case, streamed like a live one. Nothing is sent anywhere. Edit the message or keep chatting and you\'ll need a live AI.',
  local: 'A small open model runs in this tab, so the conversation never leaves your device at all. Step 2 shows exactly what it was handed. It is small (0.5B parameters), so its answers are simpler than a cloud model\'s, and on a processor one can take a minute.',
  claude: 'The masked request goes from this tab to Anthropic\'s API with your key. Step 2 shows the bytes the SDK actually sent.',
};
$('claude-model').innerHTML = brains.CLAUDE_MODELS.map(([id, name]) => `<option value="${id}">${esc(name)}</option>`).join('');
document.querySelectorAll('[data-brain]').forEach((b) => b.addEventListener('click', () => setBrain(b.dataset.brain)));
function setBrain(name) {
  // A turn in progress keeps the AI it started with: switching mid-turn is refused,
  // and a request waiting for review is dropped (it was built for the old choice).
  if (busy) return;
  if (review && name !== brain) dropReview();
  brain = name;
  document.querySelectorAll('[data-brain]').forEach((x) => x.setAttribute('aria-pressed', x.dataset.brain === name));
  $('brain-note').textContent = NOTES[name];
  $('setup-local').hidden = name !== 'local';
  $('setup-claude').hidden = name !== 'claude';
  if (name === 'local' && !brains.localReady()) brains.localPlan().then((p) => { $('local-size').textContent = `about ${p.mb} MB`; $('local-status').textContent = p.device === 'webgpu' ? 'Your browser supports WebGPU, so it will run on your graphics card.' : 'No WebGPU here, so it will run on your processor: slower, but it works.'; });
  if (name === 'claude') setTimeout(() => $('api-key').focus(), 0);
  syncHint();
}
$('load-local').addEventListener('click', async () => {
  const btn = $('load-local'), bar = document.querySelector('.local-bar'), status = $('local-status');
  btn.disabled = true; bar.hidden = false;
  try {
    await detectorReady;   // load one model at a time
    await brains.loadLocal((f, l, t) => { bar.firstElementChild.style.width = `${(f * 100).toFixed(1)}%`; status.textContent = `Downloading… ${l.toFixed(0)} of ${t.toFixed(0)} MB`; });
    status.textContent = `Ready. Running on ${brains.localDeviceName()}.`;
    btn.textContent = 'Model ready'; bar.hidden = true;
  } catch (e) {
    console.error(e);
    status.textContent = `The model couldn't load (${e.message || e}). Try the replay, or Claude with your key.`;
    btn.disabled = false; bar.hidden = true;
  }
  syncHint();
});
$('api-key').addEventListener('input', (e) => { apiKey = e.target.value.trim(); dropReview(); syncHint(); });
$('forget-key').addEventListener('click', () => { apiKey = ''; $('api-key').value = ''; dropReview(); syncHint(); });
$('claude-model').addEventListener('change', () => { dropReview(); syncHint(); });

// Can this message be sent with this AI right now? Returns a reason when it can't.
function blocker() {
  const text = msg.value.trim();
  if (brain === 'replay' && history.length) return 'Replays cover the first message only. Pick a live AI to keep chatting, or start a new conversation.';
  if (!text) return 'Write a message first.';
  if (brain === 'replay') {
    if (text !== scenario.message.trim()) return 'Replays are recorded for the original message. Pick a live AI for your own text, or reset the case.';
  }
  if (brain === 'local' && !brains.localReady()) return 'Download the in-browser model first.';
  if (brain === 'claude' && !cloudAllowed(brain, detector)) {
    return detector === 'loading' ? 'Waiting for the privacy detector to load before anything can go to Anthropic.'
      : 'The privacy detector didn\'t load, so names and addresses might not be hidden. Sending to Anthropic is off until it loads. The replay and the in-browser AI still work, because nothing leaves this tab.';
  }
  if (brain === 'claude' && !/^sk-ant-/.test(apiKey)) return 'Paste an Anthropic API key (it starts with sk-ant-).';
  return '';
}
function syncHint() {
  const why = blocker();
  const retry = detector === 'failed' ? ` <button type="button" class="link-btn" id="retry-detector">${drill === 'detector-down' ? 'End the drill' : 'Try loading it again'}</button>` : '';
  $('composer-hint').innerHTML = why ? esc(why) + (why.includes('reset the case') ? ' <button type="button" class="link-btn" id="reset-case">Reset</button>' : '') + (why.includes('detector didn') ? retry : '')
    : review ? 'Check step 2 below: that is exactly what will go to Anthropic. Anything personal left in it? Edit the message. Otherwise press Send to Anthropic.'
    : brain === 'replay' ? 'Ready: plays the recorded answer.' : 'Ready.';
  sendBtn.disabled = busy || !!why;
  // While a turn runs, its AI, model and key are fixed.
  document.querySelectorAll('[data-brain]').forEach((b) => { b.disabled = busy; });
  $('claude-model').disabled = $('api-key').disabled = $('forget-key').disabled = busy;
  sendBtn.textContent = review ? 'Send to Anthropic' : 'Send privately';
}
$('composer-hint').addEventListener('click', (e) => {
  if (e.target.id === 'reset-case') { msg.value = scenario.message; dropReview(); syncHint(); }
  if (e.target.id === 'retry-detector') { if (drill) location.href = location.pathname; else { startDetector(); syncHint(); } }
});
// Editing the message after a review means the reviewed request no longer applies.
function dropReview() {
  if (!review) return;
  turns = turns.filter((t) => t !== review.turn);
  key = review.prevKey;
  review = null;
  show(turns.length - 1); renderKey(); renderTranscript();
}
msg.addEventListener('input', () => { if (review && msg.value.trim() !== review.text) dropReview(); syncHint(); });
msg.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); if (!sendBtn.disabled) send(); } });

// ---------- masking ----------
// Hide the same values in a recorded answer that the detector hid in the message.
function maskWithKey(s) {
  const byLen = [...key].sort((a, b) => b[1].length - a[1].length);
  for (const [tok, real] of byLen) s = s.split(real).join(tok);
  return s;
}

// ---------- rendering ----------
const chip = (real, extra = '') => { const { name, color } = typeInfo(types.get(real) || 'ID'); return `<button type="button" class="vchip ${extra}" style="--c:${color}" data-real="${esc(real)}" title="${esc(name)}. Click for why.">`; };
const tokenFor = (real) => { for (const [t, v] of key) if (v === real) return t; return ''; };
const tokHtml = (s) => esc(s).replace(/&lt;([A-Z_]+_\d+)&gt;/g, (m, n) => { const real = key.get(`<${n}>`); return real ? `${chip(real, 'tokchip')}${m}</button>` : `<span class="tok bad" title="Not a placeholder this conversation made">${m}</span>`; });

function renderOriginal(t) {
  if (!t) { $('orig').innerHTML = '<span class="empty">Pick a case and press Send.</span>'; $('why-list').innerHTML = ''; $('m1').textContent = ''; return; }
  if (t.error && !t.req) { $('orig').innerHTML = `${esc(t.text)}<span class="err">${esc(t.error)}</span>`; $('why-list').innerHTML = ''; $('m1').textContent = 'not checked'; return; }
  let h = '', pos = 0;
  for (const s of t.spans) { h += esc(t.text.slice(pos, s.start)) + `${chip(s.text)}${esc(s.text)}</button>`; pos = s.end; }
  $('orig').innerHTML = h + esc(t.text.slice(pos));
  const n = t.spans.length;
  $('m1').textContent = n ? `${n} detail${n === 1 ? '' : 's'} hidden` : 'nothing personal found';
  $('why-list').innerHTML = [...new Map(t.spans.map((s) => [s.text, s])).values()].map((s) => whyRow(s, t)).join('');
}
function whyRow(s, t) {
  const { name, color } = typeInfo(s.type);
  const how = s.check?.ok ? s.check.msg.replace(/^✓\s*/, '') : s.rule ? 'Caught by a format rule' : `The AI detector, ${Math.round((s.score || 0) * 100)}% sure`;
  const a = Math.max(0, s.start - 28), b = Math.min(t.text.length, s.end + 28);
  const ctx = `${a ? '…' : ''}${esc(t.text.slice(a, s.start))}<mark style="--c:${color}">${esc(s.text)}</mark>${esc(t.text.slice(s.end, b))}${b < t.text.length ? '…' : ''}`;
  const uses = turns.reduce((n, x) => n + (x.text.split(s.text).length - 1), 0);
  return `<details class="why" data-real="${esc(s.text)}" style="--c:${color}"><summary><span class="why-v">${esc(s.text)}</span><span class="arrow">→</span><span class="tok">${esc(tokenFor(s.text))}</span><span class="why-type">${esc(name)}</span></summary>
    <dl><dt>Why</dt><dd>${esc(how)}${s.check?.ok && !s.rule ? ', and the AI detector agreed' : ''}.</dd>
    <dt>Context</dt><dd class="ctx">${ctx}</dd>
    <dt>Consistency</dt><dd>${uses > 1 ? `Seen ${uses} times in this conversation, always as ${esc(tokenFor(s.text))}.` : `Any later mention gets the same ${esc(tokenFor(s.text))}.`}</dd></dl></details>`;
}

// Never print the visitor's key: keep its first characters and last four.
const hideKey = (v) => { const m = /^(Bearer\s+)?(.*)$/s.exec(v); const k = m[2]; return (m[1] || '') + (k.length > 16 ? `${k.slice(0, 10)}…${k.slice(-4)}` : '•'.repeat(k.length)); };
function renderRequest(t) {
  const leak = $('leak');
  if (!t?.req) { $('req').innerHTML = '<span class="empty">Nothing sent yet.</span>'; leak.hidden = true; $('m2').textContent = ''; return; }
  const { req } = t;
  let pretty = req.body;
  try { pretty = JSON.stringify(JSON.parse(req.body), null, 2); } catch { /* show as is */ }
  const head = req.network
    ? `POST ${req.url}\n${Object.entries(req.headers || {}).filter(([k]) => !/^(x-stainless|accept-encoding)/.test(k)).map(([k, v]) => `${k}: ${/^(x-api-key|authorization)$/.test(k) ? hideKey(v) : v}`).join('\n')}\n\n`
    : '';
  // Placeholders are highlighted in the conversation, not in the instructions' examples.
  const cut = pretty.indexOf('"messages"');
  $('req').innerHTML = `<span class="req-head">${esc(head)}</span>${cut > 0 ? esc(pretty.slice(0, cut)) + tokHtml(pretty.slice(cut)) : tokHtml(pretty)}`;
  const bytes = new TextEncoder().encode(req.body).length;
  const where = t.review ? `${(bytes / 1024).toFixed(1)} KB, not sent yet` : req.network ? (t.sent ? `${(bytes / 1024).toFixed(1)} KB sent to Anthropic` : `${(bytes / 1024).toFixed(1)} KB, not sent`) : req.label;
  $('m2').textContent = where;
  const hidden = [...new Set([...key.values()])].filter((v) => !types.has(v) || types.get(v) !== 'TEXT');
  const bad = leaks(req.body, hidden);
  leak.hidden = false;
  // This only proves the values the detector found are gone. It can't see what it missed.
  const scope = t.rulesOnly
    ? ' Only the built-in rules ran (the AI detector isn\'t loaded), so names and addresses may not have been found or checked.'
    : ' It can\'t vouch for anything the detector missed, so read the request too.';
  leak.className = `leak ${bad.length ? 'fail' : t.rulesOnly ? 'warn' : 'pass'}`;
  leak.innerHTML = bad.length
    ? `✗ ${bad.length} detected value${bad.length === 1 ? '' : 's'} found in this request: ${bad.map(esc).join(', ')}`
    : `${t.rulesOnly ? '⚠' : '✓'} None of the ${hidden.length} value${hidden.length === 1 ? '' : 's'} the detector found in this conversation appear in this request.${esc(scope)}${req.network ? '' : ` ${esc(req.note)}`}${t.missed ? `<span class="drill-note">Drill: the detector was made to miss <b>${esc(t.missed)}</b>. It is still in the request above, and this check can't know. That's why it says "found" and why your own messages get a review before a cloud send.</span>` : ''}`;
}

function renderAnswer(t) {
  if (!t || !t.raw) {
    $('raw').innerHTML = t?.pending ? '<span class="typing"><i></i><i></i><i></i></span>' : t?.review ? '<span class="empty">Not sent yet. Check the request in step 2, then press Send to Anthropic.</span>' : '<span class="empty">The AI\'s reply, still in placeholders, appears here as it streams.</span>';
    $('restored').innerHTML = '<span class="empty">The answer, with the real details put back here on your device.</span>';
    $('m3').textContent = $('m4').textContent = '';
    if (t?.error) $('raw').innerHTML = `<span class="err">${esc(t.error)}</span>`;
    return;
  }
  const caret = t.pending ? '<span class="caret"></span>' : '';
  $('raw').innerHTML = tokHtml(t.raw) + caret + (t.error ? `<span class="err">${esc(t.error)}</span>` : '');
  const ps = pieces(settled(t.raw, !t.pending), key);
  let back = 0, unknown = 0;
  $('restored').innerHTML = ps.map((p) => {
    if (!p.token) return esc(p.text);
    if (p.real == null) { unknown++; return `<span class="tok bad" title="The AI wrote a placeholder this conversation never made">${esc(p.text)}</span>`; }
    back++;
    return `${chip(p.real, 'back')}${esc(p.real)}<span class="was">${esc(p.text)}</span></button>`;
  }).join('') + caret;
  const secs = t.t1 ? ((t.t1 - t.t0) / 1000).toFixed(1) : ((performance.now() - t.t0) / 1000).toFixed(1);
  $('m3').textContent = `${t.ttft ? `first text in ${t.ttft} ms · ` : ''}${t.raw.length} characters in ${secs} s`;
  $('m4').textContent = `${back} put back${unknown ? ` · ${unknown} unknown placeholder${unknown === 1 ? '' : 's'} left as is` : ''}`;
}

function renderKey() {
  $('key-count').textContent = key.size;
  $('key-rows').innerHTML = [...key].map(([tok, v]) => `<tr><td><span class="tok">${esc(tok)}</span></td><td>${esc(v)}</td><td>${esc(typeInfo(types.get(v) || 'ID').name)}</td></tr>`).join('');
}
function renderTranscript() {
  $('transcript-wrap').hidden = !turns.length;
  $('transcript').innerHTML = turns.map((t, i) => `<li><button type="button" data-turn="${i}" aria-pressed="${i === shown}"><span class="who">You</span><span class="said">${esc(t.text)}</span><span class="who ai">AI · ${esc(t.brainName)}</span><span class="said">${t.error && !t.raw ? `<em>${esc(t.error)}</em>` : esc(pieces(t.raw, key).map((p) => (p.token ? p.real ?? p.text : p.text)).join(''))}</span></button></li>`).join('');
}
$('transcript').addEventListener('click', (e) => { const b = e.target.closest('[data-turn]'); if (b) show(+b.dataset.turn); });
function show(i) { shown = i; const t = turns[i]; renderOriginal(t); renderRequest(t); renderAnswer(t); renderTranscript(); }

// Clicking a value anywhere opens its "why".
$('pipeline').addEventListener('click', (e) => {
  const c = e.target.closest('.vchip'); if (!c) return;
  const d = [...document.querySelectorAll('#why-list .why')].find((x) => x.dataset.real === c.dataset.real);
  if (!d) return;
  d.open = true;
  d.classList.remove('flash'); void d.offsetWidth; d.classList.add('flash');
  d.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
});

// ---------- sending ----------
async function send() {
  if (busy || blocker()) return;
  busy = true; syncHint();
  const text = msg.value.trim();
  let turn;
  try {
    if (review && review.text === text) {
      turn = review.turn; review = null;                 // reviewed: send exactly what was shown
    } else {
      // One AI, model and key for the whole turn, fixed now: detection, review and
      // sending all use this, never the page's current choice.
      const cfg = Object.freeze({ brain, model: $('claude-model').value, modelName: $('claude-model').selectedOptions[0].textContent, apiKey });
      turn = await prepare(text, cfg);
      if (!turn || turn.error) return;
      if (needsReview(cfg.brain, text, scenario.message, history.length)) {
        review = { text, turn: turn, prevKey: turn.prevKey };
        turn.pending = false; turn.review = true;
        show(turns.length - 1);
        return;
      }
    }
    turn.review = false; turn.pending = true;
    await stream(turn);
  } catch (e) {
    console.error(e);
    if (turn) turn.error = `Something went wrong, so nothing more was sent: ${e.message || e}`;
  } finally {
    busy = false; stopBtn.hidden = true; controller = null;
    if (turn && turns[shown] === turn) show(shown);
    renderTranscript(); renderKey();
    syncHint();
  }
}

// Detect and mask the message. Returns the turn, or a turn with .error when the
// detector couldn't be used, in which case nothing is built and nothing is sent.
async function prepare(text, cfg) {
  const brain = cfg.brain;
  const turn = { text, cfg, spans: [], raw: '', pending: true, brainName: { replay: 'replay', local: 'in-browser model', claude: cfg.modelName }[brain] };
  turns.push(turn); show(turns.length - 1);
  $('orig').innerHTML = '<span class="empty">Finding personal details on your device…</span>';
  const found1 = await findForSend(text, { brain, detectorReady, detect: detectForDrill });
  if (found1.blocked) {
    turn.pending = false;
    turn.error = found1.blocked === 'detector'
      ? 'Not sent: the privacy detector didn\'t load, so this message can\'t go to a cloud AI.'
      : `Not sent: the privacy detector failed on this message (${found1.error?.message || found1.error}). Nothing left this tab. Try again, or use the replay.`;
    if (found1.error) console.warn(found1.error);
    $('orig').innerHTML = `<span class="err">${esc(turn.error)}</span>`;
    return turn;
  }
  turn.spans = found1.spans; turn.rulesOnly = found1.rulesOnly; turn.checkedFor = brain;
  if (drill === 'missed-name') turn.missed = (await detect(text)).find((x) => /NAME|PERSON/.test(x.type))?.text || '';
  for (const sp of turn.spans) { types.set(sp.text, sp.type); found.set(sp.text, sp); }
  // A placeholder the AI made up earlier (say <CARD_NUMBER_2>) must never be handed to a
  // real value later, or that old answer would suddenly "restore" to it.
  const reserved = reservedTokens(history, key);
  const work = new Map([...key, ...[...reserved].map((t) => [t, `\u0000${t}`])]);
  const masked = apply(text, turn.spans, 'token', work).text;
  turn.prevKey = new Map(key);
  for (const [t, v] of work) if (!reserved.has(t)) { key.set(t, v); if (!types.has(v)) types.set(v, 'TEXT'); }
  renderKey(); renderOriginal(turn);

  const system = brain === 'local' ? localPrompt(scenario.company) : systemPrompt(scenario.company);
  const messages = [...(brain === 'local' ? LOCAL_EXAMPLE : []), ...history, { role: 'user', content: masked }];
  const model = brain === 'claude' ? cfg.model : brain === 'local' ? brains.LOCAL_MODEL : 'claude-opus-5-5';
  const body = JSON.stringify(brains.messagesBody({ model, system, messages }));
  Object.assign(turn, { system, messages, model });
  turn.req = brain === 'claude' ? { network: true, url: 'https://api.anthropic.com/v1/messages', headers: {}, body, label: 'not sent yet' } : {
    network: false, body,
    label: brain === 'replay' ? 'replay: nothing sent' : 'handed to the in-browser model',
    note: brain === 'replay' ? 'This is the request a live model gets. For the replay nothing was sent: the answer below was recorded.' : 'It stayed on your device: the model runs in this tab.',
  };
  renderRequest(turn);
  return turn;
}

async function stream(turn) {
  const { system, messages, model } = turn;
  const { brain, apiKey } = turn.cfg;
  // Last check before anything can leave the tab: a cloud turn must have been read by
  // the full detector, for this AI, and the detector must still be ready.
  if (brain === 'claude' && !cloudSendAllowed(turn, detector)) {
    turn.pending = false;
    turn.error = 'Not sent: this message wasn\'t checked by the full privacy detector for a cloud AI, so it stayed in this tab.';
    return;
  }
  controller = new AbortController();
  stopBtn.hidden = false;
  turn.t0 = performance.now();
  let frame = 0;
  const onText = (s) => {
    if (!turn.ttft) turn.ttft = Math.round(performance.now() - turn.t0);
    turn.raw += s;
    if (!frame) frame = requestAnimationFrame(() => { frame = 0; if (turns[shown] === turn) renderAnswer(turn); });
  };
  renderAnswer(turn);
  try {
    if (brain === 'replay') {
      await brains.replay({ text: maskWithKey(scenario.replay.replace(/\{\{(.+?)\}\}/g, '$1')), onText, signal: controller.signal, fast: matchMedia('(prefers-reduced-motion: reduce)').matches });
    } else if (brain === 'local') {
      await brains.local({ system, messages, onText, signal: controller.signal });
    } else {
      const res = await brains.claude({ apiKey, model, system, messages, onText, signal: controller.signal, onRequest: (seen) => { turn.sent = true; turn.req = { network: true, ...seen }; if (turns[shown] === turn) renderRequest(turn); } });
      turn.req = { network: true, url: res.url, headers: res.headers, body: res.body };
      if (res.stop === 'max_tokens') turn.raw += '\n\n[Cut off at the length limit.]';
    }
  } catch (e) {
    console.error(e);
    turn.error = brain === 'claude' ? brains.explainError(e) : e?.name === 'AbortError' ? 'Stopped.' : `The AI stopped: ${e.message || e}`;
  } finally {
    cancelAnimationFrame(frame);
    turn.pending = false; turn.t1 = performance.now();
  }
  // A turn that failed before any answer leaves the conversation as it was.
  if (turn.raw.trim()) { history = [...messages, { role: 'assistant', content: turn.raw }]; msg.value = ''; }
}
sendBtn.addEventListener('click', send);
stopBtn.addEventListener('click', () => controller?.abort());

function resetConversation() {
  controller?.abort();
  key = new Map(); types.clear(); found.clear(); history = []; turns = []; shown = -1;
  renderOriginal(null); renderRequest(null); renderAnswer(null); renderTranscript(); renderKey();
}
$('new-chat').addEventListener('click', () => { if (busy) return; review = null; resetConversation(); msg.value = scenario.message; syncHint(); msg.focus(); });

// ---------- the 60-second replay ----------
async function play() {
  if (busy) return;
  setBrain('replay');
  pickScenario(scenario);
  $('chat').scrollIntoView({ behavior: 'smooth', block: 'start' });
  msg.value = '';
  await typeInto(msg, scenario.message, syncHint);
  syncHint();
  await send();
  document.querySelector('.s3').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}
$('play').addEventListener('click', play);

setBrain('replay');
pickScenario(SCENARIOS[0]);
// ?play or #play starts the replay straight away (the portfolio's "60-second demo" link).
if (/[?&]play\b/.test(location.search) || location.hash === '#play') play();
