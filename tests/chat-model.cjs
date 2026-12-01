// The free in-browser chat model on the Private AI Chat page, end to end, with the
// real downloads from Hugging Face and jsDelivr (too big for every test run, so
// .github/workflows/chat-model.yml runs it when ai-chat/ changes).
//   npm i --no-save playwright && npx playwright install chromium && node tests/chat-model.cjs
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.onnx': 'application/octet-stream' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]).replace(/^\/privacy-tools/, '');
  // /hf/<repo>/<file>: model files fetched ahead of time (HF_LOCAL), streamed from disk.
  if (process.env.HF_LOCAL && p.startsWith('/hf/')) {
    const base = path.resolve(process.env.HF_LOCAL), f = path.join(base, p.slice(4));
    const cors = { 'access-control-allow-origin': '*' };
    if (!f.startsWith(base) || !fs.existsSync(f)) { res.writeHead(404, cors); res.end(); return; }
    res.writeHead(200, { ...cors, 'content-type': f.endsWith('.json') ? 'application/json' : 'application/octet-stream', 'content-length': fs.statSync(f).size });
    fs.createReadStream(f).pipe(res);
    return;
  }
  if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});

(async () => {
  // How big are the files the page will download? (The page tells visitors a size.)
  try {
    const tree = await (await fetch('https://huggingface.co/api/models/onnx-community/Qwen2.5-0.5B-Instruct/tree/main/onnx')).json();
    for (const f of tree) if (/q4/.test(f.path)) console.log(`size ${f.path}: ${(f.size / 1e6).toFixed(0)} MB`);
  } catch (e) { console.log('could not list model files', e.message); }

  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const BASE = `http://127.0.0.1:${server.address().port}/privacy-tools/`;
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ serviceWorkers: 'block' });
  // CI downloads the model files with the Hugging Face CLI first (HF_LOCAL) and serves
  // them to the page from disk, so the test exercises the page and model, not HF's CDN.
  if (process.env.HF_LOCAL) {
    await ctx.route(/^https:\/\/huggingface\.co\/([^/]+\/[^/]+)\/resolve\/main\/(.+)$/, (route) => {
      const [, repo, file] = /^https:\/\/huggingface\.co\/([^/]+\/[^/]+)\/resolve\/main\/([^?]+)/.exec(route.request().url());
      // The weights are too big to hand to route.fulfill (it holds the body as one string),
      // so redirect to the local server, which streams them.
      return route.fulfill({ status: 302, headers: { location: `${BASE.replace(/privacy-tools\/$/, '')}hf/${repo}/${file}`, 'access-control-allow-origin': '*' } });
    });
  }
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (/Content Security Policy/i.test(m.text())) errors.push(m.text().slice(0, 300)); });
  // waitForFunction with an interval evaluates a string, which the page's CSP (rightly) blocks.
  const waitFor = async (fn, ms) => { const end = Date.now() + ms; while (Date.now() < end) { if (await page.evaluate(fn)) return; await page.waitForTimeout(1500); } throw new Error('timed out waiting'); };
  await page.goto(BASE + 'ai-chat/');
  await page.waitForSelector('.status.ready', { timeout: 300000 });
  page.on('response', (r) => { if (/huggingface|hf\.co/.test(r.url()) && r.status() >= 300) console.log('HF response', r.status(), r.url().slice(0, 160)); });
  page.on('requestfailed', (r) => console.log('request failed', r.url().slice(0, 160), r.failure()?.errorText));
  await page.click('[data-brain="local"]');
  const t0 = Date.now();
  await page.click('#load-local');
  await waitFor(() => /Ready|couldn't/.test(document.querySelector('#local-status').textContent), 1200000);
  console.log('load:', await page.textContent('#local-status'), `${((Date.now() - t0) / 1000).toFixed(0)} s`);
  let failed = !/Ready/.test(await page.textContent('#local-status'));
  if (!failed) {
    for (const i of [0, 2]) {
      await page.click(`.scenario[data-i="${i}"]`);
      const t1 = Date.now();
      await page.click('#send');
      await waitFor(() => document.querySelector('#stop').hidden && document.querySelector('#raw').innerText.trim().length > 0 && !document.querySelector('#raw .typing'), 900000);
      const raw = await page.innerText('#raw'), restored = await page.innerText('#restored'), leak = await page.innerText('#leak');
      console.log(`--- case ${i} (${((Date.now() - t1) / 1000).toFixed(0)} s)\nLEAK: ${leak}\nRAW: ${raw}\nRESTORED: ${restored}\nMETA: ${await page.innerText('#m4')}`);
      if (!raw.trim() || !/✓/.test(leak)) failed = true;
      const problems = [];
      if (/\[(customer|your)? ?name\]/i.test(raw)) problems.push('wrote a bracket placeholder of its own');
      if (/unable to assist|privacy concerns|can't help|cannot help/i.test(raw)) problems.push('refused');
      if (/<[A-Z_]+_\d+>/.test(restored)) problems.push('used a placeholder nobody gave it');
      if (!/<NAME_1>/.test(raw)) problems.push('did not address the customer by <NAME_1>');
      const opening = (await page.innerText('#orig')).split(/[.!?]/)[1]?.trim();
      if (opening && opening.length > 20 && restored.includes(opening)) problems.push('echoed the message');
      if (problems.length) { console.log('QUALITY:', problems.join('; ')); failed = true; }
      // Follow-up turn: the conversation keeps its placeholders.
      if (i === 0) {
        await page.fill('#msg', 'Thanks! Can you also send the receipt to my work email maria@northwind-design.com?');
        await page.click('#send');
        await waitFor(() => document.querySelector('#stop').hidden && !document.querySelector('#raw .typing') && document.querySelectorAll('#transcript li').length === 2, 900000);
        console.log(`--- follow-up\nREQ: ${(await page.innerText('#req')).slice(-500)}\nRESTORED: ${await page.innerText('#restored')}`);
      }
    }
  }
  await page.screenshot({ path: 'chat-model.png', fullPage: true });
  console.log('errors:', errors);
  await browser.close(); server.close();
  if (failed || errors.length) { console.log('FAILED'); process.exit(1); }
})();
