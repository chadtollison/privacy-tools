// Service worker: lets the privacy tools open and run with no connection.
//
// - This site's pages, code and samples: network first, so a deploy shows up at
//   once; the saved copy is used only when the network fails. Saved copies are
//   keyed without the ?v= query, so the newest copy always wins.
// - Pinned libraries on cdn.jsdelivr.net, cdnjs.cloudflare.com and
//   extensions.duckdb.org (transformers.js, ONNX Runtime, DuckDB, pdf.js,
//   Tesseract): saved the first time a tool uses them. Their URLs carry a version,
//   so the saved copy is served first.
// - The AI model files (models/): left alone. transformers.js already keeps them
//   in its own browser cache ("transformers-cache"), so saving them here would
//   store 63 MB twice.
// - Everything else (the page counter, GitHub, Anthropic, Hugging Face) goes
//   straight to the network and is never saved.
//
// scripts/build_app.py writes the SHELL list; tests/nav.test.mjs checks it.
const VERSION = 'pt-app-1';
const SITE = `${VERSION}-site`;
const LIBS = `${VERSION}-libs`;
const LIB_HOSTS = ['cdn.jsdelivr.net', 'cdnjs.cloudflare.com', 'extensions.duckdb.org'];

// app:shell:start
const SHELL = [
  './',
  'ai-chat/',
  'ai-chat/app.js',
  'ai-chat/brains.js',
  'ai-chat/chat.css',
  'ai-chat/gate.js',
  'ai-chat/local-worker.js',
  'ai-chat/restore.js',
  'ai-chat/scenarios.js',
  'app.js',
  'benchmarks/compare.json',
  'data-map/',
  'data-map/app.js',
  'data-map/contract.schema.json',
  'data-map/core.js',
  'data-map/data-map.css',
  'data-map/duck.js',
  'data-map/readers.js',
  'data-map/samples/clinic.sqlite',
  'data-map/samples/customers.csv',
  'data-map/samples/orders.parquet',
  'de-identify/',
  'de-identify/app.js',
  'de-identify/core.js',
  'de-identify/deid.css',
  'de-identify/health.js',
  'de-identify/ssn.js',
  'de-identify/xlsx-numbers.js',
  'engine.js',
  'english-rules.js',
  'extension/content.js',
  'extension/detector.js',
  'fake-data/',
  'fake-data/app.js',
  'fake-data/related/',
  'fake-data/related/app.js',
  'fake-data/related/core.js',
  'fake-data/related/related.css',
  'fake-data/related/samples.js',
  'how-it-works/',
  'image-redact/',
  'image-redact/app.js',
  'image-redact/layout.js',
  'image-redact/pdf-writer.js',
  'image-redact/redact-image.css',
  'image-redact/samples/scanned-letter.pdf',
  'image-redact/samples/support-ticket.png',
  'images/app/apple-touch-icon.png',
  'images/app/icon-192.png',
  'images/app/icon-512.png',
  'images/app/maskable-512.png',
  'images/favicon.svg',
  'leak-scanner/',
  'leak-scanner/app.js',
  'leak-scanner/office.js',
  'leak-scanner/zip.js',
  'log-scrubber/',
  'log-scrubber/app.js',
  'manifest.webmanifest',
  'names.js',
  'paste-guard/',
  'paste-guard/app.js',
  'paste-guard/demo-flag.js',
  'pii/',
  'prompt-shield/',
  'prompt-shield/app.js',
  'recipe.js',
  'redact.css',
  'redact.js',
  'risk-panel.js',
  'risk.js',
  'rules-ui.js',
  'scrubpii/',
  'site.js',
  'styles.css',
  'tools.css',
  'ui.js',
];
// app:shell:end

const BASE = new URL('./', self.location).href;
const keyOf = (url) => { const u = new URL(url); u.search = ''; u.hash = ''; return u.href; };

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SITE);
    // One file failing to download must not stop the rest from being saved.
    await Promise.all(SHELL.map(async (p) => {
      const url = new URL(p, BASE).href;
      try { const r = await fetch(url, { cache: 'no-cache' }); if (r.ok) await cache.put(keyOf(url), r); } catch {}
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('pt-app-') && ![SITE, LIBS, `${LIBS}-opaque`].includes(k)) await caches.delete(k);
    await self.clients.claim();
  })());
});

async function siteFirst(request) {
  const cache = await caches.open(SITE);
  try {
    const r = await fetch(request);
    if (r.ok && r.type === 'basic') cache.put(keyOf(request.url), r.clone()).catch(() => {});
    return r;
  } catch (e) {
    const hit = await cache.match(keyOf(request.url));
    if (hit) return hit;
    if (request.mode === 'navigate') {
      const home = await cache.match(BASE);
      if (home) return home;
    }
    throw e;
  }
}

// A plain <script> tag gets an opaque copy, which a CORS request (import, fetch,
// a worker) can't use, so opaque copies live in their own cache.
async function libFirst(request) {
  const cors = await caches.open(LIBS), opaque = await caches.open(`${LIBS}-opaque`);
  const hit = (await cors.match(request.url)) || (request.mode === 'no-cors' && await opaque.match(request.url));
  if (hit) return hit;
  const r = await fetch(request);
  if (r.ok) cors.put(request.url, r.clone()).catch(() => {});
  else if (r.type === 'opaque') opaque.put(request.url, r.clone()).catch(() => {});
  return r;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || request.headers.has('range')) return;
  const url = new URL(request.url);
  if (url.href.startsWith(BASE)) {
    if (url.pathname.includes('/models/')) return;  // transformers.js caches these itself
    event.respondWith(siteFirst(request));
  } else if (LIB_HOSTS.includes(url.hostname)) {
    event.respondWith(libFirst(request));
  }
});
