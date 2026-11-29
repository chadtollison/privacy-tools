// Restoring placeholders in streamed AI answers (ai-chat/restore.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pieces, restoreText, settled, leaks } from '../ai-chat/restore.js';

const key = new Map([['<NAME_1>', 'Maria Lopez'], ['<EMAIL_1>', 'maria@lopez.co'], ['<CARD_NUMBER_1>', '4111 1111 1111 1111']]);

test('restores placeholders however the model wrote them', () => {
  assert.equal(restoreText('Hi <NAME_1>, mail [email_1] or < EMAIL_1 > about CARD_NUMBER_1.', key),
    'Hi Maria Lopez, mail maria@lopez.co or maria@lopez.co about 4111 1111 1111 1111.');
});

test('leaves made-up placeholders and ordinary words alone', () => {
  const ps = pieces('Ask <SSN_4> about COVID_19 and FOO_2.', key);
  assert.deepEqual(ps.filter((p) => p.token).map((p) => [p.token, p.real]), [['<SSN_4>', null]]);
  assert.equal(restoreText('Ask <SSN_4> about COVID_19.', key), 'Ask <SSN_4> about COVID_19.');
});

test('holds back a placeholder split across chunks', () => {
  assert.equal(settled('Hi <NA'), 'Hi ');
  assert.equal(settled('Hi [EMAIL_'), 'Hi ');
  assert.equal(settled('Hi NAME_1'), 'Hi ');
  assert.equal(settled('Hi <NAME_1>,'), 'Hi <NAME_1>,');
  assert.equal(settled('Hi <NA', true), 'Hi <NA');
  assert.equal(settled('Thanks, see you soon'), 'Thanks, see you soon');
  // Streaming any split of a reply always ends with the same text as restoring it whole.
  const reply = 'Hi <NAME_1>, your card <CARD_NUMBER_1> is refunded; mail [EMAIL_1].';
  for (let i = 0; i <= reply.length; i++) {
    const shown = restoreText(settled(reply.slice(0, i)), key);
    assert.ok(restoreText(reply, key).startsWith(shown), `prefix at ${i}: ${shown}`);
  }
});

test('leak check finds values as written or JSON-escaped', () => {
  const body = JSON.stringify({ messages: [{ content: 'Hi "Zoë" O\'Brien <NAME_1>' }] });
  assert.deepEqual(leaks(body, ['Maria Lopez', 'Zoë', '"Zoë"']), ['Zoë', '"Zoë"']);
  assert.deepEqual(leaks(body, ['Maria Lopez']), []);
});

// ---------- from the November 2026 review ----------
import { apply, detectRules, restore } from '../engine.js?v=pt4';
import { cloudAllowed, needsReview, findForSend, reservedTokens } from '../ai-chat/gate.js';

const mask = (text, k = new Map()) => apply(text, detectRules(text), 'token', k);

test('a literal placeholder in the message survives mask + restore exactly', () => {
  const text = 'Discuss <EMAIL_1> with alice@example.org.';
  const { text: masked, key: k } = mask(text);
  assert.ok(!masked.includes('alice@example.org'));
  assert.equal(masked.match(/<EMAIL_\d+>/g).length, 2);
  assert.notEqual(masked.match(/<EMAIL_\d+>/g)[0], masked.match(/<EMAIL_\d+>/g)[1]);
  assert.equal(restoreText(masked, k), text);
  assert.equal(restore(masked, k), text);
});

test('every placeholder spelling the restorers accept is kept literal', () => {
  for (const lit of ['<EMAIL_1>', '[EMAIL_1]', '{EMAIL_1}', '{{EMAIL_1}}', '< email_1 >', 'EMAIL_1', 'email_1']) {
    const text = `Literal ${lit} and alice@example.org.`;
    const { text: masked, key: k } = mask(text);
    assert.equal(restoreText(masked, k), text, lit);
    // Streamed in any two pieces, the shown text still ends as the original.
    for (let i = 0; i <= masked.length; i++) {
      const shown = restoreText(settled(masked.slice(0, i)), k);
      assert.ok(text.startsWith(shown), `${lit} split at ${i}: ${shown}`);
    }
  }
});

test('a later message typing a placeholder the key already owns stays literal', () => {
  const k = new Map();
  mask('Email alice@example.org please.', k);
  for (const text of ['Is <EMAIL_1> right?', 'Is [email_1] right, and EMAIL_1?']) {
    const { text: masked } = mask(text, k);
    assert.equal(restoreText(masked, k), text);
    assert.ok(!restoreText(masked, k).includes('alice@example.org'));
  }
});

test('placeholders in earlier turns are reserved, bare ones too', () => {
  const k = new Map([['<EMAIL_1>', 'a@b.co']]);
  const r = reservedTokens([{ role: 'user', content: 'see <CARD_NUMBER_2> and phone_3' }, { role: 'assistant', content: 'ok <EMAIL_1>' }], k);
  assert.deepEqual([...r].sort(), ['<CARD_NUMBER_2>', '<PHONE_3>']);
});

test('no cloud send without the detector, and a crashing detector blocks the send', async () => {
  const letter = 'Write a letter to Eleanor Whitcombe about her appointment at 74 Willow Crescent.';
  let calls = 0;
  const detect = async (t) => { calls++; return detectRules(t); };
  assert.equal(cloudAllowed('claude', 'failed'), false);
  assert.equal(cloudAllowed('claude', 'loading'), false);
  assert.equal(cloudAllowed('claude', 'ready'), true);
  assert.equal(cloudAllowed('replay', 'failed'), true);
  // Failed download: blocked before the detector even runs.
  assert.deepEqual(await findForSend(letter, { brain: 'claude', detectorReady: Promise.resolve(false), detect }), { blocked: 'detector' });
  assert.deepEqual(await findForSend(letter, { brain: 'claude', detectorReady: Promise.reject(new Error('404')), detect }), { blocked: 'detector' });
  assert.equal(calls, 0);
  // Local AI and replay still work, flagged as rules only.
  const local = await findForSend(letter, { brain: 'local', detectorReady: Promise.resolve(false), detect });
  assert.equal(local.rulesOnly, true);
  // Inference exception: reported, not thrown.
  const crash = await findForSend(letter, { brain: 'claude', detectorReady: Promise.resolve(true), detect: async () => { throw new Error('boom'); } });
  assert.equal(crash.blocked, 'crash');
  assert.equal(crash.error.message, 'boom');
});

test('your own messages to a cloud AI get a review first', () => {
  assert.equal(needsReview('claude', 'my own text', 'the case', 0), true);
  assert.equal(needsReview('claude', 'the case ', 'the case', 0), false);
  assert.equal(needsReview('claude', 'the case', 'the case', 2), true);
  assert.equal(needsReview('local', 'my own text', 'the case', 0), false);
});
