"""Which rules cost character precision: for each rule (and the model), the
characters it redacted that no gold item covers, with a few examples.

    SCRUBPII_MODEL=../models/pii-distilbert-v5 python probe_rules.py --rows 200 [--fast] [--set Medical ...]
"""
import argparse
from collections import defaultdict

import compare
import scrubpii

ap = argparse.ArgumentParser()
ap.add_argument("--rows", type=int, default=200)
ap.add_argument("--fast", action="store_true")
ap.add_argument("--set", action="append", help="part of a dataset name (default: all)")
a = ap.parse_args()
for name, (lang, load) in compare.DATASETS.items():
    if a.set and not any(s.lower() in name.lower() for s in a.set):
        continue
    rows = load(a.rows)
    fp, tot, ex = defaultdict(int), defaultdict(int), defaultdict(list)
    for text, gold in rows:
        mask = [False] * len(text)
        for s, e, _ in gold:
            for i in range(max(0, s), min(e, len(text))):
                mask[i] = True
        for ent in scrubpii.find(text, fast=a.fast):
            key = f"{ent.source}: {ent.rule or ent.type}"
            bad = sum(1 for i in range(ent.start, ent.end) if not mask[i] and not text[i].isspace())
            tot[key] += ent.end - ent.start
            if bad:
                fp[key] += bad
                if len(ex[key]) < 6:
                    ex[key].append(f"{ent.type} {text[ent.start:ent.end]!r} in …{text[max(0, ent.start - 40):ent.end + 30]!r}…")
    print(f"\n## {name}: false-positive characters by source")
    for key in sorted(fp, key=lambda k: -fp[k])[:15]:
        print(f"- {fp[key]} of {tot[key]} chars  {key}")
        for x in ex[key]:
            print("    ", x[:220])
