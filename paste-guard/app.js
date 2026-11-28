// Demo controls for the Paste Guard page. The checking itself is the
// extension's own content.js, loaded on this page in demo mode.
const $ = (id) => document.getElementById(id);
async function copy(btn, get) {
  const was = btn.textContent;
  try { await navigator.clipboard.writeText(get()); btn.textContent = 'Copied! Now paste below'; } catch { btn.textContent = 'Copy failed'; }
  setTimeout(() => { btn.textContent = was; }, 1800);
}

const box = document.querySelector('[data-paste-guard]');
const sample = () => $('sample-text').textContent;
$('copy-sample').addEventListener('click', (e) => copy(e.target, sample));
$('simulate').addEventListener('click', () => {
  box.focus();
  const dt = new DataTransfer();
  dt.setData('text/plain', sample());
  const ev = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
  // If nothing stopped the paste (no personal data), put the text in ourselves.
  if (box.dispatchEvent(ev)) box.setRangeText(sample(), box.selectionStart, box.selectionEnd, 'end');
});
