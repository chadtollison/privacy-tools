// Installable app: registers the service worker (sw.js) on every page, shows a
// small note when the device is offline, and runs the "Use it as an app" panel
// on the home page (install button, iPhone and Android steps, save for offline).
(() => {
  const ROOT = new URL('./', document.currentScript.src);
  if ('serviceWorker' in navigator && /^https:|^http:\/\/(localhost|127\.0\.0\.1)/.test(location.href)) {
    addEventListener('load', () => navigator.serviceWorker.register(new URL('sw.js', ROOT), { scope: ROOT.pathname }).catch(() => {}));
  }

  // Offline note, bottom corner, on every page.
  let note;
  const showOffline = () => {
    if (navigator.onLine) { note?.remove(); note = null; return; }
    if (note) return;
    note = document.createElement('div');
    note.className = 'offline-note';
    note.setAttribute('role', 'status');
    note.textContent = 'Offline. Tools that run on your device still work.';
    Object.assign(note.style, { position: 'fixed', left: '50%', bottom: '14px', transform: 'translateX(-50%)', zIndex: 60, maxWidth: 'calc(100% - 32px)',
      background: '#111821', color: '#eef4f8', border: '1px solid #5cdbb6', borderRadius: '999px', padding: '8px 16px', font: '600 .82rem/1.3 system-ui,sans-serif', boxShadow: '0 6px 24px rgba(0,0,0,.4)' });
    document.body.append(note);
  };
  addEventListener('online', showOffline);
  addEventListener('offline', showOffline);
  addEventListener('DOMContentLoaded', showOffline);

  // The home page panel.
  const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const android = /Android/.test(navigator.userAgent);
  let deferred = null;
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; paint(); });
  addEventListener('appinstalled', () => { deferred = null; paint(true); });

  function paint(justInstalled = false) {
    const panel = document.querySelector('[data-app-panel]');
    if (!panel) return;
    const btn = panel.querySelector('[data-install]'), state = panel.querySelector('[data-install-state]');
    btn.hidden = !deferred;
    panel.querySelectorAll('[data-steps]').forEach((el) => {
      el.classList.toggle('mine', (el.dataset.steps === 'ios' && ios) || (el.dataset.steps === 'android' && android) || (el.dataset.steps === 'desktop' && !ios && !android));
    });
    if (justInstalled || standalone()) state.textContent = justInstalled ? 'Installed. Open it from your home screen or app list.' : "You're using the app.";
    else if (deferred) state.textContent = 'Your browser can install it in one tap.';
    else if (ios) state.textContent = 'On iPhone and iPad, install it from Safari’s Share menu.';
    else state.textContent = '';
  }

  addEventListener('DOMContentLoaded', () => {
    const panel = document.querySelector('[data-app-panel]');
    if (!panel) return;
    paint();
    panel.querySelector('[data-install]').addEventListener('click', async () => {
      if (!deferred) return;
      deferred.prompt();
      const { outcome } = await deferred.userChoice.catch(() => ({}));
      deferred = null;
      paint(outcome === 'accepted');
    });
    // Save for offline: load the detector once, which stores the model (in
    // transformers.js's cache) and its libraries (in sw.js's cache).
    const save = panel.querySelector('[data-save]'), saveState = panel.querySelector('[data-save-state]');
    save.addEventListener('click', async () => {
      save.disabled = true;
      saveState.textContent = 'Starting…';
      try {
        if ('serviceWorker' in navigator) await Promise.race([navigator.serviceWorker.ready, new Promise((ok) => setTimeout(ok, 5000))]);
        const { load } = await import(new URL('engine.js', ROOT).href);
        await load((f, mb, total) => { saveState.textContent = `Saving the AI model: ${Math.round(mb)} of ${Math.round(total)} MB`; });
        saveState.textContent = 'Saved. The AI model now works on this device with no connection.';
        save.textContent = 'Saved for offline';
        panel.dataset.saved = '1';
      } catch (e) {
        saveState.textContent = navigator.onLine ? `Couldn't save it (${e.message}). Try again.` : 'Connect to the internet once to save it.';
        save.disabled = false;
      }
    });
  });
})();
