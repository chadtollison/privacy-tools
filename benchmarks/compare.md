# scrubpii vs Microsoft Presidio vs spaCy

Run on 2026-11-29 on a GitHub Actions runner (CPU only), scorer `training/compare.py` at commit `2abc3cb`. Up to 1000 texts per dataset (half that for the four non-English sets).

**How to read this.** The headline is strict: **Fully hidden** is the share of marked personal-data items with every character redacted (spaces between words aside), **Char precision** is the share of redacted characters that were marked personal data, and **Strict F1** combines the two. **Exposed** counts the marked characters left showing. **90%+ covered** is the looser measure earlier reports led with: an item counts once at least 90% of its characters are redacted, so 16 of an email's 17 characters passes. **Caught** and **Touch F1** count a find that touches an item by even one character, so a detector that marks one letter of every email would score 1.0 there; they are shown only for comparison with older reports. Names given to items don't matter, only whether the text would be safe to share.

## Summary (strict F1)

| Dataset | scrubpii | Microsoft Presidio (English setup) | Microsoft Presidio (each language's own setup) | Presidio + scrubpii plug-in | spaCy (en_core_web_lg) |
|---|---:|---:|---:|---:|---:|
| ai4privacy (English) | **0.987** | 0.758 | 0.736 | 0.963 | 0.619 |
| ai4privacy (Spanish) | **0.984** | 0.476 | 0.786 | 0.944 | 0.347 |
| ai4privacy (French) | **0.986** | 0.549 | 0.739 | 0.956 | 0.357 |
| ai4privacy (German) | **0.971** | 0.466 | 0.745 | 0.935 | 0.310 |
| ai4privacy (Italian) | **0.982** | 0.478 | 0.785 | 0.933 | 0.328 |
| Gretel PII (English) | **0.989** | 0.773 | 0.773 | 0.930 | 0.240 |
| Gretel finance (English, never trained on) | **0.814** | 0.478 | 0.471 | 0.565 | 0.432 |
| Medical records (Nemotron-PII test split) | **0.988** | 0.736 | 0.735 | 0.850 | 0.448 |
| Support tickets, emails, transcripts (Nemotron-PII test split) | **0.985** | 0.749 | 0.748 | 0.868 | 0.545 |
| Logs and config files (Nemotron-PII test split) | **0.967** | 0.653 | 0.652 | 0.878 | 0.294 |

## ai4privacy (English)

| System | Fully hidden | Char precision | Strict F1 | Exposed chars | 90%+ covered | Caught (any touch) | Touch F1 | ms/text |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| scrubpii | 97.9% | 99.5% | **0.987** | 146 (0.7%) | 98.0% | 98.2% | 0.988 | 12 |
| Microsoft Presidio (English setup) | 66.3% | 88.5% | 0.758 | 5,496 (27.5%) | 66.8% | 74.0% | 0.814 | 9 |
| Microsoft Presidio (each language's own setup) | 63.2% | 88.0% | 0.736 | 6,847 (34.2%) | 63.3% | 69.2% | 0.783 | 9 |
| Presidio + scrubpii plug-in | 98.2% | 94.5% | 0.963 | 100 (0.5%) | 98.2% | 98.5% | 0.966 | 27 |
| spaCy (en_core_web_lg) | 45.6% | 96.3% | 0.619 | 10,091 (50.4%) | 46.2% | 51.7% | 0.676 | 8 |

Fully hidden by type, with items not fully hidden and characters left showing:

| Type | Items | scrubpii | Microsoft Presidio (English setup) | Microsoft Presidio (each language's own setup) | Presidio + scrubpii plug-in | spaCy (en_core_web_lg) |
|---|---:|---:|---:|---:|---:|---:|
| ADDRESS | 319 | 91% (28 missed, 94 chars) | 43% (183 missed, 1,683 chars) | 28% (230 missed, 3,007 chars) | 91% (28 missed, 94 chars) | 38% (198 missed, 1,877 chars) |
| CREDIT_CARD | 13 | 92% (1 missed, 16 chars) | 62% (5 missed, 95 chars) | 62% (5 missed, 95 chars) | 100% (0 missed, 0 chars) | 0% (13 missed, 223 chars) |
| DRIVER_LICENSE | 12 | 100% (0 missed, 0 chars) | 50% (6 missed, 63 chars) | 50% (6 missed, 63 chars) | 100% (0 missed, 0 chars) | 17% (10 missed, 118 chars) |
| EMAIL | 123 | 100% (0 missed, 0 chars) | 100% (0 missed, 0 chars) | 100% (0 missed, 0 chars) | 100% (0 missed, 0 chars) | 0% (123 missed, 1,896 chars) |
| ID_NUMBER | 109 | 99% (1 missed, 11 chars) | 50% (55 missed, 533 chars) | 50% (55 missed, 533 chars) | 100% (0 missed, 0 chars) | 4% (105 missed, 1,074 chars) |
| PASSPORT | 24 | 96% (1 missed, 9 chars) | 100% (0 missed, 0 chars) | 100% (0 missed, 0 chars) | 100% (0 missed, 0 chars) | 4% (23 missed, 207 chars) |
| PERSON | 848 | 100% (2 missed, 6 chars) | 75% (215 missed, 2,068 chars) | 74% (218 missed, 2,095 chars) | 100% (2 missed, 6 chars) | 73% (230 missed, 2,216 chars) |
| PHONE | 171 | 100% (0 missed, 0 chars) | 48% (88 missed, 1,054 chars) | 48% (88 missed, 1,054 chars) | 100% (0 missed, 0 chars) | 1% (170 missed, 2,294 chars) |
| SSN | 18 | 94% (1 missed, 10 chars) | 100% (0 missed, 0 chars) | 100% (0 missed, 0 chars) | 100% (0 missed, 0 chars) | 0% (18 missed, 186 chars) |

## ai4privacy (Spanish)

| System | Fully hidden | Char precision | Strict F1 | Exposed chars | 90%+ covered | Caught (any touch) | Touch F1 | ms/text |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| scrubpii | 97.2% | 99.5% | **0.984** | 96 (0.9%) | 97.3% | 97.6% | 0.986 | 18 |
| Microsoft Presidio (English setup) | 51.3% | 44.4% | 0.476 | 4,325 (42.7%) | 51.5% | 60.8% | 0.629 | 9 |
| Microsoft Presidio (each language's own setup) | 66.5% | 96.2% | 0.786 | 2,147 (21.2%) | 67.6% | 75.2% | 0.848 | 8 |
| Presidio + scrubpii plug-in | 97.7% | 91.3% | 0.944 | 48 (0.5%) | 97.8% | 98.1% | 0.947 | 33 |
| spaCy (en_core_web_lg) | 34.1% | 35.4% | 0.347 | 6,337 (62.6%) | 34.1% | 41.3% | 0.461 | 8 |

Fully hidden by type, with items not fully hidden and characters left showing:

| Type | Items | scrubpii | Microsoft Presidio (English setup) | Microsoft Presidio (each language's own setup) | Presidio + scrubpii plug-in | spaCy (en_core_web_lg) |
|---|---:|---:|---:|---:|---:|---:|
| ADDRESS | 169 | 90% (16 missed, 44 chars) | 17% (140 missed, 1,798 chars) | 56% (75 missed, 361 chars) | 90% (16 missed, 44 chars) | 16% (142 missed, 1,872 chars) |
| CREDIT_CARD | 14 | 100% (0 missed, 0 chars) | 64% (5 missed, 92 chars) | 50% (7 missed, 122 chars) | 100% (0 missed, 0 chars) | 14% (12 missed, 200 chars) |
| DRIVER_LICENSE | 11 | 100% (0 missed, 0 chars) | 46% (6 missed, 60 chars) | 46% (6 missed, 60 chars) | 100% (0 missed, 0 chars) | 18% (9 missed, 87 chars) |
| EMAIL | 58 | 100% (0 missed, 0 chars) | 98% (1 missed, 1 chars) | 98% (1 missed, 7 chars) | 100% (0 missed, 0 chars) | 10% (52 missed, 852 chars) |
| ID_NUMBER | 56 | 100% (0 missed, 0 chars) | 70% (17 missed, 170 chars) | 43% (32 missed, 313 chars) | 100% (0 missed, 0 chars) | 25% (42 missed, 411 chars) |
| PASSPORT | 26 | 100% (0 missed, 0 chars) | 65% (9 missed, 81 chars) | 81% (5 missed, 45 chars) | 100% (0 missed, 0 chars) | 38% (16 missed, 144 chars) |
| PERSON | 365 | 100% (2 missed, 4 chars) | 55% (164 missed, 1,637 chars) | 77% (85 missed, 659 chars) | 100% (2 missed, 4 chars) | 53% (170 missed, 1,762 chars) |
| PHONE | 79 | 100% (0 missed, 0 chars) | 46% (43 missed, 486 chars) | 32% (54 missed, 580 chars) | 100% (0 missed, 0 chars) | 13% (69 missed, 913 chars) |
| SSN | 12 | 67% (4 missed, 48 chars) | 100% (0 missed, 0 chars) | 100% (0 missed, 0 chars) | 100% (0 missed, 0 chars) | 25% (9 missed, 96 chars) |

## ai4privacy (French)

| System | Fully hidden | Char precision | Strict F1 | Exposed chars | 90%+ covered | Caught (any touch) | Touch F1 | ms/text |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| scrubpii | 97.5% | 99.7% | **0.986** | 149 (1.5%) | 97.5% | 97.9% | 0.988 | 19 |
| Microsoft Presidio (English setup) | 57.6% | 52.4% | 0.549 | 3,564 (36.6%) | 57.7% | 65.8% | 0.690 | 10 |
| Microsoft Presidio (each language's own setup) | 60.4% | 94.9% | 0.739 | 3,123 (32.1%) | 60.6% | 71.5% | 0.825 | 10 |
| Presidio + scrubpii plug-in | 98.4% | 92.9% | 0.956 | 52 (0.5%) | 98.4% | 98.8% | 0.960 | 34 |
| spaCy (en_core_web_lg) | 33.4% | 38.4% | 0.357 | 6,397 (65.7%) | 33.4% | 37.9% | 0.457 | 8 |

Fully hidden by type, with items not fully hidden and characters left showing:

| Type | Items | scrubpii | Microsoft Presidio (English setup) | Microsoft Presidio (each language's own setup) | Presidio + scrubpii plug-in | spaCy (en_core_web_lg) |
|---|---:|---:|---:|---:|---:|---:|
| ADDRESS | 111 | 92% (9 missed, 38 chars) | 15% (94 missed, 1,104 chars) | 54% (51 missed, 463 chars) | 92% (9 missed, 38 chars) | 14% (95 missed, 1,165 chars) |
| CREDIT_CARD | 18 | 94% (1 missed, 14 chars) | 89% (2 missed, 37 chars) | 72% (5 missed, 86 chars) | 100% (0 missed, 0 chars) | 0% (18 missed, 287 chars) |
| DRIVER_LICENSE | 11 | 100% (0 missed, 0 chars) | 18% (9 missed, 104 chars) | 36% (7 missed, 84 chars) | 100% (0 missed, 0 chars) | 0% (11 missed, 190 chars) |
| EMAIL | 80 | 100% (0 missed, 0 chars) | 100% (0 missed, 0 chars) | 100% (0 missed, 0 chars) | 100% (0 missed, 0 chars) | 9% (73 missed, 1,190 chars) |
| ID_NUMBER | 46 | 100% (0 missed, 0 chars) | 65% (16 missed, 164 chars) | 72% (13 missed, 145 chars) | 100% (0 missed, 0 chars) | 6% (43 missed, 469 chars) |
| PASSPORT | 18 | 100% (0 missed, 0 chars) | 56% (8 missed, 72 chars) | 56% (8 missed, 72 chars) | 100% (0 missed, 0 chars) | 6% (17 missed, 148 chars) |
| PERSON | 375 | 99% (3 missed, 14 chars) | 62% (142 missed, 1,485 chars) | 59% (154 missed, 1,500 chars) | 99% (3 missed, 14 chars) | 61% (147 missed, 1,528 chars) |
| PHONE | 95 | 100% (0 missed, 0 chars) | 45% (52 missed, 572 chars) | 38% (59 missed, 682 chars) | 100% (0 missed, 0 chars) | 1% (94 missed, 1,266 chars) |
| SSN | 12 | 50% (6 missed, 83 chars) | 83% (2 missed, 26 chars) | 50% (6 missed, 91 chars) | 100% (0 missed, 0 chars) | 0% (12 missed, 154 chars) |

## ai4privacy (German)

| System | Fully hidden | Char precision | Strict F1 | Exposed chars | 90%+ covered | Caught (any touch) | Touch F1 | ms/text |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| scrubpii | 96.1% | 98.2% | **0.971** | 180 (1.9%) | 96.2% | 97.0% | 0.977 | 18 |
| Microsoft Presidio (English setup) | 65.0% | 36.3% | 0.466 | 2,749 (29.2%) | 65.2% | 75.0% | 0.602 | 9 |
| Microsoft Presidio (each language's own setup) | 65.5% | 86.4% | 0.745 | 2,572 (27.3%) | 66.0% | 74.2% | 0.834 | 8 |
| Presidio + scrubpii plug-in | 96.2% | 91.0% | 0.935 | 176 (1.9%) | 96.4% | 97.1% | 0.947 | 33 |
| spaCy (en_core_web_lg) | 41.4% | 24.7% | 0.310 | 5,404 (57.4%) | 41.7% | 47.2% | 0.381 | 8 |

Fully hidden by type, with items not fully hidden and characters left showing:

| Type | Items | scrubpii | Microsoft Presidio (English setup) | Microsoft Presidio (each language's own setup) | Presidio + scrubpii plug-in | spaCy (en_core_web_lg) |
|---|---:|---:|---:|---:|---:|---:|
| ADDRESS | 129 | 88% (15 missed, 77 chars) | 38% (80 missed, 676 chars) | 45% (71 missed, 485 chars) | 89% (14 missed, 73 chars) | 34% (85 missed, 793 chars) |
| CREDIT_CARD | 13 | 100% (0 missed, 0 chars) | 92% (1 missed, 19 chars) | 69% (4 missed, 66 chars) | 100% (0 missed, 0 chars) | 0% (13 missed, 210 chars) |
| DRIVER_LICENSE | 15 | 100% (0 missed, 0 chars) | 67% (5 missed, 54 chars) | 67% (5 missed, 55 chars) | 100% (0 missed, 0 chars) | 13% (13 missed, 146 chars) |
| EMAIL | 61 | 100% (0 missed, 0 chars) | 98% (1 missed, 5 chars) | 97% (2 missed, 13 chars) | 100% (0 missed, 0 chars) | 5% (58 missed, 1,005 chars) |
| ID_NUMBER | 73 | 100% (0 missed, 0 chars) | 85% (11 missed, 118 chars) | 84% (12 missed, 134 chars) | 100% (0 missed, 0 chars) | 14% (63 missed, 584 chars) |
| PASSPORT | 27 | 100% (0 missed, 0 chars) | 59% (11 missed, 99 chars) | 59% (11 missed, 99 chars) | 100% (0 missed, 0 chars) | 7% (25 missed, 212 chars) |
| PERSON | 384 | 96% (15 missed, 91 chars) | 70% (115 missed, 1,155 chars) | 71% (112 missed, 992 chars) | 96% (15 missed, 91 chars) | 69% (119 missed, 1,209 chars) |
| PHONE | 83 | 100% (0 missed, 0 chars) | 48% (43 missed, 475 chars) | 45% (46 missed, 564 chars) | 100% (0 missed, 0 chars) | 5% (79 missed, 1,061 chars) |
| SSN | 12 | 92% (1 missed, 12 chars) | 0% (12 missed, 148 chars) | 0% (12 missed, 164 chars) | 92% (1 missed, 12 chars) | 0% (12 missed, 184 chars) |

## ai4privacy (Italian)

| System | Fully hidden | Char precision | Strict F1 | Exposed chars | 90%+ covered | Caught (any touch) | Touch F1 | ms/text |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| scrubpii | 97.3% | 99.1% | **0.982** | 79 (0.8%) | 97.3% | 97.9% | 0.985 | 17 |
| Microsoft Presidio (English setup) | 57.4% | 40.9% | 0.478 | 3,379 (35.9%) | 58.0% | 68.3% | 0.638 | 9 |
| Microsoft Presidio (each language's own setup) | 67.1% | 94.6% | 0.785 | 2,187 (23.2%) | 67.2% | 75.8% | 0.846 | 8 |
| Presidio + scrubpii plug-in | 97.5% | 89.5% | 0.933 | 64 (0.7%) | 97.5% | 98.1% | 0.940 | 31 |
| spaCy (en_core_web_lg) | 35.1% | 30.9% | 0.328 | 5,689 (60.4%) | 35.2% | 42.0% | 0.434 | 8 |

Fully hidden by type, with items not fully hidden and characters left showing:

| Type | Items | scrubpii | Microsoft Presidio (English setup) | Microsoft Presidio (each language's own setup) | Presidio + scrubpii plug-in | spaCy (en_core_web_lg) |
|---|---:|---:|---:|---:|---:|---:|
| ADDRESS | 160 | 92% (12 missed, 32 chars) | 29% (113 missed, 1,187 chars) | 56% (71 missed, 438 chars) | 92% (12 missed, 32 chars) | 24% (121 missed, 1,329 chars) |
| CREDIT_CARD | 8 | 100% (0 missed, 0 chars) | 100% (0 missed, 0 chars) | 88% (1 missed, 15 chars) | 100% (0 missed, 0 chars) | 12% (7 missed, 107 chars) |
| DRIVER_LICENSE | 10 | 100% (0 missed, 0 chars) | 100% (0 missed, 0 chars) | 100% (0 missed, 0 chars) | 100% (0 missed, 0 chars) | 10% (9 missed, 90 chars) |
| EMAIL | 55 | 100% (0 missed, 0 chars) | 100% (0 missed, 0 chars) | 100% (0 missed, 0 chars) | 100% (0 missed, 0 chars) | 9% (50 missed, 793 chars) |
| ID_NUMBER | 59 | 98% (1 missed, 8 chars) | 83% (10 missed, 108 chars) | 61% (23 missed, 241 chars) | 100% (0 missed, 0 chars) | 10% (53 missed, 509 chars) |
| PASSPORT | 13 | 100% (0 missed, 0 chars) | 100% (0 missed, 0 chars) | 100% (0 missed, 0 chars) | 100% (0 missed, 0 chars) | 15% (11 missed, 97 chars) |
| PERSON | 361 | 98% (6 missed, 28 chars) | 57% (155 missed, 1,653 chars) | 72% (101 missed, 934 chars) | 98% (6 missed, 28 chars) | 56% (158 missed, 1,693 chars) |
| PHONE | 83 | 99% (1 missed, 11 chars) | 52% (40 missed, 385 chars) | 41% (49 missed, 507 chars) | 99% (1 missed, 4 chars) | 7% (77 missed, 1,025 chars) |
| SSN | 4 | 100% (0 missed, 0 chars) | 25% (3 missed, 46 chars) | 25% (3 missed, 52 chars) | 100% (0 missed, 0 chars) | 25% (3 missed, 46 chars) |

## Gretel PII (English)

| System | Fully hidden | Char precision | Strict F1 | Exposed chars | 90%+ covered | Caught (any touch) | Touch F1 | ms/text |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| scrubpii | 99.1% | 98.7% | **0.989** | 207 (0.5%) | 99.1% | 99.5% | 0.990 | 31 |
| Microsoft Presidio (English setup) | 74.4% | 80.5% | 0.773 | 7,853 (18.8%) | 75.0% | 87.2% | 0.852 | 17 |
| Microsoft Presidio (each language's own setup) | 74.3% | 80.6% | 0.773 | 8,123 (19.4%) | 74.9% | 86.9% | 0.851 | 17 |
| Presidio + scrubpii plug-in | 99.4% | 87.4% | 0.930 | 113 (0.3%) | 99.5% | 99.7% | 0.939 | 59 |
| spaCy (en_core_web_lg) | 13.9% | 86.7% | 0.240 | 31,455 (75.1%) | 14.2% | 22.5% | 0.356 | 14 |

Fully hidden by type, with items not fully hidden and characters left showing:

| Type | Items | scrubpii | Microsoft Presidio (English setup) | Microsoft Presidio (each language's own setup) | Presidio + scrubpii plug-in | spaCy (en_core_web_lg) |
|---|---:|---:|---:|---:|---:|---:|
| ADDRESS | 312 | 99% (3 missed, 23 chars) | 5% (297 missed, 3,611 chars) | 4% (299 missed, 3,881 chars) | 99% (3 missed, 23 chars) | 3% (304 missed, 4,137 chars) |
| API_KEY | 7 | 100% (0 missed, 0 chars) | 14% (6 missed, 182 chars) | 14% (6 missed, 182 chars) | 100% (0 missed, 0 chars) | 14% (6 missed, 206 chars) |
| CREDIT_CARD | 161 | 98% (3 missed, 48 chars) | 68% (51 missed, 555 chars) | 68% (51 missed, 555 chars) | 99% (2 missed, 16 chars) | 0% (161 missed, 2,560 chars) |
| DATE_OF_BIRTH | 477 | 99% (3 missed, 28 chars) | 100% (0 missed, 0 chars) | 100% (0 missed, 0 chars) | 100% (0 missed, 0 chars) | 0% (476 missed, 4,760 chars) |
| EMAIL | 222 | 100% (0 missed, 0 chars) | 100% (0 missed, 0 chars) | 100% (0 missed, 0 chars) | 100% (0 missed, 0 chars) | 0% (222 missed, 4,833 chars) |
| ID_NUMBER | 547 | 100% (2 missed, 20 chars) | 71% (160 missed, 1,565 chars) | 71% (160 missed, 1,565 chars) | 100% (1 missed, 11 chars) | 7% (508 missed, 4,873 chars) |
| IP_ADDRESS | 166 | 99% (2 missed, 6 chars) | 98% (3 missed, 35 chars) | 98% (3 missed, 35 chars) | 100% (0 missed, 0 chars) | 1% (165 missed, 2,433 chars) |
| PASSWORD | 13 | 100% (0 missed, 0 chars) | 8% (12 missed, 161 chars) | 8% (12 missed, 161 chars) | 100% (0 missed, 0 chars) | 8% (12 missed, 180 chars) |
| PERSON | 421 | 98% (10 missed, 64 chars) | 84% (68 missed, 603 chars) | 84% (68 missed, 603 chars) | 98% (10 missed, 54 chars) | 84% (68 missed, 623 chars) |
| PHONE | 211 | 100% (0 missed, 0 chars) | 79% (44 missed, 246 chars) | 79% (44 missed, 246 chars) | 100% (0 missed, 0 chars) | 0% (211 missed, 2,812 chars) |
| SSN | 349 | 99% (2 missed, 18 chars) | 79% (73 missed, 529 chars) | 79% (73 missed, 529 chars) | 100% (1 missed, 9 chars) | 0% (349 missed, 3,591 chars) |
| USERNAME | 47 | 100% (0 missed, 0 chars) | 19% (38 missed, 366 chars) | 19% (38 missed, 366 chars) | 100% (0 missed, 0 chars) | 8% (43 missed, 447 chars) |

## Gretel finance (English, never trained on)

| System | Fully hidden | Char precision | Strict F1 | Exposed chars | 90%+ covered | Caught (any touch) | Touch F1 | ms/text |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| scrubpii | 79.0% | 84.0% | **0.814** | 8,090 (14.4%) | 79.6% | 87.2% | 0.861 | 202 |
| Microsoft Presidio (English setup) | 55.5% | 42.1% | 0.478 | 17,359 (31.0%) | 56.4% | 80.8% | 0.521 | 75 |
| Microsoft Presidio (each language's own setup) | 54.5% | 41.5% | 0.471 | 19,404 (34.6%) | 55.1% | 79.0% | 0.513 | 75 |
| Presidio + scrubpii plug-in | 80.7% | 43.5% | 0.565 | 7,042 (12.6%) | 81.3% | 89.4% | 0.515 | 291 |
| spaCy (en_core_web_lg) | 33.5% | 60.6% | 0.432 | 32,031 (57.2%) | 34.0% | 55.2% | 0.580 | 64 |

Fully hidden by type, with items not fully hidden and characters left showing:

| Type | Items | scrubpii | Microsoft Presidio (English setup) | Microsoft Presidio (each language's own setup) | Presidio + scrubpii plug-in | spaCy (en_core_web_lg) |
|---|---:|---:|---:|---:|---:|---:|
| ADDRESS | 801 | 72% (222 missed, 3,299 chars) | 4% (766 missed, 10,145 chars) | 3% (779 missed, 12,001 chars) | 72% (221 missed, 3,181 chars) | 2% (782 missed, 11,221 chars) |
| API_KEY | 19 | 74% (5 missed, 169 chars) | 0% (19 missed, 716 chars) | 0% (19 missed, 716 chars) | 74% (5 missed, 169 chars) | 0% (19 missed, 774 chars) |
| CREDIT_CARD | 26 | 85% (4 missed, 72 chars) | 58% (11 missed, 116 chars) | 58% (11 missed, 116 chars) | 85% (4 missed, 52 chars) | 4% (25 missed, 406 chars) |
| DATE_OF_BIRTH | 52 | 92% (4 missed, 45 chars) | 92% (4 missed, 41 chars) | 92% (4 missed, 41 chars) | 94% (3 missed, 37 chars) | 0% (52 missed, 535 chars) |
| DRIVER_LICENSE | 30 | 80% (6 missed, 57 chars) | 53% (14 missed, 64 chars) | 53% (14 missed, 64 chars) | 87% (4 missed, 15 chars) | 0% (30 missed, 353 chars) |
| EMAIL | 292 | 94% (17 missed, 162 chars) | 94% (18 missed, 129 chars) | 94% (18 missed, 129 chars) | 94% (17 missed, 121 chars) | 0% (292 missed, 6,890 chars) |
| IBAN | 57 | 63% (21 missed, 358 chars) | 47% (30 missed, 504 chars) | 47% (30 missed, 504 chars) | 63% (21 missed, 349 chars) | 4% (55 missed, 1,125 chars) |
| IP_ADDRESS | 73 | 73% (20 missed, 459 chars) | 99% (1 missed, 15 chars) | 99% (1 missed, 15 chars) | 100% (0 missed, 0 chars) | 1% (72 missed, 1,842 chars) |
| PASSPORT | 24 | 88% (3 missed, 27 chars) | 100% (0 missed, 0 chars) | 100% (0 missed, 0 chars) | 100% (0 missed, 0 chars) | 0% (24 missed, 216 chars) |
| PASSWORD | 33 | 88% (4 missed, 20 chars) | 33% (22 missed, 198 chars) | 33% (22 missed, 198 chars) | 94% (2 missed, 8 chars) | 3% (32 missed, 268 chars) |
| PERSON | 1503 | 77% (340 missed, 3,317 chars) | 70% (445 missed, 4,907 chars) | 69% (463 missed, 5,096 chars) | 79% (322 missed, 3,069 chars) | 68% (477 missed, 5,451 chars) |
| PHONE | 183 | 97% (6 missed, 51 chars) | 72% (51 missed, 352 chars) | 72% (51 missed, 352 chars) | 98% (4 missed, 29 chars) | 0% (182 missed, 2,479 chars) |
| SSN | 32 | 84% (5 missed, 54 chars) | 75% (8 missed, 89 chars) | 75% (8 missed, 89 chars) | 97% (1 missed, 12 chars) | 0% (32 missed, 351 chars) |
| USERNAME | 11 | 100% (0 missed, 0 chars) | 27% (8 missed, 83 chars) | 27% (8 missed, 83 chars) | 100% (0 missed, 0 chars) | 9% (10 missed, 120 chars) |

## Medical records (Nemotron-PII test split)

| System | Fully hidden | Char precision | Strict F1 | Exposed chars | 90%+ covered | Caught (any touch) | Touch F1 | ms/text |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| scrubpii | 98.2% | 99.3% | **0.988** | 471 (1.0%) | 98.3% | 98.6% | 0.990 | 103 |
| Microsoft Presidio (English setup) | 77.2% | 70.3% | 0.736 | 6,510 (14.1%) | 78.1% | 87.6% | 0.816 | 42 |
| Microsoft Presidio (each language's own setup) | 77.1% | 70.3% | 0.735 | 6,754 (14.6%) | 77.9% | 87.2% | 0.815 | 42 |
| Presidio + scrubpii plug-in | 98.4% | 74.7% | 0.850 | 373 (0.8%) | 98.5% | 98.9% | 0.886 | 163 |
| spaCy (en_core_web_lg) | 30.0% | 88.4% | 0.448 | 35,057 (75.7%) | 30.1% | 31.7% | 0.474 | 37 |

Fully hidden by type, with items not fully hidden and characters left showing:

| Type | Items | scrubpii | Microsoft Presidio (English setup) | Microsoft Presidio (each language's own setup) | Presidio + scrubpii plug-in | spaCy (en_core_web_lg) |
|---|---:|---:|---:|---:|---:|---:|
| ADDRESS | 248 | 98% (6 missed, 38 chars) | 37% (156 missed, 1,334 chars) | 36% (159 missed, 1,571 chars) | 98% (6 missed, 38 chars) | 28% (178 missed, 1,578 chars) |
| API_KEY | 2 | 100% (0 missed, 0 chars) | 0% (2 missed, 71 chars) | 0% (2 missed, 71 chars) | 100% (0 missed, 0 chars) | 0% (2 missed, 71 chars) |
| CREDIT_CARD | 28 | 100% (0 missed, 0 chars) | 32% (19 missed, 225 chars) | 32% (19 missed, 225 chars) | 100% (0 missed, 0 chars) | 0% (28 missed, 442 chars) |
| DATE_OF_BIRTH | 519 | 100% (1 missed, 10 chars) | 100% (0 missed, 0 chars) | 100% (0 missed, 0 chars) | 100% (0 missed, 0 chars) | 0% (519 missed, 5,189 chars) |
| EMAIL | 402 | 99% (3 missed, 36 chars) | 99% (5 missed, 66 chars) | 99% (5 missed, 66 chars) | 99% (3 missed, 36 chars) | 1% (397 missed, 10,285 chars) |
| ID_NUMBER | 918 | 99% (9 missed, 68 chars) | 53% (429 missed, 2,660 chars) | 53% (430 missed, 2,664 chars) | 99% (6 missed, 8 chars) | 2% (900 missed, 10,243 chars) |
| IP_ADDRESS | 5 | 100% (0 missed, 0 chars) | 100% (0 missed, 0 chars) | 100% (0 missed, 0 chars) | 100% (0 missed, 0 chars) | 0% (5 missed, 70 chars) |
| PASSWORD | 85 | 92% (7 missed, 44 chars) | 52% (41 missed, 324 chars) | 52% (41 missed, 324 chars) | 95% (4 missed, 16 chars) | 6% (80 missed, 666 chars) |
| PERSON | 1274 | 97% (43 missed, 275 chars) | 85% (194 missed, 1,370 chars) | 85% (195 missed, 1,373 chars) | 97% (43 missed, 275 chars) | 84% (200 missed, 1,428 chars) |
| PHONE | 365 | 100% (0 missed, 0 chars) | 93% (27 missed, 265 chars) | 93% (27 missed, 265 chars) | 100% (0 missed, 0 chars) | 0% (364 missed, 4,408 chars) |
| SSN | 42 | 100% (0 missed, 0 chars) | 98% (1 missed, 11 chars) | 98% (1 missed, 11 chars) | 100% (0 missed, 0 chars) | 0% (42 missed, 462 chars) |
| USERNAME | 21 | 100% (0 missed, 0 chars) | 14% (18 missed, 184 chars) | 14% (18 missed, 184 chars) | 100% (0 missed, 0 chars) | 5% (20 missed, 215 chars) |

## Support tickets, emails, transcripts (Nemotron-PII test split)

| System | Fully hidden | Char precision | Strict F1 | Exposed chars | 90%+ covered | Caught (any touch) | Touch F1 | ms/text |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| scrubpii | 97.7% | 99.2% | **0.985** | 787 (1.5%) | 97.8% | 98.1% | 0.987 | 121 |
| Microsoft Presidio (English setup) | 75.9% | 74.0% | 0.749 | 8,671 (16.2%) | 76.2% | 82.3% | 0.783 | 50 |
| Microsoft Presidio (each language's own setup) | 75.7% | 74.0% | 0.748 | 8,917 (16.6%) | 76.0% | 81.9% | 0.781 | 50 |
| Presidio + scrubpii plug-in | 97.7% | 78.1% | 0.868 | 786 (1.5%) | 97.8% | 98.1% | 0.871 | 189 |
| spaCy (en_core_web_lg) | 38.5% | 93.1% | 0.545 | 38,401 (71.6%) | 39.0% | 40.2% | 0.568 | 43 |

Fully hidden by type, with items not fully hidden and characters left showing:

| Type | Items | scrubpii | Microsoft Presidio (English setup) | Microsoft Presidio (each language's own setup) | Presidio + scrubpii plug-in | spaCy (en_core_web_lg) |
|---|---:|---:|---:|---:|---:|---:|
| ADDRESS | 188 | 90% (19 missed, 214 chars) | 46% (101 missed, 890 chars) | 43% (107 missed, 1,086 chars) | 90% (19 missed, 214 chars) | 40% (112 missed, 969 chars) |
| API_KEY | 5 | 100% (0 missed, 0 chars) | 20% (4 missed, 143 chars) | 0% (5 missed, 175 chars) | 100% (0 missed, 0 chars) | 20% (4 missed, 143 chars) |
| CREDIT_CARD | 127 | 99% (1 missed, 3 chars) | 36% (81 missed, 904 chars) | 36% (81 missed, 904 chars) | 99% (1 missed, 3 chars) | 0% (127 missed, 1,994 chars) |
| DATE_OF_BIRTH | 80 | 100% (0 missed, 0 chars) | 100% (0 missed, 0 chars) | 100% (0 missed, 0 chars) | 100% (0 missed, 0 chars) | 0% (80 missed, 800 chars) |
| EMAIL | 818 | 99% (9 missed, 87 chars) | 99% (9 missed, 87 chars) | 99% (9 missed, 87 chars) | 99% (9 missed, 87 chars) | 1% (808 missed, 20,433 chars) |
| ID_NUMBER | 65 | 100% (0 missed, 0 chars) | 35% (42 missed, 304 chars) | 35% (42 missed, 304 chars) | 100% (0 missed, 0 chars) | 2% (64 missed, 802 chars) |
| IP_ADDRESS | 67 | 100% (0 missed, 0 chars) | 87% (9 missed, 156 chars) | 87% (9 missed, 156 chars) | 100% (0 missed, 0 chars) | 0% (67 missed, 1,141 chars) |
| PASSWORD | 204 | 93% (15 missed, 177 chars) | 35% (133 missed, 1,279 chars) | 35% (133 missed, 1,279 chars) | 93% (15 missed, 177 chars) | 3% (198 missed, 1,938 chars) |
| PERSON | 1723 | 98% (40 missed, 255 chars) | 82% (311 missed, 2,390 chars) | 82% (312 missed, 2,408 chars) | 98% (40 missed, 255 chars) | 81% (325 missed, 2,520 chars) |
| PHONE | 315 | 100% (0 missed, 0 chars) | 94% (20 missed, 180 chars) | 94% (20 missed, 180 chars) | 100% (0 missed, 0 chars) | 0% (314 missed, 3,775 chars) |
| SSN | 51 | 100% (0 missed, 0 chars) | 100% (0 missed, 0 chars) | 100% (0 missed, 0 chars) | 100% (0 missed, 0 chars) | 0% (51 missed, 561 chars) |
| USERNAME | 352 | 98% (7 missed, 51 chars) | 28% (253 missed, 2,338 chars) | 28% (253 missed, 2,338 chars) | 98% (6 missed, 50 chars) | 13% (306 missed, 3,325 chars) |

## Logs and config files (Nemotron-PII test split)

| System | Fully hidden | Char precision | Strict F1 | Exposed chars | 90%+ covered | Caught (any touch) | Touch F1 | ms/text |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| scrubpii | 96.0% | 97.4% | **0.967** | 1,120 (1.5%) | 96.0% | 97.1% | 0.968 | 142 |
| Microsoft Presidio (English setup) | 59.1% | 72.9% | 0.653 | 34,266 (46.1%) | 59.6% | 70.0% | 0.717 | 45 |
| Microsoft Presidio (each language's own setup) | 59.0% | 73.0% | 0.652 | 34,477 (46.4%) | 59.4% | 69.8% | 0.717 | 45 |
| Presidio + scrubpii plug-in | 97.6% | 79.9% | 0.878 | 716 (1.0%) | 97.6% | 98.3% | 0.871 | 204 |
| spaCy (en_core_web_lg) | 17.9% | 82.6% | 0.294 | 67,202 (90.4%) | 18.2% | 19.0% | 0.313 | 38 |

Fully hidden by type, with items not fully hidden and characters left showing:

| Type | Items | scrubpii | Microsoft Presidio (English setup) | Microsoft Presidio (each language's own setup) | Presidio + scrubpii plug-in | spaCy (en_core_web_lg) |
|---|---:|---:|---:|---:|---:|---:|
| ADDRESS | 114 | 96% (5 missed, 33 chars) | 45% (63 missed, 470 chars) | 40% (68 missed, 681 chars) | 96% (4 missed, 27 chars) | 40% (69 missed, 515 chars) |
| API_KEY | 533 | 98% (10 missed, 162 chars) | 2% (521 missed, 23,896 chars) | 2% (521 missed, 23,896 chars) | 98% (10 missed, 161 chars) | 2% (525 missed, 24,504 chars) |
| CREDIT_CARD | 58 | 98% (1 missed, 16 chars) | 22% (45 missed, 519 chars) | 22% (45 missed, 519 chars) | 98% (1 missed, 16 chars) | 0% (58 missed, 914 chars) |
| DATE_OF_BIRTH | 25 | 100% (0 missed, 0 chars) | 100% (0 missed, 0 chars) | 100% (0 missed, 0 chars) | 100% (0 missed, 0 chars) | 0% (25 missed, 250 chars) |
| EMAIL | 447 | 100% (1 missed, 23 chars) | 99% (4 missed, 37 chars) | 99% (4 missed, 37 chars) | 100% (1 missed, 23 chars) | 2% (440 missed, 11,314 chars) |
| ID_NUMBER | 102 | 96% (4 missed, 53 chars) | 48% (53 missed, 418 chars) | 48% (53 missed, 418 chars) | 97% (3 missed, 21 chars) | 0% (102 missed, 1,234 chars) |
| IP_ADDRESS | 786 | 100% (0 missed, 0 chars) | 83% (137 missed, 2,115 chars) | 83% (137 missed, 2,115 chars) | 100% (0 missed, 0 chars) | 0% (782 missed, 17,048 chars) |
| PASSWORD | 252 | 97% (7 missed, 63 chars) | 24% (191 missed, 1,835 chars) | 24% (191 missed, 1,835 chars) | 98% (6 missed, 57 chars) | 4% (243 missed, 2,799 chars) |
| PERSON | 634 | 90% (65 missed, 394 chars) | 87% (80 missed, 614 chars) | 87% (80 missed, 614 chars) | 92% (50 missed, 284 chars) | 84% (98 missed, 778 chars) |
| PHONE | 157 | 100% (0 missed, 0 chars) | 94% (10 missed, 99 chars) | 94% (10 missed, 99 chars) | 100% (0 missed, 0 chars) | 0% (157 missed, 1,877 chars) |
| SSN | 10 | 100% (0 missed, 0 chars) | 100% (0 missed, 0 chars) | 100% (0 missed, 0 chars) | 100% (0 missed, 0 chars) | 0% (10 missed, 110 chars) |
| USERNAME | 605 | 91% (57 missed, 376 chars) | 31% (419 missed, 4,263 chars) | 31% (419 missed, 4,263 chars) | 97% (16 missed, 127 chars) | 9% (548 missed, 5,859 chars) |

**Setups.** *Microsoft Presidio (English setup)* is Presidio's default: spaCy en_core_web_lg and every recognizer, run with language="en" on every set, including the Spanish, French, German and Italian ones. *Microsoft Presidio (each language's own setup)* gives Presidio that language's large spaCy model and copies of its pattern recognizers (email, card, IP, IBAN, phone, SSN, passport, license) for each language, which is the fairest multilingual setup we know. scrubpii is one model for every language. spaCy alone is shown as a floor.

**Limits.** scrubpii trains on the *train* splits of ai4privacy, Gretel PII and Nemotron-PII, never on these test rows; Gretel finance is never trained on. Labels in public datasets are imperfect, so small differences (under a point) are noise.

Data: ai4privacy open-pii-masking-500k (CC BY 4.0), Gretel gretel-pii-masking-en-v1 and synthetic_pii_finance_multilingual (Apache 2.0), NVIDIA Nemotron-PII (CC BY 4.0).
