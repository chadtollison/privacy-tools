// The AI Chat's sending code under a hostile interleaving (from the November 2026
// recheck): the visitor switches from the replay to Claude while the detector is still
// loading, and the detector then fails. The page's real send/prepare/stream functions
// run in a VM with inert renderers and a recording cloud transport. Nothing is sent.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { detectRules, apply } from '../engine.js';
import { cloudAllowed, cloudSendAllowed, needsReview, findForSend, reservedTokens } from '../ai-chat/gate.js';
import { SCENARIOS } from '../ai-chat/scenarios.js';

const src = fs.readFileSync(new URL('../ai-chat/app.js', import.meta.url), 'utf8');
const cut = (from, to) => src.slice(src.indexOf(from), src.indexOf(to));
const code = [cut('function blocker()', 'function syncHint()'), cut('async function send()', "sendBtn.addEventListener('click', send)")].join('\n');

function harness(scenario, { brain = 'replay', detect = async (t) => detectRules(t) } = {}) {
  let release;
  const detectorReady = new Promise((r) => { release = r; });
  const calls = [], replays = [];
  const els = new Map();
  const ctx = {
    console, performance, AbortController, TextEncoder,
    brain, detector: 'loading', detectorReady, busy: false, review: null, controller: null,
    apiKey: 'sk-ant-unit-test-never-sent', msg: { value: scenario.message }, stopBtn: { hidden: true },
    scenario, history: [], turns: [], shown: -1, key: new Map(), types: new Map(), found: new Map(),
    findForSend, cloudAllowed, cloudSendAllowed, needsReview, reservedTokens, apply,
    detect, detectForDrill: detect, drill: '', esc: (x) => String(x),
    $: (id) => { if (!els.has(id)) els.set(id, { innerHTML: '', value: 'test-model', selectedOptions: [{ textContent: 'Test model' }] }); return els.get(id); },
    syncHint: () => {}, show: () => {}, renderKey: () => {}, renderOriginal: () => {}, renderRequest: () => {}, renderAnswer: () => {}, renderTranscript: () => {},
    systemPrompt: () => '', localPrompt: () => '', LOCAL_EXAMPLE: [], maskWithKey: (x) => x, matchMedia: () => ({ matches: true }),
    requestAnimationFrame: () => 0, cancelAnimationFrame: () => {},
    brains: {
      localReady: () => true, LOCAL_MODEL: 'test-local',
      messagesBody: ({ model, system, messages }) => ({ model, system, messages }),
      replay: async ({ onText }) => { replays.push(1); onText('recorded answer'); },
      local: async ({ onText }) => onText('local answer'),
      claude: async (x) => { const body = JSON.stringify({ system: x.system, messages: x.messages }); calls.push(body); x.onRequest({ url: 'mock://no-network', headers: {}, body }); return { url: 'mock://no-network', headers: {}, body }; },
      explainError: (e) => String(e),
    },
  };
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
  return { ctx, calls, replays, release };
}

for (const i of [1, 3]) {
  test(`switching replay -> Claude while the detector fails sends nothing (${SCENARIOS[i].title})`, async () => {
    const { ctx, calls, replays, release } = harness(SCENARIOS[i]);
    const pending = ctx.send();
    ctx.brain = 'claude'; ctx.detector = 'failed';           // what the old setBrain allowed mid-turn
    release(false);
    await pending;
    assert.equal(calls.length, 0, calls.join('\n'));
    assert.equal(replays.length, 1);                         // the turn ran as the replay it started as
    assert.equal(ctx.turns.at(-1).cfg.brain, 'replay');
    assert.equal(ctx.busy, false);
  });
}

test('Claude chosen from the start, detector promise fails: nothing sent', async () => {
  const { ctx, calls, release } = harness(SCENARIOS[1], { brain: 'claude' });
  ctx.detector = 'ready';                                   // even if the page state says ready...
  const pending = ctx.send();
  ctx.detector = 'failed'; release(false);                  // ...the detector itself failing blocks the send
  await pending;
  assert.equal(calls.length, 0);
  assert.match(ctx.turns.at(-1).error, /Not sent/);
  assert.equal(ctx.busy, false);
});

test('Claude with the detector ready still sends, masked', async () => {
  const { ctx, calls, release } = harness(SCENARIOS[1], { brain: 'claude' });
  ctx.detector = 'ready'; release(true);
  await ctx.send();
  assert.equal(calls.length, 1);
  const real = detectRules(SCENARIOS[1].message).map((x) => x.text);
  assert.ok(real.length > 0);
  for (const v of real) assert.ok(!calls[0].includes(v), v);
});

test('the last gate refuses any turn not checked by the full detector for the cloud', () => {
  const ok = { cfg: { brain: 'claude' }, checkedFor: 'claude', rulesOnly: false };
  assert.equal(cloudSendAllowed(ok, 'ready'), true);
  assert.equal(cloudSendAllowed(ok, 'failed'), false);
  assert.equal(cloudSendAllowed({ ...ok, rulesOnly: true }, 'ready'), false);
  assert.equal(cloudSendAllowed({ ...ok, rulesOnly: undefined }, 'ready'), false);
  assert.equal(cloudSendAllowed({ ...ok, checkedFor: 'replay' }, 'ready'), false);
  assert.equal(cloudSendAllowed({ ...ok, cfg: { brain: 'replay' } }, 'ready'), false);
  assert.equal(cloudSendAllowed(null, 'ready'), false);
});
