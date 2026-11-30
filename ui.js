// Small helpers shared by the tool pages: model status bar, highlighting,
// copy and download buttons.
import { load, typeInfo, esc } from './engine.js?v=pt4';

export const $ = (id) => document.getElementById(id);

// Wire a .status element (dot + #…-text + .bar span) to the model download.
// Returns a promise that resolves true when the model is ready, false if it failed.
// fail: a message to fail with instead of loading (the failure drills use it).
export function loadModel(statusEl, { onReady, fail } = {}) {
  const text = statusEl.querySelector('.status-text'), bar = statusEl.querySelector('.bar span');
  statusEl.classList.remove('ready', 'error', 'off');
  text.textContent = 'Loading the AI model (about 63 MB, only the first time)…';
  const loading = fail ? new Promise((_, reject) => setTimeout(() => reject(new Error(fail)), 300)) : load((f, l, t) => {
    bar.style.width = `${Math.min(100, f * 100).toFixed(1)}%`;
    text.textContent = `Loading the AI model… ${l.toFixed(0)} of ${t.toFixed(0)} MB (only the first time)`;
  });
  return loading.then(() => {
    statusEl.classList.add('ready');
    text.textContent = 'AI model ready. It runs in your browser, so nothing you enter is sent anywhere.';
    onReady?.();
    return true;
  }).catch((e) => {
    if (fail) console.warn(e.message); else console.error(e);
    statusEl.classList.add('error');
    text.textContent = "The AI model couldn't load (offline, blocked, or an older browser), so only the built-in rules are running. They still find emails, numbers, IDs, keys, dates, street addresses and names written in common ways; the model finds more names and addresses.";
    return false;
  });
}

// Text with each found span wrapped in a colored <mark>.
export function highlight(text, spans, { replace } = {}) {
  let out = '', pos = 0;
  for (const s of spans) {
    const { name, color } = typeInfo(s.type);
    const shown = replace ? replace(s) : s.text;
    out += esc(text.slice(pos, s.start)) + `<mark class="pii${replace ? ' swapped' : ''}" style="--c:${color}" title="${esc(name)}">${esc(shown)}<span class="lbl">${esc(name.toUpperCase())}</span></mark>`;
    pos = s.end;
  }
  return out + esc(text.slice(pos));
}

// A legend row: one chip per type with its count.
export function legend(spans) {
  const counts = {};
  for (const s of spans) { const n = typeInfo(s.type); counts[n.name] = counts[n.name] || { n: 0, color: n.color }; counts[n.name].n++; }
  return Object.entries(counts).sort((a, b) => b[1].n - a[1].n)
    .map(([name, { n, color }]) => `<span style="--c:${color}">${esc(name)} <b>${n}</b></span>`).join('');
}

export async function copy(btn, getText, label) {
  const was = label || btn.textContent;
  try { await navigator.clipboard.writeText(getText()); btn.textContent = 'Copied!'; }
  catch { btn.textContent = 'Copy failed'; }
  setTimeout(() => { btn.textContent = was; }, 1500);
}

export function download(name, data, type = 'text/plain') {
  const blob = data instanceof Blob ? data : new Blob([data], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

// Copy buttons on code snippets: <button class="copy-code"> right before <pre>.
document.querySelectorAll('.copy-code').forEach((b) => b.addEventListener('click', () => copy(b, () => b.nextElementSibling.innerText, 'Copy')));

// Simple typewriter for demo buttons.
export async function typeInto(el, text, onStep) {
  const slow = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!slow) { el.value = text; onStep?.(); return; }
  for (let i = 0; i < text.length; i++) {
    el.value = text.slice(0, i + 1);
    if (/[\s.,]/.test(text[i])) onStep?.();
    await new Promise((r) => setTimeout(r, 14));
  }
  onStep?.();
}

// A text file's contents, UTF-8 or UTF-16 (Windows exports carry a byte-order mark).
export async function readText(file) {
  const b = new Uint8Array(await file.arrayBuffer());
  const enc = b[0] === 0xff && b[1] === 0xfe ? 'utf-16le' : b[0] === 0xfe && b[1] === 0xff ? 'utf-16be' : 'utf-8';
  return new TextDecoder(enc).decode(b);
}
