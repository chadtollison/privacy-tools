---
language: [en, es, fr, de, it]
license: other
license_name: polyform-noncommercial-1.0.0
license_link: https://github.com/chadtollison/privacy-tools/blob/main/LICENSE
library_name: transformers
pipeline_tag: token-classification
tags: [pii, redaction, privacy, ner, distilbert, onnx]
datasets:
  - ai4privacy/open-pii-masking-500k-ai4privacy
  - gretelai/gretel-pii-masking-en-v1
  - nvidia/Nemotron-PII
---

# pii-distilbert-v5

A DistilBERT (cased, 66M parameters) token classifier that finds 15 kinds of personal data in English, Spanish,
French, German and Italian text: names, addresses, emails, phone numbers, SSNs, card numbers, IBANs, passports,
driver's licenses, ID numbers (including medical record and health plan numbers), dates of birth, usernames,
passwords, IP addresses and API keys (BIO labels). An 8-bit ONNX copy is in `onnx/model_quantized.onnx` (66 MB).

The easiest way to use it is the [scrubpii](https://pypi.org/project/scrubpii/) package. It runs the 8-bit copy
with ONNX Runtime (no PyTorch), adds checksum rules (Luhn, IBAN, SSN, NPI, DEA), reads long text in short windows,
and lets you add your own rules in plain English:

```python
pip install scrubpii
from scrubpii import redact
redact("Email sarah.j@example.com or call 415-555-0198")   # 'Email [EMAIL] or call [PHONE]'
```

Try it in the browser (nothing leaves the page): https://chadtollison.github.io/privacy-tools/pii/

## Head-to-head (strict F1, scrubpii package with this model, 8-bit)

| Dataset (held-out texts) | scrubpii v5 | Microsoft Presidio (best setup) | spaCy |
|---|---:|---:|---:|
| ai4privacy, English | 0.99 | 0.76 | 0.62 |
| ai4privacy, Spanish | 0.98 | 0.79 | 0.35 |
| ai4privacy, French | 0.99 | 0.74 | 0.36 |
| ai4privacy, German | 0.97 | 0.75 | 0.31 |
| ai4privacy, Italian | 0.98 | 0.79 | 0.33 |
| Gretel PII, English | 0.99 | 0.78 | 0.24 |
| Gretel finance, English (never trained on) | 0.82 | 0.48 | 0.44 |
| Nemotron-PII medical records (test split) | 0.99 | 0.74 | 0.45 |
| Nemotron-PII tickets, emails, transcripts (test split) | 0.99 | 0.75 | 0.55 |
| Nemotron-PII logs and config files (test split) | 0.97 | 0.66 | 0.30 |

Strict F1 here combines "at least 90% covered" (share of marked items with at least 90% of their characters redacted; these numbers predate the exact "fully hidden" measure) and
character precision (share of redacted characters that were marked personal data). Presidio's column is the
better of its English default and each language's own setup. v5 trained on the train splits of ai4privacy,
Gretel PII and Nemotron-PII, so those scores are on separate test splits of the same sources; the Gretel finance
set is from a dataset it never saw. Full results by type:
[benchmarks/compare.md](https://github.com/chadtollison/privacy-tools/blob/main/benchmarks/compare.md).

## Training data

- [ai4privacy/open-pii-masking-500k-ai4privacy](https://huggingface.co/datasets/ai4privacy/open-pii-masking-500k-ai4privacy), CC BY 4.0, by Ai4Privacy (English, Spanish, French, German and Italian rows)
- [gretelai/gretel-pii-masking-en-v1](https://huggingface.co/datasets/gretelai/gretel-pii-masking-en-v1), Apache 2.0
- [nvidia/Nemotron-PII](https://huggingface.co/datasets/nvidia/Nemotron-PII), CC BY 4.0, by NVIDIA (train split)
- Generated sentences ([training/retrain_pii.py](https://github.com/chadtollison/privacy-tools/blob/main/training/retrain_pii.py))

Fine-tuned from ChadTollison/pii-distilbert-v3 on about 114,000 texts (15% of them long documents made by joining
short ones) on a free CPU runner. Code: [training/train_v3.py](https://github.com/chadtollison/privacy-tools/blob/main/training/train_v3.py)
and [.github/workflows/pii-v5.yml](https://github.com/chadtollison/privacy-tools/blob/main/.github/workflows/train-v5.yml).

## Limits

The training data is synthetic, so real-world recall will be lower than these benchmarks; always review
redactions for high-stakes use. Read long documents in short windows (the package does this).

## License

Free for personal, research, educational and other noncommercial use under the
[PolyForm Noncommercial License 1.0.0](https://github.com/chadtollison/privacy-tools/blob/main/LICENSE).
Commercial licenses are available from the author, Michael Chad Tollison
([@chadtollison](https://github.com/chadtollison)). Model files published before this change stay under the Apache 2.0 license they were released with.

Built on [distilbert-base-cased](https://huggingface.co/distilbert/distilbert-base-cased) (Apache 2.0, Hugging Face). The training data above keeps its own license, and CC BY 4.0 data is credited to its authors as listed.
