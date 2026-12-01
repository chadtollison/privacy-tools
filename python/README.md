# scrubpii

Find and redact personal data in text with one line of Python.

```bash
pip install scrubpii
```

```python
from scrubpii import redact

redact("Hi, I'm Sarah Johnson. Email sarah.j@example.com or call 6626341142.")
# "Hi, I'm [PERSON]. Email [EMAIL] or call [PHONE]."
```

It finds **names, addresses, emails, phone numbers, Social Security numbers,
card numbers, IBANs, passports, driver's licenses, ID numbers, dates of birth,
usernames, passwords, IP addresses and API keys**, in English, Spanish, French, German and Italian. A
fine-tuned DistilBERT model
([ChadTollison/pii-distilbert-v5](https://huggingface.co/ChadTollison/pii-distilbert-v5))
does the finding, and rules double-check it: card numbers must pass Luhn,
IBANs their bank checksum, SSNs the SSA format. The rules also catch what the
model misses: Luhn-valid card numbers, SSNs, emails, IP addresses, US phone
numbers with a real area code, valid IBANs, well-known API key formats and
dates right after "born" or "DOB".

## How it compares

Strict F1 on public test data: an item counts only when every one of its
characters is hidden (spaces between words aside), and redacting text that
isn't personal data costs precision. Same texts and CPU for every system; full results, per-type numbers
and the Presidio setups are in
[benchmarks/compare.md](https://github.com/chadtollison/privacy-tools/blob/main/benchmarks/compare.md).

| Dataset | scrubpii | Microsoft Presidio (best setup) | spaCy |
|---|---:|---:|---:|
| ai4privacy, English | **0.99** | 0.76 | 0.62 |
| ai4privacy, Spanish | **0.98** | 0.79 | 0.35 |
| ai4privacy, French | **0.99** | 0.74 | 0.36 |
| ai4privacy, German | **0.97** | 0.74 | 0.31 |
| ai4privacy, Italian | **0.98** | 0.79 | 0.33 |
| Gretel PII, English | **0.99** | 0.77 | 0.24 |
| Gretel finance (never trained on) | **0.81** | 0.48 | 0.43 |
| Medical records | **0.99** | 0.74 | 0.45 |
| Support tickets, emails, transcripts | **0.98** | 0.75 | 0.55 |
| Logs and config files | **0.97** | 0.65 | 0.29 |

Presidio's column is the better of its English default and each language's own
setup. The model trained on separate train splits of ai4privacy, Gretel PII and
NVIDIA's Nemotron-PII (CC BY 4.0; the last three rows are its test split), so
those rows measure held-out data from familiar sources. The finance set comes
from a dataset it never saw, and is the fairest guide to new kinds of text.

Install and speed ([benchmarks/speed.md](https://github.com/chadtollison/privacy-tools/blob/main/benchmarks/speed.md)):

| | scrubpii | Microsoft Presidio |
|---|---:|---:|
| Install size, with model | **288 MB** | 815 MB |
| Start-up (new process, first answer) | **0.6 s** | 1.5 s |
| Short texts (ai4privacy, English) | **4 ms** | 6 ms |
| Long documents (finance) | 52 ms | 53 ms |
| One 200,000-character document ([long-docs.md](https://github.com/chadtollison/privacy-tools/blob/main/benchmarks/long-docs.md)) | **5.1 s** | 17.1 s |

It runs on ONNX Runtime, so there is no PyTorch to install. The 8-bit model
(about 66 MB) downloads on first use and is cached, so after that it starts in
under a second and works offline. Nothing is sent anywhere. If you already
use PyTorch, `pip install "scrubpii[torch]"` and set `SCRUBPII_BACKEND=torch`.

Try it in your browser first: [chadtollison.github.io/privacy-tools/pii/](https://chadtollison.github.io/privacy-tools/pii/)


## Privacy tools built on scrubpii

Free tools that use scrubpii: [chadtollison.github.io/privacy-tools](https://chadtollison.github.io/privacy-tools/).

```bash
scrubpii proxy --upstream https://api.openai.com      # then OPENAI_BASE_URL=http://127.0.0.1:8787/v1
scrubpii scan ./exports s3://bucket/logs --report pii-report.html   # text, Office docs, PDFs (with scrubpii[pdf])
tail -f app.log | scrubpii --fast                      # rules only, streams line by line
```

```python
import logging, scrubpii
logging.basicConfig(level=logging.INFO)
scrubpii.scrub_logs()          # every log line is scrubbed before it is written
```

## Ways to redact

```python
text = "Call Sarah Johnson at 662-634-1142."

redact(text)                # Call [PERSON] at [PHONE].
redact(text, mode="mask")   # Call █████████████ at ████████████.
redact(text, mode="fake")   # Call Avery Brooks at (202) 555-0117.
```

Fake values are harmless on purpose: phones use the 555-01xx range reserved
for fiction, cards are public test numbers, IPs come from the documentation
range, and SSNs start with 9, which is never issued.

### Reversible tokens

```python
from scrubpii import tokenize, restore

safe, key = tokenize(text)
# safe == "Call <PERSON_1> at <PHONE_1>."
# key  == {"<PERSON_1>": "Sarah Johnson", "<PHONE_1>": "662-634-1142"}

restore(safe, key)          # back to the original
```

Handy for sending text to another service (an LLM, a ticketing tool) and
putting the real values back in its reply.

### Just find

```python
from scrubpii import find

for e in find(text):
    print(e.type, e.text, e.score, e.confidence, e.source, e.reason)
# PERSON Sarah Johnson 0.97 high model "model 97% sure"
# EMAIL sarah.j@example.com 1.0 high model+rule "model found it, rule confirmed: email address format"
```

`min_score` (default 0.5) sets how sure the model must be. Items caught or
confirmed by a rule are always returned. Every item says how it was found
(`source`: model, rule, model+rule or custom) and why (`reason`).

## Your own rules

Say it in plain English. No regex, no retraining, no AI service: scrubpii
reads the sentence itself, offline.

```python
import scrubpii

scrubpii.teach("redact any ###-#####-##-RC as an RC code")
scrubpii.redact("Ref 123-45678-90-RC is late")
# "Ref [RC_CODE] is late"
```

In a shape, `#` is a digit, `@` a letter, `?` a letter or digit and `*` any
letters or digits. Everything else is matched as written, in any case. More
things it understands:

```python
scrubpii.teach(
    "hide codes like AB-1234 as order number",              # an example: digits vary, the rest stays
    'redact 8 digit numbers after "member" as member id',   # only right after these words
    "redact 6 to 8 digit numbers near account or acct as account",
    "redact anything starting with EMP- as employee id",
    "redact Globex, Initech and Umbrella as client",        # exact words or names
    "never redact support@acme.com",                        # keep these visible
    "never redact emails at acme.com",
)
scrubpii.understand("redact any ###-#####-##-RC as an RC code")
# 'Redact 3 digits, then "-", then 5 digits, then "-", then 2 digits, then "-RC", labeled [RC_CODE]'
```

On the command line: `scrubpii --rule "redact any ###-#####-##-RC as an RC code" --file notes.txt`.
The [online demo](https://chadtollison.github.io/privacy-tools/pii/) takes the same rules.

### Rules with regular expressions

If you know regular expressions, add patterns directly:

```python
import scrubpii

scrubpii.add_rule("EMPLOYEE_ID", r"\bEMP-\d{6}\b")
scrubpii.add_rule("MEMBER_ID", r"\b\d{8}\b", context=["member", "acct"])   # only after these words
scrubpii.add_words("CLIENT", ["Globex", "Initech"])                         # exact names, any case
scrubpii.allow("support@acme.com")                                          # never redact this

scrubpii.redact("EMP-004211 called Globex, member no. 12345678, cc support@acme.com")
# "[EMPLOYEE_ID] called [CLIENT], member no. [MEMBER_ID], cc support@acme.com"
```

Your rules win where they overlap the model, and work in every mode, in
`tokenize`, `Guard`, JSON/CSV and the command line. `add_rule` also takes
`group=` (redact one regex group) and `check=` (a function that must return
True). Keep rules in a JSON file and load them with `scrubpii.load_rules("rules.json")`
or `scrubpii --rules rules.json`:

```json
{"rules": [{"type": "EMPLOYEE_ID", "pattern": "\\bEMP-\\d{6}\\b"},
           {"type": "MEMBER_ID", "pattern": "\\b\\d{8}\\b", "context": ["member"]}],
 "words": {"CLIENT": ["Globex", "Initech"]},
 "allow": ["support@acme.com"],
 "say": ["redact any ###-#####-##-RC as an RC code"]}
```

## Audit report

For reviews and compliance logs, `audit()` redacts and explains every
decision: what was hidden, how sure it was, what found it and why, plus what
it looked at and left visible (too unsure, failed a checksum, on your allow
list). The report holds no personal data unless you ask for it: values show as
previews like `S***********n` and the input is identified by its SHA-256 hash.

```python
from scrubpii import audit, audit_markdown

report = audit(text)                 # a dict, ready to json.dump into a log
print(report["redacted"], report["counts"])
print(audit_markdown(report))        # a readable table
```

```bash
scrubpii --audit --file letter.txt                    # JSON
scrubpii --audit --audit-format md --file letter.txt  # Markdown
```

The HTTP API has `POST /audit` too.

## Whole files: Word, Excel, PowerPoint and PDF

```bash
pip install "scrubpii[files]"          # PDF support; Word, Excel and PowerPoint need nothing extra
pip install "scrubpii[files,ocr]"      # also read scanned PDF pages (OCR, runs on your machine)
scrubpii redact contract.docx          # writes contract.redacted.docx next to it
scrubpii redact statements/*.pdf deck.pptx -o safe/ --report found.json
```

```python
from scrubpii.files import redact_file

rep = redact_file("contract.docx", "contract-safe.docx", mode="label")
rep.found        # {"PERSON": 4, "EMAIL": 2, "PHONE": 1}
rep.notes        # anything you should know, e.g. pages it couldn't read
```

- **Word, Excel and PowerPoint** copies keep their layout and formatting; only the words change. Headers,
  footers, footnotes, comments, text boxes, speaker notes, charts and tracked deletions are redacted too,
  and the author names in the file's properties are removed. A name split across differently formatted
  runs is still found. In Excel, phone numbers, SSNs, account and ID numbers and birth dates stored as
  numbers (not text) are caught too: each number cell is read the way Excel shows it (`000-00-0000` puts an
  SSN's dashes and leading zero back, a date format turns 33604 into 1992-01-01) with its column header or
  the label beside it, and a cell that holds personal data becomes a text cell holding the stand-in. A bare
  10-digit number counts as a phone number only under a phone-like header or format, so order numbers and
  amounts stay. Formula cells are left alone.
- **PDF** copies are blacked out the strict way: every page is redrawn as an image with black boxes over
  what was found, so nothing hidden can be copied out from under a box. Form fields and annotations are
  checked as well. The copy has no selectable text. A scanned page (no text layer) is read with OCR when
  `scrubpii[ocr]` is installed ([RapidOCR](https://github.com/RapidAI/RapidOCR), Apache-2.0, models
  included, nothing uploaded) and boxes go over each word that holds personal data; check those pages by eye,
  since OCR can misread a word. Without OCR (or with `--no-ocr`) such a page is reported as not checked
  rather than passed as clean.
- The report never holds the values themselves. The original file is never changed.

## De-identify a file, re-identify it later

```bash
pip install "scrubpii[key,files]"      # key: encryption (cryptography); files: reading PDFs (add ocr for scans)
scrubpii deidentify visits.csv --new-passphrase   # visits.deidentified.csv + visits.key.json
scrubpii deidentify letter.docx --style realistic --passphrase-env DEID_PASS
scrubpii reidentify visits.deidentified.csv --key visits.key.json   # visits.reidentified.csv

scrubpii deidentify clinic/ --health --new-passphrase   # clinic.deidentified/ + clinic.key.json, one key
scrubpii deidentify labs.csv --health --dates year --keep "Northside Clinic" --add "MRN-55102938=ID_NUMBER"
scrubpii reidentify clinic.deidentified/ --key clinic.key.json      # clinic.reidentified/
```

```python
from scrubpii.deid import deidentify_file, reidentify_file

rep = deidentify_file("visits.csv", passphrase=pw)        # rep.output, rep.key_path, rep.found
back = reidentify_file(rep.output, rep.key_path, pw)
back.original    # True: byte for byte the original file
```

- The same value gets the same stand-in everywhere (`PERSON_001`, `EMAIL_002`, numbered in order of
  appearance), so the copy still works for counts and joins. Two different values never share a stand-in,
  and no stand-in is one that already appears in the file. `--style realistic` uses fake values in the
  same format instead, from a random seed made for each file.
- Every other place a found value appears is replaced too, even where the detector missed it.
- Before anything is written, the values are put back into the new copy and compared with the original;
  if they don't match, nothing is written.
- The key is encrypted with your passphrase (PBKDF2-HMAC-SHA256 with 600,000 rounds, then AES-256-GCM).
  It has the same format as the key from the [De-Identifier](https://chadtollison.github.io/privacy-tools/de-identify/)
  web page, so either one opens the other's keys. An edited copy still re-identifies; edits are kept.
- Word, Excel and PowerPoint copies keep their layout, and the author names in the file's properties are
  removed (the key puts them back). A PDF's text comes back as a .txt file.
- A folder gets one key: the same person has the same stand-in in every file.
- Social Security numbers are replaced in every common format even where the detector misses them
  (dashed, spaced, dotted, 9 digits after "SSN", masked `XXX-XX-1234`, "SSN ending in 1234").
- `--health` applies HIPAA Safe Harbor's date, ZIP and age rules. `--dates shift` (the default) moves each
  person's dates by one random number of days from a secret in the key, so intervals stay true and
  `reidentify` moves them back; shifted dates keep a month and day, which Safe Harbor doesn't allow.
  `--dates year` keeps only the year. ZIP codes keep 3 digits (000 for the 17 small areas HHS lists), and
  ages over 89 become 90+. Those cuts are one-way: the key can't undo them.
- `--keep` and `--add` are the review: leave a value as it is, or replace one the detector missed. For a
  CSV, the copy is checked for columns that still single people out (age + sex + ZIP) and the fix is
  printed as `--generalize COLUMN=STEP`.
- This is pseudonymization: while the key exists, the copy is still personal data under the GDPR, and a
  detector can't certify HIPAA de-identification. For a one-way copy, use `scrubpii redact --mode fake`.

## Many texts, JSON, CSV and pandas

Each of these batches the work, so it's much faster than a loop:

```python
from scrubpii import redact_many, redact_json, redact_csv, redact_dataframe

redact_many(["Call Sarah at 6626341142", "Email raj@example.com"])

redact_json({"user": {"name": "Sarah Johnson", "email": "sarah.j@example.com", "age": 41}})
# {"user": {"name": "[PERSON]", "email": "[EMAIL]", "age": 41}}

redact_csv(open("customers.csv").read(), columns=["name", "email", "notes"])

safe_df = redact_dataframe(df, mode="fake")        # pip install "scrubpii[pandas]"
```

On Apache Spark (`pip install "scrubpii[spark]"` on the driver and every executor):

```python
from scrubpii.spark import redact_columns, apply_recipe

safe = redact_columns(df, ["notes", "email"])                  # model + rules, schema unchanged
safe = redact_columns(df, fast=True, mode="mask")              # rules only, every string column
safe = apply_recipe(df, recipe, salt=os.environ["SCRUBPII_SALT"])  # a Data Map recipe, same output as below
```

Both run with `mapInPandas`, so each Python worker loads the model once and reads a batch of rows per
call. `label`, `mask` and `fake` give the same output for a value in every partition; `token` isn't
offered on Spark because its key would be split across workers. To keep a cluster offline, copy the model
folder to each node and pass `model="/path/to/pii-distilbert-v5"`.

## Recipes: protect whole datasets, the same way everywhere

The [Data Map](https://chadtollison.github.io/privacy-tools/data-map/) reads a CSV, Parquet file or
SQLite database in your browser, decides what each column holds, and saves the actions as a recipe
(`scrubpii_recipe.json`: column names and actions, never values). Run it on the full file, in CI or in
a pipeline:

```bash
export SCRUBPII_SALT=...                                   # the hashing secret; keep it out of git
scrubpii recipe run scrubpii_recipe.json customers.csv -o customers_safe.csv
scrubpii recipe check scrubpii_recipe.json exports/*.csv   # exit 1 if a new column isn't in the recipe
```

```python
from scrubpii.recipe import apply_recipe_frame
safe = apply_recipe_frame(df, recipe, salt=os.environ["SCRUBPII_SALT"])   # pandas or Polars
```

Actions: `keep`, `drop`, `hash` (salted SHA-256 of the trimmed value, so joins still work; exact by
default, so `AbC123` and `abc123` stay two IDs; add `"normalize": "lower"` for a column whose case means
nothing, which the Data Map sets for emails), `mask` (last 4 digits, email
domain), `generalize` (ZIP to 3 digits, dates to month, year or decade, numbers to bands) and `scrub`
(personal data inside text becomes `[TYPE]`). The browser, this package and the dbt package give the
same output for the same recipe.

Re-identification risk (k-anonymity and l-diversity) is in `scrubpii.risk`:

```python
from scrubpii.risk import assess, suggest, table_from_dataframe
t = table_from_dataframe(df)
assess(t, ["zip", "birth_date", "gender"], k=5)["atRisk"]    # rows in groups smaller than 5
suggest(t, ["zip", "birth_date", "gender"], k=5)["steps"]   # e.g. {"zip": "zip3", "birth_date": "year"}
```

**Plug-ins** (in the [repository](https://github.com/chadtollison/privacy-tools/tree/main/integrations)):
a dbt package that builds the safe SELECT from `meta.scrubpii` in schema.yml
(`{{ scrubpii.safe_select(ref('customers')) }}`, tested on DuckDB), pre-commit hooks
(`id: scrubpii`, `id: scrubpii-recipe-check`) and an Airflow example DAG.

## Already using Presidio?

Add scrubpii to your Presidio setup in two lines. Results keep Presidio's
entity names, so its anonymizer and the rest of your pipeline keep working.

```python
from presidio_analyzer import AnalyzerEngine
from scrubpii.presidio import add_to          # pip install "scrubpii[presidio]"

analyzer = add_to(AnalyzerEngine(), replace_ner=True)   # scrubpii finds names instead of spaCy
results = analyzer.analyze(text, language="en")
```

`replace_ner=True` removes Presidio's spaCy name finder, the source of most
of its false alarms; leave it out to run both. In our benchmark the plug-in
lifts Presidio's strict F1 from 0.76 to 0.96 on ai4privacy English and from
0.74 to 0.85 on medical records. scrubpii on its own still scores higher, because
Presidio's other recognizers add false alarms.

## Keep personal data out of LLM prompts

```python
from scrubpii import Guard

guard = Guard()
safe = guard.scrub("Write to Sarah Johnson (sarah.j@example.com) about her refund")
# "Write to <PERSON_1> (<EMAIL_1>) about her refund"   <- this is all the LLM sees
reply = call_your_llm(safe)                            # "Dear <PERSON_1>, ..."
guard.restore(reply)                                   # "Dear Sarah Johnson, ..."

ask = guard.wrap(call_your_llm)                        # or wrap the call once
```

The guard keeps one key for the whole conversation, so the same person stays
`<PERSON_1>` in every turn. With LangChain:
`scrub, restore = guard.langchain()` then `chain = scrub | prompt | llm | parser | restore`.

## HTTP API

```bash
pip install "scrubpii[server]"
scrubpii serve --port 8000
curl -X POST localhost:8000/redact -H 'content-type: application/json' \
     -d '{"text": "Call Sarah at 6626341142", "mode": "token"}'
```

Endpoints: `POST /redact`, `POST /find`, `POST /restore`, `GET /health`, with
interactive docs at `/docs`. It runs on your machine, so nothing is sent anywhere.

## Command line

```bash
scrubpii "Call Sarah at 662-634-1142"
cat notes.txt | scrubpii --mode mask > notes-redacted.txt
scrubpii --find "My SSN is 123-45-6789"
scrubpii --audit --audit-format md "Call Sarah at 662-634-1142"
scrubpii --rules my_rules.json --file notes.txt
scrubpii --file customers.csv --columns name,email -o customers-safe.csv   # also .json, .jsonl, .txt
scrubpii redact report.docx slides.pptx scan.pdf -o safe/                 # whole files (see above)
```

## Offline use

After the first run the model is cached, and nothing is ever sent anywhere.
To be sure no network call is attempted, set `HF_HUB_OFFLINE=1`.

## Limits

This is a research model. It can miss things or flag things by mistake, so
please don't rely on it alone for compliance work.

## License

Free for personal, research, educational and other noncommercial use under the
[PolyForm Noncommercial License 1.0.0](https://github.com/chadtollison/privacy-tools/blob/main/LICENSE).
Commercial licenses are available from the author, Michael Chad Tollison
([@chadtollison](https://github.com/chadtollison)). Versions released before this change
(scrubpii 0.7.2 and earlier, chad-pii 0.3.0 and earlier) stay under the MIT license they shipped with.
