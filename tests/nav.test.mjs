// Every page's header lists every tool, Redact me first (python scripts/build_nav.py writes it).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const pages = ['index.html', 'scrubpii/index.html', 'how-it-works/index.html', 'pii/index.html', 'prompt-shield/index.html', 'log-scrubber/index.html', 'leak-scanner/index.html',
  'fake-data/index.html', 'data-map/index.html', 'paste-guard/index.html', 'ai-chat/index.html', 'image-redact/index.html', 'de-identify/index.html', 'fake-data/related/index.html'];
for (const p of pages) test(`nav: ${p}`, () => {
  const html = readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
  const nav = /<div class="pt-nav"[^>]*>(.*?)<\/div>/.exec(html)?.[1] || '';
  const names = [...nav.matchAll(/>([^<]+)<\/a>/g)].map((m) => m[1]);
  assert.deepEqual(names, ['Redact me', 'Prompt Shield', 'Log Scrubber', 'Leak Scanner', 'Data Map', 'Fake Data', 'Paste Guard', 'AI Chat', 'Image Redactor', 'De-Identifier']);
});
