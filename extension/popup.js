const s = chrome.storage.sync;
const defaults = { enabled: true, scope: 'all', mode: 'label', off: [], caught: 0 };
chrome.tabs.query({ active: true, currentWindow: true }, ([tab]) => {
  let host = '';
  try { host = new URL(tab.url).hostname; } catch { /* chrome:// pages */ }
  s.get(defaults, (v) => {
    enabled.checked = v.enabled; scope.value = v.scope; mode.value = v.mode;
    caught.textContent = v.caught.toLocaleString();
    site.checked = v.off.includes(host); site.disabled = !host;
    enabled.onchange = () => s.set({ enabled: enabled.checked });
    scope.onchange = () => s.set({ scope: scope.value });
    mode.onchange = () => s.set({ mode: mode.value });
    site.onchange = () => s.get({ off: [] }, ({ off }) => s.set({ off: site.checked ? [...new Set([...off, host])] : off.filter((h) => h !== host) }));
  });
});
