# Changelog

## 0.13.0
Fixes from an outside product review (30 November 2026). Each has a regression test in
python/tests/test_review_fixes.py and tests/review-fixes.test.mjs.
- **Hashing is exact by default (changes hash values).** Recipe `hash` used to lowercase every value, so
  `AbC123` and `abc123` got the same hash and an equality join on them grew. Now only the trimmed value
  is hashed; `"normalize": "lower"` on a column asks for lowercasing (the Data Map sets it for email
  columns). The browser, this package, Spark and the dbt macros agree. Hashes of non-email columns made
  with 0.12 and earlier won't match new ones: re-run both sides of a join with the same version.
- JSON and JSON Lines: a value outside quotes (a numeric SSN) used to become an unquoted stand-in, which
  isn't valid JSON. It now gets a quoted stand-in of its own (`"SSN_002"`), which the key turns back into
  the bare number, and every JSON copy must parse wherever the original did or nothing is written.
- Word, Excel and PowerPoint: the title, subject, description, keywords, category, company, manager and
  custom properties, and the addresses of links out of the document (mailto: and web links, with %20s
  decoded), are de-identified like the text and restored by the key. Pictures, embedded files, macros and
  custom XML parts are copied unread and now listed as not checked (`unchecked` in the key, a note in the report).
- File and folder names: a value found in the files (a name, in any case, with spaces, `_`, `-` or `.`
  between its words) is taken out of the output and key names. Re-identifying gives the original name back.
- Health mode: a table with a patient ID and a name links the two, so a letter that names the patient, or a
  table with only the name, shifts dates by the same days as the ID (a name with two IDs isn't linked).
  Keys that use these links are version 3; this release reads versions 1 to 3.
- Health mode: a birth year on its own (`birth_year` 1930, "born in 1930", "Birth year: 1930") and a birth
  month and year of someone 90 or older become "YYYY or earlier", like a full birth date already did.

## 0.12.1
- Excel number cells are read sheet by sheet in order, so stand-in numbering is the same on every run
  (0.12.0 could visit sheets in a different order). The De-Identifier web page now finds the same Excel
  number cells as scrubpii, checked by a shared fixture (tests/fixtures/deid/numbers.xlsx).

## 0.12.0
- Long documents are much faster: 0.11.0 read the tokenizer's offsets and word ids once per token, which
  rebuilt the whole list each time, so time grew with the square of the length. A 200,000-character
  document took 193 s with 0.11.0 and 5.1 s now (Presidio: 17.1 s), with the same finds; a 10,000-character
  one 650 ms, now 280 ms (benchmarks/long-docs.md, training/long_docs.py). Matching a find to its full
  email, phone or card shape no longer rescans the text for each find either.
- Excel: phone numbers, SSNs, account and ID numbers and birth dates stored as numbers (not text) are
  redacted and de-identified. Each number cell is read the way Excel shows it (its number format puts an
  SSN's dashes and leading zero back, a date format turns the serial into a date) with its column header or
  the label beside it, checked by the rules, and rewritten as a text cell holding the stand-in. A bare
  10-digit number counts as a phone only under a phone-like header or format. Formula cells are left alone.
  De-identified number cells come back as text when re-identified.
- Scanned PDFs: pages with no text layer are read with OCR when `pip install scrubpii[ocr]` is installed
  (RapidOCR, Apache-2.0, ONNX models shipped in the package, so pages stay on the machine). `scrubpii
  redact` blacks out each word that holds personal data, and `scrubpii deidentify` reads the page's text.
  The report counts OCR'd pages (`pages_ocr`) and asks for a check by eye. `--no-ocr` (`ocr=False`) turns it off.
- Apache Spark: `scrubpii.spark.redact_columns(df, columns, mode)` and `scrubpii.spark.apply_recipe(df,
  recipe, salt=...)` run on the executors with mapInPandas (the model loads once per worker), keep the
  schema, and give the same output as the pandas recipe. `pip install scrubpii[spark]`. Tested on a local
  Spark session (integrations/spark).

## 0.11.0
- One detector everywhere: the rules alone (`fast=True`, `--fast`, log filters, scans) now find names (a known
  first name and surname, or after "Name:", "Dear", "Mr"/"Ms"/"Dr", "patient", "my name is"; also
  "Johnson, Sarah"), street addresses (US, Spanish, French, German, Italian, PO boxes, "City, ST 12345",
  "Address: ..."), personal dates (birth, admission, discharge, death, visit) in five languages, masked SSNs,
  "SSN ending in 1234", ITINs, labeled IDs (MRN, account and routing numbers, passport, driver's license,
  member and policy IDs), VINs (check digit) and UK National Insurance numbers. The browser tools run the same
  rules, checked by one shared fixture (`tests/fixtures/rules.json`) and a cross-tool test.
- `ENTITY_TYPES` lists the 20 kinds of personal data scrubpii finds, the same list as the browser tools.
- A name the model finds in part keeps its surname or first name ("Sarah" before a line starting "Email:").
- `find(..., recall=True)` for de-identification: model finds count from 25% instead of 50%, and ones at least
  50% sure are kept even when a format check fails.
- De-identify a whole folder with one key (`scrubpii deidentify FOLDER`, `deidentify_batch`): the same value
  gets the same stand-in in every file. Writes `FOLDER.deidentified/` (same layout) and `FOLDER.key.json`.
  `scrubpii reidentify` takes the folder, or the .zip the De-Identifier page gives for a folder.
- Health-data mode (`--health`, `health={"dates": ...}`): HIPAA Safe Harbor's date, ZIP code and age rules.
  `--dates shift` moves each person's dates by one random number of days (the person is the row's patient
  column in a table, or the person a document names most), so intervals stay true and the key moves them
  back; shifted dates keep a month and day, which Safe Harbor doesn't allow. `--dates year` keeps the year
  only (Safe Harbor). Either way ZIP codes keep 3 digits (the 17 low-population areas become 000), ages over
  89 and birth dates that show them become 90+, and month-and-year dates become the year. Those are one-way.
- Social Security numbers in every common format are replaced even when the detector misses them: dashed,
  spaced, dotted, 9 digits after "SSN", masked (`XXX-XX-1234`, `***-**-1234`) and "SSN ending in 1234".
- Review from the command line: `--keep VALUE` leaves a value as it is, `--add VALUE[=TYPE]` replaces one the
  detector missed, everywhere. `--generalize COLUMN=STEP` coarsens a CSV column (one-way), and a CSV copy
  whose kept columns (age, ZIP, sex...) single people out gets a re-identification warning with the fix.
- Keys that hold a batch or shifted dates are key-file version 2, so older versions refuse them instead of
  leaving dates moved. Keys stay shared with the De-Identifier page both ways.

## 0.10.0
- De-identify and re-identify (`scrubpii.deid`, `scrubpii deidentify FILE`, `scrubpii reidentify FILE --key
  KEY`): writes a copy of a Word, Excel, PowerPoint, PDF (as text), CSV, JSON or text file where each value
  has one consistent stand-in (`PERSON_001`, or `--style realistic` for format-keeping fakes from a random
  per-file seed), plus a key encrypted with a passphrase (PBKDF2-HMAC-SHA256, 600,000 rounds, AES-256-GCM).
  Repeats the detector missed are replaced too, the round trip is checked before anything is written, and
  text files come back byte for byte. The key format is the same as the De-Identifier web page's.
  Encryption needs `pip install scrubpii[key]` (cryptography).

## 0.9.0
- Whole files (`scrubpii.files`, `scrubpii redact FILE ...`): writes a redacted copy of Word, Excel and
  PowerPoint files that keeps their formatting, covering headers, footers, footnotes, comments, text boxes,
  speaker notes, charts and tracked deletions, and removes author names from the file's properties. Names
  split across differently formatted runs are still found.
- PDFs are blacked out by redrawing each page as an image with boxes over what was found, so no hidden text
  survives under a box. Form fields and annotations are merged in and checked first. Pages with no text
  layer are reported as not checked. Needs `pip install scrubpii[files]` (pypdfium2 and Pillow).
- `--report` writes counts by type per file (never the values); `--mode token --key key.json` keeps the key.

## 0.8.0
- Recipes (`scrubpii.recipe`): apply the column recipe the privacy-tools Data Map writes (keep, drop, hash,
  mask, generalize, scrub) to CSV, JSON Lines, JSON or Parquet files, or to a pandas or Polars DataFrame
  (`apply_recipe_frame`). `scrubpii recipe run recipe.json data.csv -o safe.csv` writes the protected copy;
  `scrubpii recipe check recipe.json data.csv ...` exits 1 when a file has a column the recipe doesn't
  cover. The browser (recipe.js) gives the same output for the same recipe; shared cases in
  tests/fixtures/recipe.json.
- Re-identification risk (`scrubpii.risk`): k-anonymity and l-diversity on quasi-identifiers, and the
  generalization that brings every row into a group of k or more. Same numbers as the browser tools.
- Plug-ins in the repository: a dbt package (`integrations/dbt-scrubpii`, reads `meta.scrubpii` from
  schema.yml), pre-commit hooks (`.pre-commit-hooks.yaml`) and an Airflow example DAG.
- License: the next release moves from MIT to the PolyForm Noncommercial License 1.0.0 (free for
  noncommercial use; commercial licenses available from the author). 0.7.2 and earlier stay MIT.

## 0.7.2
- Proxy: personal data inside structured tool calls is scrubbed. A tool call's `input` object (and every
  field inside it, whatever its name), OpenAI tool-call `arguments` (kept valid JSON), tool results and
  Responses `function_call_output` are all covered; ids, types and tool names pass through unchanged.
- Proxy: a request body it can't read is refused locally and never forwarded: malformed JSON (400), a
  non-JSON body (415), a compressed body (415) or a chunked body with no length (411).
- Token mode: text that already looks like a token (a literal `<EMAIL_1>`) comes back from `restore()`
  exactly as written. New tokens skip its number, and one the key already owns becomes its own `<TEXT_n>`.

## 0.7.1
- The package's Model link points at the v5 model it actually uses.
- `scrubpii scan` now tells "checked and found nothing" apart from "couldn't check". A target that doesn't
  exist (or a bucket it can't list) exits with status 2; with `--fail`/`--fail-on`, so does a scan that checked
  no text files or skipped files over `--max-bytes` (`--allow-skipped` to accept that). Reports gain
  `files_skipped`, `files_ignored`, `errors` and `complete`, and say plainly when a scan is incomplete.
- New rules (also in the browser tools, checked by shared test fixtures): passwords, tokens and secrets written
  as `key=value` or JSON, bearer tokens, JWTs, passwords inside connection strings, PEM private keys, more API
  key formats (Anthropic, GitHub fine-grained, GitLab, npm, Hugging Face, Shopify, SendGrid, AWS STS), MAC
  addresses, social profile links, and `user=` / `name=` hints in logs.
- Fewer false alarms: `password = input.value`, version numbers like `v1.2.3.4`, and 2147483647 are left alone;
  `user:password@host` is no longer read as an email.
- `scrubpii scan` reads the words inside Word, Excel, PowerPoint and OpenDocument files, and PDFs when
  `pypdf` is installed (`pip install scrubpii[pdf]`). A password-protected or scanned document is reported
  as not checked.
- `mode="fake"` stand-ins keep the original's format (card length and dashes, phone and SSN layout, date
  format), two people never share a stand-in, "Maria" after "Maria Lopez" gets the same stand-in first name,
  and a person's email follows their stand-in in the same pattern (`mlopez@` becomes `rcarter@`).
- Adjacent address parts are joined, and secrets lose a `key=` prefix the model included.
- Names the text gives away are caught even when the model misses them: "Sarah Johnson" next to
  `sarah.johnson@...`, and every other mention of a name already found.
- Benchmarks now lead with strict coverage (items fully hidden, share of redacted characters that were
  personal data); the old touch-based F1 could score a one-character redaction as perfect.

## 0.7.0
- `scrubpii proxy`: a local privacy proxy for LLM APIs. Point `OPENAI_BASE_URL` or `ANTHROPIC_BASE_URL` at it;
  prompts are tokenized before they leave your machine and answers come back with the real values, streaming
  included (tokens split across chunks are handled). Standard library only.
- `scrubpii.scrub_logs()` / `ScrubFilter`: a logging filter that redacts messages, their arguments and tracebacks.
- `scrubpii scan`: find personal data in folders, files, `s3://` and `gs://` buckets, with HTML, Markdown or JSON
  reports that never contain the values; `--fail` / `--fail-on` for CI. Also as `scrubpii.scan.scan()`.
- `fast=True` (`--fast` on the command line) runs the rules only, no model: microseconds per line.
- Reading standard input now works line by line, so `tail -f app.log | scrubpii --fast` streams.

## 0.6.0
- New model, pii-distilbert-v5: trained on more data (NVIDIA Nemotron-PII; French, German and Italian from
  ai4privacy). It now reads five languages and catches far more lone first names and health ID numbers:
  F1 on unseen finance documents 0.80 -> 0.85, German 0.79 -> 0.98, medical records 0.91 -> 0.99.
- `SCRUBPII_MODEL` picks the model (a Hugging Face repo or a local folder).
- SSNs written with dots (123.45.6789) are now caught by the SSN rule too, as Presidio does.
- Presidio plug-in: `scrubpii.presidio.add_to(AnalyzerEngine())` adds scrubpii as a Presidio recognizer, with
  Presidio's entity names (`pip install "scrubpii[presidio]"`). `replace_ner=True` drops Presidio's spaCy names.
- US health identifiers found by rule: NPI numbers (after "NPI", with a valid check digit), Medicare
  Beneficiary Identifiers (MBI format) and DEA registration numbers (with a valid check digit), as ID_NUMBER.

## 0.5.0
- Rules in plain English: `teach("redact any ###-#####-##-RC as an RC code")`. Shapes (`#` digit, `@` letter,
  `?` letter or digit, `*` a run), examples ("codes like AB-1234"), "N digit numbers", "starting with",
  "ending with", word lists, "after ..." for nearby words, and "never redact ..." to keep values visible.
  Read offline by simple grammar, no AI model. `understand()` shows how a rule is read.
- `add_rule()` also takes a plain-English sentence; the CLI takes `--rule`, and rules files take `"say"`.

## 0.4.0
- Runs on ONNX Runtime by default: no PyTorch or transformers needed. Installs far smaller and starts much
  faster, and the model download is the 66 MB 8-bit ONNX file instead of 260 MB.
- The model loads on first use and is kept for the process, one copy per model.
- `SCRUBPII_BACKEND=torch` (with `pip install "scrubpii[torch]"`) uses the PyTorch model as before.
  `SCRUBPII_THREADS` sets how many CPU threads ONNX Runtime uses.
- Passwords stop at a comma or a closing full stop, not just at a space.
- Your own rules: `add_rule`, `add_words`, `allow`, `load_rules` and `--rules` add patterns (employee IDs,
  client names ...) without retraining, and keep chosen values visible.
- Every item now has `confidence` (high/medium/low), `source` (model, rule, model+rule, custom) and `reason`.
- `audit()` and `audit_markdown()` (also `scrubpii --audit` and `POST /audit`) explain each decision, including
  what was left visible and why. Reports hold no personal data unless `include_values=True`.
- More phone numbers: international numbers with a +country code, numbers written like `(123) 456-7890` or
  `1-800-123-4567`, and any phone-shaped number right after "phone", "call", "contact" and similar words.

## 0.3.0
- Renamed from `chad-pii` to `scrubpii` (import `scrubpii`, command `scrubpii`). `pip install chad-pii`
  still works: it installs scrubpii and keeps `import chad_pii` and the `chad-pii` command working.
- Uses the v3 model (ChadTollison/pii-distilbert-v3, 15 types) by default.

## 0.2.0 (as chad-pii)
- `find_many` and `redact_many` run the model over batches.
- `redact_json`, `redact_csv` and `redact_dataframe` for structured data, each in one batched pass.
- `Guard` keeps personal data out of LLM prompts: it scrubs to tokens, restores replies, keeps one key per
  conversation, and works as a wrapper or as LangChain runnables.
- `scrubpii serve`: a local HTTP API (FastAPI) with `/redact`, `/find` and `/restore`. Install with `scrubpii[server]`.
- The command line redacts `.csv`, `.json`, `.jsonl` and text files.
- `tokenize()` can reuse an existing key.
- A failed check (Luhn, SSN format ...) no longer drops an item the model is 95%+ sure of: hiding beats leaking.
- Card numbers that pass Luhn and well-formed SSNs (also `123 45 6789`, or 9 digits right after "SSN") are found
  by rule even when the model misses them.
- Email addresses and IPv4/IPv6 addresses are found by rule too, and dates of birth right after "born", "DOB" or
  "date of birth".
- Long text is read in 128-token windows (`SCRUBPII_WINDOW` changes it): far more found in long documents.
- Fake values for address, ID number, date of birth, username and password.

## 0.1.0 (as chad-pii)
- First release: `redact`, `find`, `tokenize`, `restore`, the `scrubpii` command, label, mask, fake and token modes.
- Luhn, IBAN and SSN checks, the area-code phone rule and API key formats.
