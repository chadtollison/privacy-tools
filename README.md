# Privacy tools

Free, open-source tools that find and hide personal data on your own device. Live at **https://chadtollison.github.io/privacy-tools/**.

Everything runs in the visitor's browser: a fine-tuned DistilBERT model (through [transformers.js](https://huggingface.co/docs/transformers.js)) plus checksum and format rules. Nothing typed, pasted or dropped is uploaded. If the model can't load (offline, blocked CDN), the rules still run and the page says so.

| Tool | What it does |
| --- | --- |
| [Prompt Shield](https://chadtollison.github.io/privacy-tools/prompt-shield/) | Swaps names, emails, cards and IDs for placeholders or realistic stand-ins before a prompt goes to an AI chat, then puts the real values back into the answer. |
| [Log Scrubber](https://chadtollison.github.io/privacy-tools/log-scrubber/) | Strips personal data and secrets from log files, with consistent IDs so the story still reads. |
| [Leak Scanner](https://chadtollison.github.io/privacy-tools/leak-scanner/) | Scans a folder, zip or public GitHub repo (code, logs, exports, Word, Excel, PowerPoint and PDF files) for personal data and secrets, grades it, and lists anything it couldn't check. |
| [Fake Data](https://chadtollison.github.io/privacy-tools/fake-data/) | Turns a production CSV, JSON or text export into realistic test data that keeps its shape. |
| [Paste Guard](https://chadtollison.github.io/privacy-tools/paste-guard/) | Browser extension for Chrome and Edge (Firefox as a temporary add-on) that warns before you paste personal data into a website. |
| [Redact me](https://chadtollison.github.io/privacy-tools/pii/) | The original demo: paste text, a PDF or a CSV and see what the model finds. |
| [scrubpii](https://chadtollison.github.io/privacy-tools/scrubpii/) | Docs for the `scrubpii` Python package (`pip install scrubpii`), and [`pii-check/`](pii-check/action.yml), a GitHub Action that fails a build when personal data shows up. |

## How it's hosted
Plain static files served free by GitHub Pages from the `main` branch root. No build step for the site and no server.
`models/pii-distilbert-v5/` is an 8-bit ONNX copy of [ChadTollison/pii-distilbert-v5](https://huggingface.co/ChadTollison/pii-distilbert-v5).

## Layout
- `engine.js` detection shared by the tools (model + rules), `english-rules.js` plain-English custom rules, `ui.js` page helpers, `tools.css` tool styles
- one folder per tool (`prompt-shield/`, `log-scrubber/`, `leak-scanner/`, `fake-data/`, `paste-guard/`, `pii/`)
- `extension/` Paste Guard source; `python extension/build.py` bundles the rules from `engine.js` into `extension/detector.js` and zips it to `paste-guard/paste-guard.zip`
- `benchmarks/` benchmark results on public datasets (strict coverage scores, with Presidio and spaCy run on the same texts)
- `scrubpii/` package docs; the package source lives in [chadtollison.github.io/scrubpii](https://github.com/chadtollison/chadtollison.github.io/tree/main/scrubpii)

## Tests
- `node --test tests/*.test.mjs` runs the rules against `tests/fixtures/rules.json` (the same file the Python package tests against, so the two can't drift) and checks the Paste Guard bundle.
- `node tests/smoke.cjs` (needs Playwright) opens every tool in Chromium, uses it like a visitor would with the model loaded, and checks the offline fallback.

Both run on every push in `.github/workflows/test.yml`.
