// What has to be true before a message may leave the device. No DOM, so
// tests/chat.test.mjs can run it in Node with a fake detector.
import { TOKEN_LIKE } from '../engine.js?v=pt4';

// A cloud AI only gets a message once the full detector (model + rules) is ready.
// Without it only the rules run, and names and addresses they don't recognize would go out as written.
export const cloudAllowed = (brain, detector) => brain !== 'claude' || detector === 'ready';

// The check right before a cloud request is made. The turn must have been prepared for
// the cloud AI (its frozen cfg), checked for it, with the full detector (not rules only),
// and the detector must be ready now. Anything else never reaches the cloud transport.
export const cloudSendAllowed = (turn, detector) =>
  !!turn && turn.cfg?.brain === 'claude' && turn.checkedFor === 'claude' && turn.rulesOnly === false && detector === 'ready';

// Messages the visitor wrote (not a vetted case) are shown masked before a cloud send.
export const needsReview = (brain, text, caseMessage, turnsSoFar) =>
  brain === 'claude' && (turnsSoFar > 0 || text.trim() !== caseMessage.trim());

// Find what to mask in `text`. Never throws: returns { spans, rulesOnly } or
// { blocked: 'detector' | 'crash', error }. A blocked result means nothing may be sent.
export async function findForSend(text, { brain, detectorReady, detect }) {
  let ok = false;
  try { ok = (await detectorReady) === true; } catch { ok = false; }
  if (brain === 'claude' && !ok) return { blocked: 'detector' };
  try {
    return { spans: await detect(text), rulesOnly: !ok };
  } catch (error) {
    return { blocked: 'crash', error };
  }
}

// Placeholders already in the conversation that this key doesn't own (ones an AI
// made up, or a literal one the visitor typed). New placeholders must skip them.
export function reservedTokens(history, key) {
  const out = new Set();
  for (const m of history) for (const x of String(m.content).matchAll(TOKEN_LIKE)) {
    const t = `<${x[1].toUpperCase()}_${x[2]}>`;
    if (!key.has(t)) out.add(t);
  }
  return out;
}
