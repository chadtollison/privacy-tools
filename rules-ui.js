// "Your own rules" panel, shared by Redact me, Prompt Shield and Log Scrubber.
// You type rules in plain English (or regex); each line shows how it was read,
// the regex it became, and what it matches in your text right now.
import { parseRule, ruleSpans } from './english-rules.js?v=pt3';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const EXAMPLES = [
  'redact PO then 3 to 9 digits as PO number',
  'redact TIG, an optional dash, then 2 to 5 numbers',
  'redact 2 capital letters then 4 digits as plate',
  'redact any ###-#####-##-RC as an RC code',
  'regex: INV-\\d{4,8} as invoice',
  'never redact support@acme.com',
];

export const RULES_HELP = `One rule per line. Describe the pieces in order: <em>PO then 3 to 9 digits</em>. Pieces can be words, counts (<em>2 to 5 numbers</em>, <em>at least 4 digits</em>, <em>3 capital letters</em>) and separators (<em>an optional dash or space</em>). Words match in any case unless you add <em>(case sensitive)</em>, and a rule never matches inside a longer code, so <em>PO123</em> isn't found in <em>APO1234567890</em>. Shapes work too (<code>#</code> a digit, <code>@</code> a letter), or write your own regex: <em>regex: PO\\d{3,9}</em> or <em>/po\\d+/i</em>.`;

// The panel's HTML; mountRules() wires it up.
export function rulesPanelHTML(id = 'my-rules') {
  return `<details class="my-rules" id="${id}">
    <summary>Your own rules, in plain English <span class="rules-badge" hidden></span></summary>
    <p class="my-rules-help">${RULES_HELP}</p>
    <div class="rule-examples" aria-label="Example rules">${EXAMPLES.map((e) => `<button type="button" data-rule="${esc(e)}">${esc(e.replace(/^redact /, ''))}</button>`).join('')}</div>
    <textarea rows="3" spellcheck="false" aria-label="Your own rules" placeholder="redact PO then 3 to 9 digits as PO number"></textarea>
    <ul class="rules-read" aria-live="polite"></ul>
  </details>`;
}

// details: the <details> panel (from rulesPanelHTML or the page's own markup).
// onChange(rules, lines) runs when the rules change; getText() is the text to show matches in.
export function mountRules(details, { onChange, getText = () => '', storageKey = 'scrubpii-rules' }) {
  const input = details.querySelector('textarea'), list = details.querySelector('.rules-read'), badge = details.querySelector('.rules-badge');
  let read = [];
  function render() {
    const text = getText() || '';
    list.innerHTML = read.map((x) => {
      if (x.error) return `<li class="bad"><b>"${esc(x.line)}"</b> ${esc(x.error)}</li>`;
      const r = x.rule, re = `/${r.source}/${r.re.flags.replace('g', '')}`;
      const found = r.action === 'redact' && text ? ruleSpans(text, [r]).map((s) => text.slice(s.start, s.end)) : [];
      const uniq = [...new Set(found)];
      const hits = r.action !== 'redact' ? ''
        : uniq.length ? `<span class="rule-hits">${found.length} in your text: ${uniq.slice(0, 6).map((h) => `<mark>${esc(h)}</mark>`).join(' ')}${uniq.length > 6 ? ' …' : ''}</span>`
        : `<span class="rule-hits none">No matches in your text yet${r.examples && r.examples.length ? `. It would match ${r.examples.map((e) => `<mark>${esc(e)}</mark>`).join(' or ')}` : ''}</span>`;
      return `<li class="ok"><span class="rule-said">${esc(r.explain)}</span><code class="rule-re" title="The regex this rule became">${esc(re)}</code>${hits}</li>`;
    }).join('');
    const ok = read.filter((x) => x.rule).length, bad = read.length - ok;
    if (badge) { badge.hidden = !read.length; badge.textContent = bad ? `${ok} on, ${bad} to fix` : `${ok} on`; badge.classList.toggle('bad', !!bad); }
  }
  function update(save = true) {
    const lines = input.value.split('\n').map((l) => l.trim()).filter(Boolean);
    read = lines.map((line) => { try { return { line, rule: parseRule(line) }; } catch (e) { return { line, error: e.message }; } });
    if (save) { try { localStorage.setItem(storageKey, input.value); } catch (e) { /* storage off */ } }
    render();
    onChange(read.filter((x) => x.rule).map((x) => x.rule), lines);
  }
  details.querySelectorAll('[data-rule]').forEach((b) => b.addEventListener('click', () => {
    const v = input.value.replace(/\s+$/, '');
    input.value = (v ? `${v}\n` : '') + b.dataset.rule; update(); input.focus();
  }));
  input.addEventListener('input', () => update());
  try { const saved = localStorage.getItem(storageKey); if (saved) { input.value = saved; details.open = true; } } catch (e) { /* storage off */ }
  update(false);
  return { refresh: render, get rules() { return read.filter((x) => x.rule).map((x) => x.rule); } };
}
