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
