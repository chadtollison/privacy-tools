// Offline test for the installable app (sw.js, app.js): proves which tools work
// with no connection, so the home page's "What works offline" table is true.
//
//   npm i --no-save playwright && npx playwright install chromium && node tests/offline.cjs
//
// Two rounds, each in a fresh browser profile:
//   A. Online: open the home page and press "Save the AI model for offline". Nothing else.
//   B. Online: the same, then use the tools whose libraries download on first use
//      (Data Map, Image Redactor, De-Identifier, AI Chat) once.
// After each, the site's server is shut down and the browser is restarted behind a
// proxy that refuses every connection (airplane mode), and every tool is used again.
// EXPECT below is what the home page promises; the test fails if it changes.
// TRANSFORMERS_DIR works as in smoke.cjs (only for the online half).
process.env.PW_EXPERIMENTAL_SERVICE_WORKER_NETWORK_EVENTS = '1';
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.onnx': 'application/octet-stream', '.zip': 'application/zip', '.wasm': 'application/wasm', '.pdf': 'application/pdf' };

function serve(port = 0) {
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]).replace(/^\/privacy-tools/, '');
    if (p.endsWith('/')) p += 'index.html';
    const f = path.join(ROOT, p);
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  });
  return new Promise((r) => server.listen(port, '127.0.0.1', () => r(server)));
}

// What the home page says. true = works with no connection after that round.
const ALWAYS = ['home', 'how-it-works', 'scrubpii docs', 'redact me', 'prompt shield', 'log scrubber', 'leak scanner (demo files)',
  'fake data', 'related files', 'paste guard demo', 'de-identifier', 'ai chat replay'];
const ONCE = ['data map', 'image redactor'];   // "Open once online first"
const EXPECT = {
  A: Object.fromEntries([...ALWAYS.map((t) => [t, true]), ...ONCE.map((t) => [t, false])]),
  B: Object.fromEntries([...ALWAYS, ...ONCE].map((t) => [t, true])),
};

const failures = [];
const expect = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failures.push(what); };

function routeCdn(ctx) {
  if (!process.env.TRANSFORMERS_DIR) return;
  return ctx.route(/cdn\.jsdelivr\.net\/npm\//, (route) => {
    let p = route.request().url().replace(/^https:\/\/cdn\.jsdelivr\.net\/npm\//, '').split('?')[0].replace(/^(@[^/]+\/[^@/]+|[^@/]+)@[^/]+/, '$1');
    if (/^@huggingface\/transformers\/?$/.test(p)) p = '@huggingface/transformers/dist/transformers.js';
    if (/\/\+esm$/.test(p) && !fs.existsSync(path.join(process.env.TRANSFORMERS_DIR, p))) p = p.replace(/\/\+esm$/, '/index.mjs');
    const f = path.join(process.env.TRANSFORMERS_DIR, p);
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) return route.abort();
    return route.fulfill({ body: fs.readFileSync(f), contentType: f.endsWith('.wasm') ? 'application/wasm' : 'text/javascript', headers: { 'access-control-allow-origin': '*' } });
  });
}

function helpers(page) {
  const until = async (fn, ms = 60000, arg) => { const t = Date.now(); while (Date.now() - t < ms) { if (await page.evaluate(fn, arg).catch(() => false)) return true; await page.waitForTimeout(250); } return false; };
  const text = (sel) => page.$eval(sel, (e) => e.innerText).catch(() => '');
  const ready = async (ms = 120000) => { await page.waitForSelector('.status.ready, .status.error', { timeout: ms }).catch(() => {}); return !!(await page.$('.status.ready')); };
  return { until, text, ready };
}

// Each tool, used like a visitor would. Returns true when it did its job.
const TOOLS = {
  'home': async (page, base) => { await page.goto(base); return /Use it as an app/.test(await page.innerText('main')); },
  'how-it-works': async (page, base) => { await page.goto(base + 'how-it-works/'); return /Threat model/.test(await page.innerText('main')); },
  'scrubpii docs': async (page, base) => { await page.goto(base + 'scrubpii/'); return /pip install scrubpii/.test(await page.innerText('body')); },
  'redact me': async (page, base) => {
    const { ready, until } = helpers(page);
    await page.goto(base + 'pii/');
    if (!(await ready())) return false;
    await page.fill('#input', 'Call Maria Lopez at 312-555-0147 or maria.lopez@example.com.').catch(() => {});
    return until(() => /PERSON|█|\[NAME/.test(document.body.innerText) && !/maria\.lopez@example\.com[\s\S]*maria\.lopez@example\.com[\s\S]*maria\.lopez@example\.com/.test(document.body.innerText), 20000);
  },
  'prompt shield': async (page, base) => {
    const { ready, text } = helpers(page);
    await page.goto(base + 'prompt-shield/');
    if (!(await ready())) return false;
    await page.waitForTimeout(500);
    const safe = await text('#safe');
    return /<NAME_1>/.test(safe) && !/Maria Lopez|4111 1111/.test(safe);
  },
  'log scrubber': async (page, base) => {
    const { until, text } = helpers(page);
    await page.goto(base + 'log-scrubber/');
    return (await until(() => +document.querySelector('#s-items').textContent > 0, 20000)) && !/4111 1111 1111 1111|DE89 3704/.test(await text('#log-out'));
  },
  'leak scanner (demo files)': async (page, base) => {
    const { until, text } = helpers(page);
    await page.goto(base + 'leak-scanner/');
    await page.click('#demo');
    return (await until(() => /Done/.test(document.querySelector('#scan-status').textContent), 60000)) && +(await text('#s-hit')) >= 5;
  },
  'fake data': async (page, base) => {
    const { ready, text } = helpers(page);
    await page.goto(base + 'fake-data/');
    if (!(await ready())) return false;
    await page.waitForTimeout(500);
    return !/Maria Lopez|maria@lopez\.co|123-45-6789/.test(await text('#data-out'));
  },
  'related files': async (page, base) => { const { ready } = helpers(page); await page.goto(base + 'fake-data/related/'); return ready(); },
  'paste guard demo': async (page, base) => {
    await page.goto(base + 'paste-guard/');
    await page.click('#simulate');
    return !!(await page.waitForSelector('paste-guard-dialog', { timeout: 15000 }).catch(() => null));
  },
  'de-identifier': async (page, base) => {
    const { until, text } = helpers(page);
    await page.goto(base + 'de-identify/');
    await page.click('[data-sample="csv"]');
    const ok = await until(() => !document.querySelector('#result').hidden && +document.querySelector('#s-items').textContent > 0 && /found with the AI model/.test(document.querySelector('#file-note').textContent), 120000);
    return ok && /PERSON_\d{3}/.test(await text('#preview'));
  },
  'ai chat replay': async (page, base) => {
    const { ready, until, text } = helpers(page);
    await page.goto(base + 'ai-chat/');
    if (!(await ready())) return false;
    await page.click('#play');
    return (await until(() => document.querySelector('#stop').hidden && !document.querySelector('#leak').hidden && /Maria/.test(document.querySelector('#restored').innerText), 90000))
      && /<NAME_1>/.test(await text('#req'));
  },
  'data map': async (page, base) => {
    const { until } = helpers(page);
    await page.goto(base + 'data-map/?sample=all');
    return until(() => document.querySelectorAll('#tables .dm-table').length === 4, 120000);
  },
  'image redactor': async (page, base) => {
    const { until, text } = helpers(page);
    await page.goto(base + 'image-redact/');
    await page.click('#try');
    await until(() => document.body.classList.contains('working'), 10000);
    await until(() => !document.body.classList.contains('working') && !document.querySelector('#work').hidden, 180000);
    return /Maria Lopez/.test(await text('#finds'));
  },
};

async function online(dir, base, warm) {
  const ctx = await chromium.launchPersistentContext(dir, { viewport: { width: 1280, height: 900 } });
  await routeCdn(ctx);
  const page = ctx.pages()[0] || await ctx.newPage();
  page.on('pageerror', (e) => console.log('  page error:', e.message.slice(0, 160)));
  await page.goto(base);
  const controlled = await helpers(page).until(() => !!navigator.serviceWorker.controller, 30000);
  expect(controlled, 'online: the service worker takes over the home page');
  const shell = await page.evaluate(async () => { const c = await caches.open('pt-app-1-site'); return (await c.keys()).length; });
  expect(shell > 50, `online: site files saved for offline (${shell})`);
  await page.click('[data-save]');
  expect(await helpers(page).until(() => document.querySelector('[data-app-panel]').dataset.saved === '1', 240000), `online: "Save the AI model for offline" finishes (${await helpers(page).text('[data-save-state]')})`);
  if (warm) for (const name of ['data map', 'image redactor', 'de-identifier', 'ai chat replay']) {
    const ok = await TOOLS[name](page, base).catch((e) => (console.log('  ', e.message.slice(0, 160)), false));
    console.log(`  used ${name} online: ${ok ? 'worked' : 'did not finish'}`);
  }
  await ctx.close();
}

async function offline(dir, base, round) {
  const ctx = await chromium.launchPersistentContext(dir, { viewport: { width: 1280, height: 900 }, proxy: { server: 'http://127.0.0.1:9', bypass: '' } });
  const page = ctx.pages()[0] || await ctx.newPage();
  const result = {};
  for (const [name, use] of Object.entries(TOOLS)) {
    const ok = await use(page, base).catch((e) => (console.log(`  ${name}: ${e.message.split('\n')[0].slice(0, 160)}`), false));
    result[name] = !!ok;
    console.log(`  offline, round ${round}: ${name}: ${ok ? 'works' : 'does not work'}`);
  }
  await ctx.close();
  return result;
}

async function main() {
  const results = {};
  for (const [round, warm] of [['A', false], ['B', true]]) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), `pt-offline-${round}-`));
    const server = await serve();
    const port = server.address().port;
    const base = `http://127.0.0.1:${port}/privacy-tools/`;
    await online(dir, base, warm);
    await new Promise((r) => server.close(r));
    server.closeAllConnections?.();
    results[round] = await offline(dir, base, round);
  }
  console.log('\nRESULTS ' + JSON.stringify(results));
  for (const round of Object.keys(EXPECT)) for (const [name, want] of Object.entries(EXPECT[round])) {
    expect(results[round][name] === want, `round ${round}: ${name} ${want ? 'works' : 'needs a connection'} offline, as the home page says`);
  }
  if (failures.length) { console.log(`\n${failures.length} failed`); process.exit(1); }
}

main().catch((e) => { console.error(e); process.exit(1); });
