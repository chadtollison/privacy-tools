# Privacy tools

Free tools that find and hide personal data on your own device. Live at **https://chadtollison.github.io/privacy-tools/**.

Everything runs in the visitor's browser: a fine-tuned DistilBERT model (through [transformers.js](https://huggingface.co/docs/transformers.js)) plus checksum and format rules. Nothing typed, pasted or dropped is uploaded. If the model can't load (offline, blocked CDN), the rules still run and the page says so.

| Tool | What it does |
| --- | --- |
| [Prompt Shield](https://chadtollison.github.io/privacy-tools/prompt-shield/) | Swaps names, emails, cards and IDs for placeholders or realistic stand-ins before a prompt goes to an AI chat, then puts the real values back into the answer. |
| [Log Scrubber](https://chadtollison.github.io/privacy-tools/log-scrubber/) | Strips personal data and secrets from log files, with consistent IDs so the story still reads. |
| [Leak Scanner](https://chadtollison.github.io/privacy-tools/leak-scanner/) | Scans a folder, zip or public GitHub repo (code, logs, exports, Word, Excel, PowerPoint and PDF files) for personal data and secrets, grades it, and lists anything it couldn't check. |
| [Data Map](https://chadtollison.github.io/privacy-tools/data-map/) | Drop CSV, JSON, Parquet or SQLite files and get a column-by-column map of the personal data in them (with the evidence for each call), a k-anonymity and l-diversity risk check with suggested fixes, and the safe-view SQL, dbt `schema.yml` and [data contract](data-map/contract.schema.json) to protect it. DuckDB-WASM runs the SQL in the browser. |
| [Fake Data](https://chadtollison.github.io/privacy-tools/fake-data/) | Turns a production CSV, JSON or text export into realistic test data that keeps its shape. |
| [Private AI Chat](https://chadtollison.github.io/privacy-tools/ai-chat/) | A chat where personal data never reaches the AI: shows the message, the exact masked request, the streamed reply and the answer restored locally. Runs as a recorded replay, an in-browser model (Qwen2.5 0.5B, nothing sent anywhere), or Claude with the visitor's own API key. |
| [Related files](https://chadtollison.github.io/privacy-tools/fake-data/related/) | Anonymizes several linked CSVs at once (customers, orders, tickets) with one swap map, so keys and joins still work; optional date shifting that keeps intervals; join and leak checks. |
| [Image Redactor](https://chadtollison.github.io/privacy-tools/image-redact/) | OCR (Tesseract.js) reads screenshots and scanned PDFs in the browser, the detector finds personal data, you adjust the boxes, and the download is flattened pixels. |
| [De-Identifier](https://chadtollison.github.io/privacy-tools/de-identify/) | De-identifies a Word, Excel, PowerPoint, PDF, CSV or text file, or a whole folder with one key: the same value gets the same stand-in everywhere (`PERSON_001`, or a realistic fake in the same format), and a key encrypted with your passphrase (PBKDF2 + AES-256-GCM) puts the real values back. SSNs are caught in every common format. A health-data mode applies HIPAA Safe Harbor's date, ZIP and age rules (dates shifted per person or cut to the year). You review what gets replaced, a re-identification check flags columns that still single people out, and the round trip is checked before anything is offered. `scrubpii deidentify` / `reidentify` use the same key format. |
| [Paste Guard](https://chadtollison.github.io/privacy-tools/paste-guard/) | Browser extension for Chrome and Edge (Firefox as a temporary add-on) that warns before you paste personal data into a website. |
| [Redact me](https://chadtollison.github.io/privacy-tools/pii/) | The original demo: paste text, a PDF or a CSV and see what the model finds. |
| [scrubpii](https://chadtollison.github.io/privacy-tools/scrubpii/) | Docs for the `scrubpii` Python package (`pip install scrubpii`), and [`pii-check/`](pii-check/action.yml), a GitHub Action that fails a build when personal data shows up. |

## How it's hosted
Plain static files served free by GitHub Pages from the `main` branch root. No build step for the site and no server.
`models/pii-distilbert-v5/` is an 8-bit ONNX copy of [ChadTollison/pii-distilbert-v5](https://huggingface.co/ChadTollison/pii-distilbert-v5).

## Layout
- `engine.js` detection shared by the tools (model + rules), `risk.js` k-anonymity and l-diversity (mirrored in `python/src/scrubpii/risk.py`), `english-rules.js` plain-English custom rules, `ui.js` page helpers, `tools.css` tool styles
- one folder per tool (`prompt-shield/`, `log-scrubber/`, `leak-scanner/`, `data-map/`, `fake-data/` with `fake-data/related/`, `paste-guard/`, `pii/`, `ai-chat/`, `image-redact/`, `de-identify/` with its file logic in `de-identify/core.js`)
- `extension/` Paste Guard source; `python extension/build.py` bundles the rules from `engine.js` into `extension/detector.js` and zips it to `paste-guard/paste-guard.zip`
- `benchmarks/` benchmark results on public datasets (strict coverage scores, with Presidio and spaCy run on the same texts)
- `recipe.js` applies a Data Map recipe in the browser (`scrubpii recipe` does the same in Python), `risk-panel.js` the re-identification check in the test-data tools
- `integrations/` plug-ins: a dbt package, an Airflow example and (with `.pre-commit-hooks.yaml` and the root `pyproject.toml`) pre-commit hooks
- `scrubpii/` the package's docs page
- `python/` the scrubpii Python package (`pip install scrubpii`), and `python/alias/chad-pii` (the old name, kept as an alias)
- `space/` the Hugging Face Space demo
- `training/` how the model was trained, quantized and benchmarked (`compare.py` writes `benchmarks/`)
- `models/pii-distilbert-v5/` the 8-bit model the browser tools and the package tests use

## Tests
- `node --test tests/*.test.mjs` runs the rules against `tests/fixtures/rules.json` (the same file the Python package tests against, so the two can't drift) and checks the Paste Guard bundle.
- `python -m pytest tests/test_data_map_sql.py` (needs duckdb) runs the Data Map's safe-view SQL over the sample files in DuckDB.
- `node tests/smoke.cjs` (needs Playwright) opens every tool in Chromium, uses it like a visitor would with the model loaded, and checks the offline fallback.

Both run on every push in `.github/workflows/test.yml`. `python/tests` (including the same `tests/fixtures/rules.json`) runs in `package.yml`.

## Workflows
| Workflow | When | What |
| --- | --- | --- |
| `test.yml` | every push | browser rules, Paste Guard bundle, real-browser pass over every tool |
| `integrations.yml` | pushes touching the plug-ins or the package | dbt package on dbt-duckdb, Airflow example, recipes on DataFrames, the pre-commit hook |
| `package.yml` | pushes touching `python/`; manual with "publish" | tests and builds scrubpii; publishes to PyPI (trusted publishing, environment `pypi`) |
| `alias-package.yml` | manual with "publish" | the `chad-pii` alias on PyPI |
| `benchmark.yml` | manual | scrubpii vs Microsoft Presidio vs spaCy on ten public test sets; commits `benchmarks/compare.*` |
| `speed.yml` | manual | install size, start-up time and speed; commits `benchmarks/speed.*` |
| `deploy-space.yml` | manual | pushes `space/` to the Hugging Face Space (needs `HF_TOKEN`) |
| `train-v5.yml`, `ship-v5.yml` | manual | retrain the model; ship it to `models/` and (with `HF_TOKEN`) to Hugging Face |

## License

Free for personal, research, educational and other noncommercial use under the
[PolyForm Noncommercial License 1.0.0](https://github.com/chadtollison/privacy-tools/blob/main/LICENSE).
Commercial licenses are available from the author, Michael Chad Tollison
([@chadtollison](https://github.com/chadtollison)). Versions released before this change
(scrubpii 0.7.2 and earlier, chad-pii 0.3.0 and earlier) stay under the MIT license they shipped with.

Third-party credits (the DistilBERT base model, training data and the browser libraries the pages load) are in [NOTICE](NOTICE).
