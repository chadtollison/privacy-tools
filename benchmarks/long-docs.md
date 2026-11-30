# Speed on long documents

Synthetic finance letters built by `training/long_docs.py` (fixed seed, no download), with every name, email, phone, card, IBAN, SSN, account number and address marked. Median of 3 runs after a warm-up, one process, CPU only (4 cores), run on 2026-11-30. Each cell is milliseconds for the whole document, then the share of marked items fully hidden (every character redacted). scrubpii runs the model plus the rules (`find(text)`); Presidio runs its default English setup with spaCy `en_core_web_lg`.

| Characters | Items | scrubpii 0.11.0 | scrubpii 0.12.0 | Microsoft Presidio 2.2 (English default, spaCy lg) |
|---:|---:|---:|---:|---:|
| 2,016 | 36 | 69 ms (100.0%) | 66 ms (100.0%) | 75 ms (88.9%) |
| 10,111 | 171 | 650 ms (100.0%) | 280 ms (100.0%) | 333 ms (91.8%) |
| 50,090 | 853 | 11,820 ms (99.2%) | 1,512 ms (99.2%) | 2,247 ms (91.1%) |
| 200,054 | 3,424 | 193,473 ms (99.4%) | 5,102 ms (99.3%) | 17,063 ms (91.0%) |

0.11.0 slowed down faster than the text grew: reading the tokenizer's offsets and word ids once per token rebuilt the whole list each time, so the cost grew with the square of the length. 0.12.0 reads them once per text, and looks up where an email or phone match starts instead of rescanning the text for each find. The speed-up finds exactly the same items as the code before it (compared find by find on these four documents, and checked by the quality gate on the ten public test sets). The 0.1-point gap on the largest document is between the published 0.11.0 and the code just before this change, not from the speed-up.

Reproduce: `python training/long_docs.py --system scrubpii --system presidio --out benchmarks/long-docs` (add `--system "scrubpii 0.11.0=/path/to/old/venv/bin/python"` to time another install).
