// Browser smoke test: serve the site, open every tool in Chromium, use it like a
// visitor would (AI model included) and fail on page errors or wrong results.
//   npm i --no-save playwright && npx playwright install chromium && node tests/smoke.cjs
// TRANSFORMERS_DIR=path/to/node_modules serves transformers.js from disk instead
// of the CDN (for machines without CDN access).
// Service workers are blocked here so the routes below see every request;
// tests/offline.cjs tests the service worker.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.onnx': 'application/octet-stream', '.zip': 'application/zip', '.wasm': 'application/wasm' };

const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]).replace(/^\/privacy-tools/, '');
  if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});

const failures = [];
const expect = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failures.push(what); };

async function main() {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const BASE = `http://127.0.0.1:${server.address().port}/privacy-tools/`;
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
  if (process.env.TRANSFORMERS_DIR) {
    await ctx.route(/cdn\.jsdelivr\.net\/npm\//, (route) => {
      let p = route.request().url().replace(/^https:\/\/cdn\.jsdelivr\.net\/npm\//, '').split('?')[0].replace(/^(@[^/]+\/[^@/]+|[^@/]+)@[^/]+/, '$1');
      if (/^@huggingface\/transformers\/?$/.test(p)) p = '@huggingface/transformers/dist/transformers.js';
      // jsdelivr's bundled entry: a saved copy of it, or the package's ES module
      if (/\/\+esm$/.test(p) && !fs.existsSync(path.join(process.env.TRANSFORMERS_DIR, p))) p = p.replace(/\/\+esm$/, '/index.mjs');
      const f = path.join(process.env.TRANSFORMERS_DIR, p);
      if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) return route.abort();
      return route.fulfill({ body: fs.readFileSync(f), contentType: f.endsWith('.wasm') ? 'application/wasm' : 'text/javascript', headers: { 'access-control-allow-origin': '*' } });
    });
  }
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // A blocked request means the page's Content-Security-Policy and its code disagree.
  page.on('console', (m) => { if (/Content Security Policy/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
  // page.waitForFunction evaluates a string inside the page, which a strict CSP refuses.
  const until = async (fn, ms = 60000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await page.evaluate(fn).catch(() => false)) return true; await page.waitForTimeout(250); } return false; };
  const text = (sel) => page.$eval(sel, (e) => e.innerText);
  const noErrors = (what) => expect(!errors.length, `${what}: no page errors ${errors.join(' | ')}`);
  const visit = async (p, ready = true) => {
    errors.length = 0;
    await page.goto(BASE + p);
    if (!ready) return;
    await page.waitForSelector('.status.ready, .status.error', { timeout: 180000 });
    expect(await page.$('.status.ready'), `${p}: AI model loads`);
  };

  await visit('', false);
  expect((await page.$$('a[href*="prompt-shield"]')).length > 0, 'home: links to the tools');
  for (const t of ['ai-chat/', 'fake-data/related/', 'image-redact/', 'data-map/', 'de-identify/']) expect((await page.$$(`a[href$="${t}"]`)).length > 0, `home: links to ${t}`);
  noErrors('home');

  await visit('how-it-works/', false);
  const how = await text('main');
  expect(/fully hidden/i.test(how) && /Threat model/.test(how) && /Quality gate/.test(how), "how it's built: benchmark, gate and threat model are on the page");
  expect((await page.$$('.bench tbody tr')).length >= 10, "how it's built: one benchmark row per test set");
  noErrors("how it's built");

  // Data Map: the three sample files (CSV, Parquet, SQLite), the joins between them,
  // the safe views run in DuckDB, and both downloads. SKIP_PARQUET_WRITE=1 skips the
  // Parquet download where extensions.duckdb.org can't be reached.
  await visit('data-map/?sample=all', false);
  const mapped = await until(() => document.querySelectorAll('#tables .dm-table').length === 4, 120000);
  expect(mapped, 'data map: CSV, Parquet and SQLite samples give four tables');
  const dm = await page.evaluate(() => { const m = window.__dataMap.map; const c = (t, n) => m.tables.find((x) => x.name === t).columns.find((x) => x.name === n); return { rel: m.relations.map((r) => r.from.join('.') + '>' + r.to.join('.')), email: c('customers', 'email').category, card: c('orders', 'card_number').type, notes: c('customers', 'notes').category }; });
  expect(dm.rel.includes('orders.customer_id>customers.customer_id') && dm.rel.includes('visits.patient_id>patients.patient_id'), `data map: joins found (${dm.rel.join(', ')})`);
  expect(dm.email === 'direct' && dm.card === 'CREDIT_CARD' && dm.notes === 'text', `data map: email, card and notes classified (${JSON.stringify(dm)})`);
  expect(await page.$('#risk .risk-card'), 'data map: risk check shown');
  for (const ex of ['sql', 'dbt', 'contract', 'recipe', 'report']) {
    await page.click(`[data-ex="${ex}"]`);
    const out = await text('#ex-out');
    expect(out.length > 200 && !/@example\.(com|org|net)|\d{3}-\d{2}-\d{4}|4111 1111/.test(out), `data map: ${ex} export has no values`);
  }
  await page.setInputFiles('#file-in', { name: 'scrubpii_recipe.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ scrubpii_recipe: 1, tables: { customers: { columns: { plan: { action: 'drop' } } } } })) });
  expect(await until(() => window.__dataMap.map.tables[0].columns.find((c) => c.name === 'plan').action === 'drop', 10000), 'data map: a saved recipe sets the actions');
  await page.click('#run');
  expect(await until(() => /Ran in DuckDB/.test(document.querySelector('#run-note').textContent), 120000), `data map: safe views run in DuckDB (${await text('#run-note')})`);
  const preview = await text('#run-out');
  expect(/customers_safe|rows shown/.test(preview + await text('#run-tabs')) && !/@example\.(com|org|net)/.test(preview), 'data map: safe view preview hides emails');
  const [csv] = await Promise.all([page.waitForEvent('download'), page.click('#dl-csv')]);
  const csvText = fs.readFileSync(await csv.path(), 'utf8');
  expect(csvText.split('\n').length > 10 && !/@example\.(com|org|net)/.test(csvText), 'data map: CSV download is the protected copy');
  if (!process.env.SKIP_PARQUET_WRITE) {
    const [pq] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), page.click('#dl-parquet')]);
    expect(fs.readFileSync(await pq.path()).subarray(0, 4).toString() === 'PAR1', 'data map: Parquet download is a Parquet file');
  }
  noErrors('data map');

  await visit('prompt-shield/');
  await page.waitForTimeout(300);
  let safe = await text('#safe');
  expect(!/Maria Lopez|maria\.lopez@|4111 1111/.test(safe) && /<NAME_1>/.test(safe), 'prompt shield: hides name, email and card');
  await page.fill('#answer', 'Hi NAME_1, your card [CARD_NUMBER_1] is refunded.');
  expect(/Hi Maria Lopez, your card 4111 1111 1111 1111/.test(await text('#real')), 'prompt shield: restores bare and bracketed placeholders');
  await page.click('#my-rules summary');
  await page.fill('#my-rules textarea', 'redact TIG then 2 to 5 numbers as tig');
  await page.fill('#prompt', 'Ticket TIG4412 for Maria Lopez');
  await page.waitForTimeout(900);
  expect(/<TIG_1>/.test(await text('#safe')) && /1 in your text/.test(await text('#my-rules .rules-read')), 'prompt shield: your own rule hides TIG4412');
  await page.fill('#my-rules textarea', '');
  await page.click('[data-sample="0"]').catch(() => {});
  await page.click('[data-style="fake"]');
  await page.waitForTimeout(300);
  safe = await text('#safe');
  const stand = await page.$eval('#safe .hid', (e) => e.textContent);
  expect(!/Maria/.test(safe) && /^[A-Z][a-z]+ [A-Z][a-z]+$/.test(stand), 'prompt shield: realistic stand-ins');
  await page.fill('#answer', `Dear ${stand.split(' ')[0]},`);
  expect(/Dear Maria,/.test(await text('#real')), 'prompt shield: stand-in first name maps back');
  noErrors('prompt shield');

  await visit('log-scrubber/', false);
  await page.waitForTimeout(300);
  expect(!/j\.alvarez@|4111 1111|123-45-6789|jalvarez/.test(await text('#log-out')), 'log scrubber: sample is scrubbed');
  await page.click('#my-rules summary');
  await page.fill('#my-rules textarea', 'redact INV, an optional dash, then at least 4 digits as invoice');
  await page.waitForTimeout(800);
  await page.fill('#log-in', 'paid INV-20931 and INV20932, not INV-12');
  await page.waitForTimeout(800);
  expect((await text('#log-out')).match(/INVOICE/g)?.length === 2 && /INV-12/.test(await text('#log-out')), 'log scrubber: your own rule scrubs invoice numbers');
  await page.fill('#my-rules textarea', '');
  await page.click('[data-sample="0"]').catch(() => {});
  await page.waitForTimeout(500);
  await page.click('[data-mode="token"]');
  await page.waitForTimeout(200);
  expect(((await text('#log-out')).match(/<USERNAME_1>/g) || []).length === 2, 'log scrubber: consistent IDs');
  noErrors('log scrubber');

  await visit('leak-scanner/', false);
  await page.click('#demo');
  await page.waitForFunction(() => /Done/.test(document.querySelector('#scan-status').textContent), null, { timeout: 30000 });
  expect(+(await text('#s-hit')) >= 5, 'leak scanner: demo finds the leaky files');
  expect(!/4111 1111 1111 1111|123-45-6789/.test(await text('#rows')), 'leak scanner: report never shows values');
  noErrors('leak scanner');

  await visit('fake-data/');
  await page.waitForTimeout(500);
  expect(!/Maria Lopez|maria@lopez\.co|123-45-6789/.test(await text('#data-out')), 'fake data: real values replaced');
  await page.click('[data-sample="3"]');
  expect(await until(() => !document.querySelector('#risk-panel').hidden && /k = 1/.test(document.querySelector('#risk-panel').innerText), 30000), 'fake data: the re-identification check flags kept ZIP, age and gender');
  await page.click('[data-risk-apply]');
  expect(await until(() => document.querySelector('#risk-panel.ok') && /606\*\*/.test(document.querySelector('#data-out').innerText), 30000), 'fake data: applying the fix coarsens the output and passes');
  noErrors('fake data');

  await visit('pii/');
  await page.fill('#input', 'Call Maria Lopez at 312-555-0147.').catch(() => {});
  await page.waitForTimeout(1500);
  expect(/Redact me/.test(await text('header .pt-nav [aria-current="page"]')), 'redact me: listed in the tool bar');
  // A plain-English rule: shown as a regex, live matches listed, and redacted with the rest.
  await page.fill('#input', 'Orders PO123 and PO14588 shipped; APO1234567890 is a tracking code. Call 312-555-0147.');
  await page.fill('#my-rules textarea', 'redact PO then 3 to 9 numbers as PO number\nregex: PO(\\d+');
  await page.waitForTimeout(1500);
  const read = await text('#my-rules .rules-read');
  expect(read.includes('/(?<![A-Za-z0-9])PO\\d{3,9}(?![A-Za-z0-9])/i') && /2 in your text/.test(read) && /doesn't work/.test(read), 'redact me: rule shows its regex, live matches and a clear error');
  const out = await text('#output');
  expect((out.match(/PO NUMBER/g) || []).length === 2 && /APO1234567890/.test(out) && /PHONE/.test(out), 'redact me: custom rule redacts alongside the model, not inside a longer code');
  await page.fill('#my-rules textarea', '');
  noErrors('redact me');

  await visit('paste-guard/', false);
  await page.click('#simulate');
  await page.waitForSelector('paste-guard-dialog', { timeout: 5000 }).catch(() => {});
  expect(await page.$('paste-guard-dialog'), 'paste guard: dialog on a paste with personal data');
  noErrors('paste guard');

  await visit('ai-chat/');
  await page.click('#play');
  await until(() => document.querySelector('#stop').hidden && !document.querySelector('#leak').hidden && /Maria/.test(document.querySelector('#restored').innerText), 90000);
  const req = await text('#req'), restored = await text('#restored');
  expect(/<NAME_1>/.test(req) && !/Maria Lopez|maria\.lopez@|4111 1111 1111 1111/.test(req), 'ai chat: the request holds placeholders, not the real values');
  expect(/Maria/.test(restored) && !/<NAME_1>/.test(restored), 'ai chat: the answer is restored locally');
  expect(await page.$('#leak.pass'), 'ai chat: leak check passes');
  noErrors('ai chat');

  // Failure drills and the cloud guard. Requests to Anthropic are answered here and
  // counted, so the checks can say exactly how many would have left the browser.
  let cloudCalls = 0;
  await ctx.route(/api\.anthropic\.com/, (r) => { cloudCalls++; r.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }) }); });
  const useClaude = async () => { await page.click('[data-brain="claude"]'); await page.fill('#api-key', 'sk-ant-test-not-a-real-key'); };

  await visit('ai-chat/?drill=detector-down', false);
  await page.waitForSelector('.status.error', { timeout: 10000 });
  await useClaude();
  expect(await page.$eval('#send', (b) => b.disabled) && /didn't load/.test(await text('#composer-hint')), 'drill, detector down: sending to Anthropic is off');
  await page.click('[data-brain="replay"]');
  await page.click('#play');
  await until(() => document.querySelector('#stop').hidden && !document.querySelector('#leak').hidden && document.querySelector('#restored .back'), 60000);
  expect(await page.$('#leak.warn') && !(await page.$('#leak.pass')), 'drill, detector down: the replay still works and the check says rules only');
  expect(cloudCalls === 0, `drill, detector down: no request to Anthropic (${cloudCalls})`);
  noErrors('drill detector down');

  await visit('ai-chat/?drill=detector-crash');
  await useClaude();
  await page.click('#send');
  await until(() => document.querySelector('#orig .err'), 10000);
  expect(/failed on this message/.test(await text('#orig')) && cloudCalls === 0, `drill, detector crash: nothing sent (${cloudCalls})`);
  expect(!(await page.$eval('#send', (b) => b.disabled)) && await page.$eval('#stop', (b) => b.hidden), 'drill, detector crash: the page recovers (Send works again)');
  noErrors('drill detector crash');

  await visit('ai-chat/');
  await useClaude();
  await page.fill('#msg', 'Please email alice@example.org about order 5512.');
  await page.click('#send');
  await until(() => /Send to Anthropic/.test(document.querySelector('#send').textContent), 10000);
  const pending = await text('#req');
  expect(/<EMAIL_1>/.test(pending) && !/alice@example\.org/.test(pending) && cloudCalls === 0, 'cloud review: your own message is shown masked first, nothing sent yet');
  await page.click('#send');
  await until(() => cloudCalls > 0 && document.querySelector('#stop').hidden, 30000);
  expect(cloudCalls === 1 && !(await page.$eval('#send', (b) => b.disabled)), `cloud review: one request after the second press, page usable again (${cloudCalls})`);
  noErrors('cloud review');

  // The recheck's race: start a replay while the detector is still downloading, switch
  // to Claude mid-turn, then the download fails. Nothing may reach Anthropic.
  {
    const slow = await browser.newContext({ serviceWorkers: 'block' });
    let raceCalls = 0;
    await slow.route(/api\.anthropic\.com/, (r) => { raceCalls++; r.abort(); });
    // The detector's download (library and model files) hangs for a while, then fails.
    await slow.route(/\/models\/|cdn\.jsdelivr\.net\/npm\/@huggingface/, async (r) => { await new Promise((ok) => setTimeout(ok, 2500)); r.abort(); });
    const rp = await slow.newPage();
    const raceErrors = [];
    rp.on('pageerror', (e) => raceErrors.push(e.message));
    await rp.goto(BASE + 'ai-chat/');
    await rp.waitForSelector('#send:not([disabled])');
    await rp.click('#send');                                             // replay, detector still loading
    await rp.evaluate(() => { document.querySelector('[data-brain="claude"]').click(); const k = document.querySelector('#api-key'); k.value = 'sk-ant-test-not-a-real-key'; k.dispatchEvent(new Event('input')); });
    await rp.waitForSelector('.status.error', { timeout: 30000 });
    const t0 = Date.now(); while (Date.now() - t0 < 20000 && !(await rp.$eval('#stop', (b) => b.hidden))) await rp.waitForTimeout(250);
    await rp.waitForTimeout(500);
    const still = await rp.$eval('[data-brain="replay"]', (b) => b.getAttribute('aria-pressed'));
    expect(raceCalls === 0 && still === 'true', `race: switching to Claude mid-turn while the detector fails sends nothing (${raceCalls} calls, replay kept: ${still})`);
    expect(!raceErrors.length, `race: no page errors ${raceErrors.join(' | ')}`);
    await slow.close();
  }

  await visit('fake-data/related/?drill=merged-ids');
  await until(() => /replaced across/.test(document.querySelector('#timing').textContent), 60000);
  await page.waitForTimeout(500);
  expect(await page.$('#checks li.bad') && await page.$eval('#dl-all', (b) => b.disabled) && /Downloads are off/.test(await text('#dl-note')), 'drill, merged IDs: the checks fail and downloads are off');
  noErrors('drill merged ids');

  await visit('fake-data/related/');
  await until(() => /replaced across/.test(document.querySelector('#timing').textContent), 60000);
  await page.click('[data-ids="rekey"]');
  await page.click('[data-shift="entity"]');
  await page.waitForTimeout(1500);
  expect((await page.$$('#checks li.ok')).length >= 3 && !(await page.$('#checks li.bad')), 'related files: every join and leak check passes');
  expect(!(await page.$eval('#dl-all', (b) => b.disabled)), 'related files: downloads are on when every check passes');
  await page.setInputFiles('#file-in', { name: 'people.csv', mimeType: 'text/csv', buffer: Buffer.from('"last, first, middle";email\n"Whitcombe, Eleanor, A";eleanor@example.org\n') });
  await page.waitForTimeout(1500);
  const head = await page.$$eval('#preview th', (ths) => ths.map((t) => t.firstChild.textContent));
  expect(head.join('|') === 'last, first, middle|email', `related files: a semicolon file with commas in a quoted header reads as two columns (${head.join('|')})`);
  noErrors('related files');

  await visit('image-redact/');
  await page.click('#try');
  await until(() => document.body.classList.contains('working'), 10000);
  await until(() => !document.body.classList.contains('working') && !document.querySelector('#work').hidden, 180000);
  const finds = await text('#finds');
  expect(/Maria Lopez/.test(finds) && /4111 1111 1111 1111/.test(finds) && /312-555-0147/.test(finds), 'image redactor: OCR finds the name, card and phone');
  const [png] = await Promise.all([page.waitForEvent('download'), page.click('#download')]);
  expect(fs.readFileSync(await png.path()).subarray(0, 4).toString('hex') === '89504e47', 'image redactor: downloads a PNG');
  noErrors('image redactor');

  // De-Identifier: de-identify the sample CSV, lock the key, then re-identify it back to the original.
  await visit('de-identify/');
  await page.click('[data-sample="csv"]');
  await until(() => !document.querySelector('#result').hidden && +document.querySelector('#s-items').textContent > 0 && /found with the AI model/.test(document.querySelector('#file-note').textContent), 120000);
  const prev = await text('#preview');
  expect(!/Maria Lopez|Priya Raman|312-555-0147|maria\.lopez@/.test(prev) && /PERSON_\d{3}/.test(prev), `de-identifier: the CSV preview has stand-ins, not names (${prev.slice(0, 120)})`);
  expect(/Round trip checked/.test(await text('#checks')), 'de-identifier: round trip checked');
  expect(await page.$eval('#dl-key', (b) => b.disabled), 'de-identifier: no key download without a passphrase');
  await page.fill('#pass', 'smoke test passphrase'); await page.fill('#pass2', 'smoke test passphrase');
  const [deidDl] = await Promise.all([page.waitForEvent('download'), page.click('#dl-file')]);
  const [keyDl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click('#dl-key')]);
  const deidPath = path.join(path.dirname(await deidDl.path()), deidDl.suggestedFilename()); fs.copyFileSync(await deidDl.path(), deidPath);
  const keyPath = path.join(path.dirname(await keyDl.path()), keyDl.suggestedFilename()); fs.copyFileSync(await keyDl.path(), keyPath);
  expect(deidDl.suggestedFilename() === 'clinic-visits.deidentified.csv' && keyDl.suggestedFilename() === 'clinic-visits.key.json', `de-identifier: file names (${deidDl.suggestedFilename()}, ${keyDl.suggestedFilename()})`);
  expect(!/Maria|312-555/.test(fs.readFileSync(keyPath, 'utf8')), 'de-identifier: the key file holds no values in the clear');
  await page.setInputFiles('#reid-file', deidPath);
  await page.setInputFiles('#reid-key', keyPath);
  await page.fill('#reid-pass', 'wrong passphrase!');
  await page.click('#reid-go');
  await until(() => /wrong passphrase/.test(document.querySelector('#reid-msg').textContent), 30000);
  expect(/wrong passphrase/.test(await text('#reid-msg')), 'de-identifier: a wrong passphrase is refused');
  await page.fill('#reid-pass', 'smoke test passphrase');
  const [backDl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click('#reid-go')]);
  const back = fs.readFileSync(await backDl.path(), 'utf8');
  expect(/Maria Lopez,1984-03-12,312-555-0147/.test(back) && /byte for byte/.test(await text('#reid-msg')), 'de-identifier: re-identifying gives back the original, byte for byte');
  await page.click('[data-sample="docx"]');
  await until(() => document.querySelector('#file-name').textContent === 'referral-letter.docx' && +document.querySelector('#s-items').textContent > 0, 60000);
  const [docxDl] = await Promise.all([page.waitForEvent('download'), page.click('#dl-file')]);
  const docx = fs.readFileSync(await docxDl.path());
  expect(docx.subarray(0, 2).toString() === 'PK' && !/Tom Baker/.test(await text('#preview')), 'de-identifier: the Word sample comes back as a .docx with stand-ins');
  // A folder in health mode: one key, dates shifted, ZIPs cut, the risk check, and the review.
  await page.click('[data-sample="folder"]');
  await until(() => /^3 files/.test(document.querySelector('#file-name').textContent) && /dates shifted/.test(document.querySelector('#checks').textContent), 60000);
  const fchecks = await text('#checks');
  expect(/Social Security numbers replaced/.test(fchecks) && /ZIP codes cut to 3 digits/.test(fchecks) && /over 89 grouped/.test(fchecks), `de-identifier: health mode checks (${fchecks.slice(0, 200)})`);
  expect(await page.$eval('#risk', (el) => !el.hidden && /picked out/.test(el.textContent)), 'de-identifier: the re-identification check flags the lab table');
  const before = await text('#review-count');
  await page.click('#map input[data-i="0"]');
  await until(() => /1 kept/.test(document.querySelector('#review-count').textContent), 30000);
  expect(/1 kept/.test(await text('#review-count')) && before !== await text('#review-count'), 'de-identifier: unticking a value in the review keeps it');
  const [zipDl] = await Promise.all([page.waitForEvent('download'), page.click('#dl-file')]);
  expect(zipDl.suggestedFilename() === 'clinic.deidentified.zip', `de-identifier: a folder downloads as one zip (${zipDl.suggestedFilename()})`);
  noErrors('de-identifier');

  // With the model's CDN blocked, the rules must still run and say so.
  const off = await browser.newContext({ serviceWorkers: 'block' });
  await off.route(/cdn\.jsdelivr\.net|huggingface\.co/, (r) => r.abort());
  const op = await off.newPage();
  op.on('pageerror', (e) => errors.push(e.message));
  errors.length = 0;
  await op.goto(BASE + 'prompt-shield/');
  await op.waitForSelector('.status.error', { timeout: 30000 }).catch(() => {});
  await op.waitForTimeout(300);
  const offSafe = await op.$eval('#safe', (e) => e.innerText);
  expect(await op.$('.status.error') && !/maria\.lopez@|4111 1111/.test(offSafe) && /<EMAIL_1>/.test(offSafe), 'offline: rules still hide email and card, status says the model is off');
  noErrors('offline');
  await off.close();

  await browser.close();
  server.close();
  console.log(failures.length ? `\n${failures.length} check(s) failed` : '\nAll browser checks passed');
  process.exit(failures.length ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
