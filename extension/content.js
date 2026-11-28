// Paste Guard: check what's being pasted and warn before personal data lands
// in a chatbot or form. Everything happens in this page; nothing is sent anywhere.
(() => {
  if (window.__pasteGuard) return;
  window.__pasteGuard = true;
  const AI_HOSTS = /(^|\.)(chatgpt\.com|chat\.openai\.com|claude\.ai|gemini\.google\.com|copilot\.microsoft\.com|perplexity\.ai|poe\.com|chat\.deepseek\.com|chat\.mistral\.ai|meta\.ai|grok\.com|huggingface\.co)$/;
  const store = globalThis.chrome?.storage?.sync;
  const demo = !!window.PASTE_GUARD_DEMO;      // the extension's web page runs this same file on a demo box
  let settings = { enabled: true, scope: 'all', mode: 'label', off: [] };
  store?.get(settings, (s) => { settings = { ...settings, ...s }; });
  globalThis.chrome?.storage?.onChanged?.addListener((ch) => { for (const k in ch) settings[k] = ch[k].newValue; });

  const active = () => {
    if (demo) return true;
    if (!settings.enabled || settings.off.includes(location.hostname)) return false;
    return settings.scope === 'all' || AI_HOSTS.test(location.hostname);
  };
  const editable = (el) => el && (el.isContentEditable || el.tagName === 'TEXTAREA' ||
    (el.tagName === 'INPUT' && /^(text|search|email|tel|url|password|)$/i.test(el.type || '')));

  function insert(el, text) {
    el.focus();
    // insertText keeps undo history and works in rich editors (ProseMirror, Lexical, Quill).
    if (document.execCommand && document.execCommand('insertText', false, text)) return;
    if ('setRangeText' in el) {
      el.setRangeText(text, el.selectionStart, el.selectionEnd, 'end');
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }

  let open = null;
  // spans === null means the paste could not be checked (too long, or an error):
  // say so plainly instead of letting it through as if it were clean.
  function ask(el, text, spans, why = '') {
    open?.remove();
    const unchecked = spans === null;
    spans = spans || [];
    const counts = {};
    for (const s of spans) { const n = PasteGuard.typeInfo(s.type).name; counts[n] = (counts[n] || 0) + 1; }
    const host = document.createElement('paste-guard-dialog');
    host.style.cssText = 'all:initial;position:fixed;z-index:2147483647;left:50%;bottom:28px;transform:translateX(-50%)';
    const root = host.attachShadow({ mode: 'closed' });
    // Each type is a toggle: switch one off to let, say, the email through but keep the card out.
    const off = new Set();
    const typeOf = (sp) => PasteGuard.typeInfo(sp.type).name;
    let safe = '';
    const recompute = () => { safe = unchecked ? '' : PasteGuard.apply(text, spans.filter((sp) => !off.has(typeOf(sp))), settings.mode === 'mask' ? 'mask' : 'label').text; };
    recompute();
    const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    root.innerHTML = `<style>
      .box{font:14px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;color:#eef4f8;background:#101820;border:1px solid #2f4152;border-radius:14px;
        box-shadow:0 20px 60px rgba(0,0,0,.45);padding:16px 18px;width:min(440px,calc(100vw - 32px));animation:in .18s ease-out}
      @keyframes in{from{opacity:0;transform:translateY(8px)}}
      .t{display:flex;align-items:center;gap:10px;font-weight:800;font-size:15px}
      .t i{width:26px;height:26px;border-radius:8px;display:grid;place-items:center;background:rgba(255,143,177,.15);color:#ff8fb1;font-style:normal}
      p{margin:8px 0 10px;color:#a9b8c6}.chips{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px}
      .chips button{border:1px solid #2f4152;border-radius:99px;padding:2px 10px;font-size:12px}.chips b{color:#ff8fb1}
      .chips button[aria-pressed="false"]{opacity:.55;text-decoration:line-through}.chips button[aria-pressed="false"] b{color:inherit}
      .trust{background:none;border:0;padding:0;margin-left:auto;color:#6f8294;font-size:12px;text-decoration:underline}
      pre{white-space:pre-wrap;overflow-wrap:anywhere;max-height:90px;overflow:auto;background:#0b1118;border:1px solid #22303c;border-radius:8px;padding:8px 10px;font:12px/1.5 ui-monospace,Menlo,Consolas,monospace;color:#cbd7e1;margin:0 0 12px}
      .row{display:flex;gap:8px;flex-wrap:wrap}button{font:inherit;font-size:13px;border-radius:9px;padding:8px 13px;cursor:pointer;border:1px solid #2f4152;background:transparent;color:#eef4f8}
      button.go{background:#5cdbb6;border-color:#5cdbb6;color:#07110e;font-weight:800}button:hover{filter:brightness(1.1)}
      small{display:block;margin-top:10px;color:#6f8294;font-size:11px}</style>
      <div class="box" role="alertdialog" aria-label="Paste Guard">
        ${unchecked ? `<div class="t"><i>?</i>Paste Guard couldn't check this paste</div>
        <p>${esc(why)} It may contain personal data${demo ? '' : ` and would go to ${esc(location.hostname)}`}.</p>
        <div class="row"><button data-a="raw">Paste it unchecked</button><button class="go" data-a="no">Cancel</button></div>` : `
        <div class="t"><i>!</i>This paste has personal data</div>
        <p>Paste Guard found ${spans.length} item${spans.length === 1 ? '' : 's'}${demo ? '' : ` before it reached ${esc(location.hostname)}`}.</p>
        <div class="chips">${Object.entries(counts).map(([n, c]) => `<button data-t="${esc(n)}" aria-pressed="true" title="Click to let ${esc(n.toLowerCase())} through">${esc(n)} <b>${c}</b></button>`).join('')}</div>
        <pre>${esc(safe.slice(0, 600))}</pre>
        <div class="row"><button class="go" data-a="safe">Paste without it</button><button data-a="raw">Paste anyway</button><button data-a="no">Cancel</button>${demo || !store ? '' : `<button class="trust" data-a="trust" title="Stop checking pastes on ${esc(location.hostname)}">Trust this site</button>`}</div>`}
        <small>Checked on your device by Paste Guard. Nothing was sent anywhere.</small>
      </div>`;
    const done = (a) => {
      host.remove(); open = null; document.removeEventListener('keydown', key, true);
      if (a === 'safe') insert(el, safe); else if (a === 'raw' || a === 'trust') insert(el, text);
      if (a === 'trust' && store) store.get({ off: [] }, ({ off: hosts }) => store.set({ off: [...new Set([...hosts, location.hostname])] }));
      const kept = spans.filter((sp) => !off.has(typeOf(sp))).length;
      if (a === 'safe' && kept && store) store.get({ caught: 0 }, (s) => store.set({ caught: s.caught + kept }));
    };
    const key = (e) => { if (e.key === 'Escape') { e.preventDefault(); done('no'); } };
    root.querySelectorAll('button[data-a]').forEach((b) => b.addEventListener('click', () => done(b.dataset.a)));
    root.querySelectorAll('button[data-t]').forEach((b) => b.addEventListener('click', () => {
      const t = b.dataset.t, on = off.has(t);
      on ? off.delete(t) : off.add(t);
      b.setAttribute('aria-pressed', String(on));
      recompute();
      root.querySelector('pre').textContent = safe.slice(0, 600);
    }));
    document.addEventListener('keydown', key, true);
    (document.body || document.documentElement).appendChild(host);
    open = host;
    root.querySelector('.go').focus();
  }

  // Rules run in about a millisecond per 10,000 characters, so up to 2 million is fine.
  const MAX_CHECK = 2000000;
  function check(text) {
    if (text.length > MAX_CHECK) return { spans: null, why: `It's ${text.length.toLocaleString()} characters, more than the ${MAX_CHECK.toLocaleString()} it checks.` };
    try {
      const spans = PasteGuard.detectRules(text);
      return spans.length ? { spans } : { clean: true };
    } catch (err) {
      return { spans: null, why: `The check failed (${err?.message || err}).` };
    }
  }
  globalThis.__pasteGuardCheck = demo ? check : undefined;   // for the demo page and tests

  window.addEventListener('paste', (e) => {
    if (!active()) return;
    const el = e.target?.closest?.('[contenteditable=""],[contenteditable="true"],textarea,input') || e.target;
    if (!editable(el) || (demo && !el.closest('[data-paste-guard]'))) return;
    const text = e.clipboardData?.getData('text/plain');
    if (!text) return;
    const verdict = check(text);
    if (verdict.clean) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    ask(el, text, verdict.spans, verdict.why);
  }, true);

  // Text dragged into a box gets the same check as a paste.
  window.addEventListener('drop', (e) => {
    if (!active()) return;
    const el = e.target?.closest?.('[contenteditable=""],[contenteditable="true"],textarea,input') || e.target;
    if (!editable(el) || (demo && !el.closest('[data-paste-guard]'))) return;
    const text = e.dataTransfer?.getData('text/plain');
    if (!text || e.dataTransfer.files?.length) return;
    const verdict = check(text);
    if (verdict.clean) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    ask(el, text, verdict.spans, verdict.why);
  }, true);
})();
