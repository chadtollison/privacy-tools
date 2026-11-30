"""Speed on long documents: milliseconds per document as documents grow.

    python training/long_docs.py --system scrubpii --system presidio --out ../benchmarks/long-docs

The documents are synthetic finance letters built here from a fixed seed (no
download), from about 2,000 to 200,000 characters, with every name, email,
phone, card, IBAN, SSN, account number and address marked. Each system runs
each document 3 times (after a warm-up) and the median is reported, with the
strict "fully hidden" share (every character of a marked item redacted), so a
speed-up can't come from finding less.

--system takes scrubpii (model + rules), scrubpii-rules (fast=True), presidio
(Presidio's default English setup with spaCy en_core_web_lg), or
scrubpii@VERSION=PATH to time an installed copy elsewhere (its Python at PATH).
"""
from __future__ import annotations

import argparse
import json
import os
import platform
import random
import statistics
import subprocess
import sys
import time
from pathlib import Path

SIZES = (2_000, 10_000, 50_000, 200_000)
FIRST = ["Sarah", "Miguel", "Priya", "John", "Olivia", "Wei", "Fatima", "Lukas", "Grace", "Daniel"]
LAST = ["Johnson", "Garcia", "Patel", "Smith", "Brown", "Chen", "Khan", "Muller", "Okafor", "Rossi"]
FILLER = [
    "The committee reviewed the risk-weighted assets, the liquidity coverage ratio and the stress test results "
    "for the quarter, and noted no material exceptions.",
    "Interest accrues daily at the stated rate and is payable monthly in arrears, under section 4.2 of this agreement.",
    "Late payments are reported to the credit bureaus after thirty days, and a fee applies as listed in the schedule.",
]


def _luhn_card(r: random.Random) -> str:
    digits = [4] + [r.randint(0, 9) for _ in range(14)]
    total = 0
    for i, d in enumerate(reversed(digits)):
        d = d * 2 if i % 2 == 0 else d
        total += d - 9 if d > 9 else d
    digits.append((10 - total % 10) % 10)
    s = "".join(map(str, digits))
    return " ".join(s[i:i + 4] for i in range(0, 16, 4))


def make_doc(chars: int, seed: int = 0):
    """(text, [(start, end, type)]) of about `chars` characters."""
    r = random.Random(seed * 1_000_003 + chars)
    parts, spans, pos = [], [], 0

    def put(s, typ=None):
        nonlocal pos
        if typ:
            spans.append((pos, pos + len(s), typ))
        parts.append(s)
        pos += len(s)

    while pos < chars:
        name = f"{r.choice(FIRST)} {r.choice(LAST)}"
        kind = r.randrange(7)
        if kind == 0:
            put("The loan agreement with "); put(name, "PERSON")
            put(f" was signed on March {r.randint(1, 28)}, 2024, for account number ")
            put(str(r.randint(10 ** 9, 10 ** 10 - 1)), "ID_NUMBER"); put(". ")
        elif kind == 1:
            put("Please contact "); put(name, "PERSON"); put(" at ")
            put(name.lower().replace(" ", ".") + "@example.com", "EMAIL"); put(" or call ")
            put(f"(512) 555-{r.randint(100, 9999):04d}", "PHONE"); put(" about the balance. ")
        elif kind == 2:
            put("Funds go to IBAN "); put("GB82 WEST 1234 5698 7654 32", "IBAN"); put(", approved by ")
            put(name, "PERSON"); put(". ")
        elif kind == 3:
            put(name, "PERSON"); put(" lives at ")
            put(f"{r.randint(10, 999)} Maple Street, Austin, TX 78701", "ADDRESS")
            put(" and reported the card "); put(_luhn_card(r), "CREDIT_CARD"); put(" as lost. ")
        elif kind == 4:
            put("Customer SSN ")
            put(f"{r.randint(100, 665):03d}-{r.randint(10, 99):02d}-{r.randint(1000, 9999):04d}", "SSN")
            put(" was checked against the application from "); put(name, "PERSON"); put(". ")
        else:
            put(r.choice(FILLER) + " ")
        if r.random() < 0.2:
            put("\n\n")
    return "".join(parts), spans


def fully_hidden(spans, finds):
    hidden = 0
    for s, e, _ in spans:
        cover = [False] * (e - s)
        for a, b in finds:
            for i in range(max(a, s), min(b, e)):
                cover[i - s] = True
        hidden += all(cover)
    return hidden / max(len(spans), 1)


def _finder(spec: str, model: str):
    if spec == "scrubpii":
        import scrubpii
        return lambda t: [(e.start, e.end) for e in scrubpii.find(t, model=model)]
    if spec == "scrubpii-rules":
        import scrubpii
        return lambda t: [(e.start, e.end) for e in scrubpii.find(t, fast=True)]
    if spec == "presidio":
        from presidio_analyzer import AnalyzerEngine
        eng = AnalyzerEngine()
        return lambda t: [(x.start, x.end) for x in eng.analyze(t, language="en")]
    raise SystemExit(f"unknown system {spec}")


def run_one(spec: str, model: str, sizes, repeats: int):
    find = _finder(spec, model)
    find("Warm up: Sarah Johnson, sarah@example.com, 415-555-0198.")
    rows = []
    for n in sizes:
        text, spans = make_doc(n)
        times, finds = [], []
        for _ in range(repeats):
            t0 = time.perf_counter()
            finds = find(text)
            times.append(time.perf_counter() - t0)
        rows.append({"chars": len(text), "items": len(spans), "ms": round(statistics.median(times) * 1000, 1),
                     "fully_hidden": round(fully_hidden(spans, finds), 4)})
        print(f"{spec}: {len(text):,} chars, {rows[-1]['ms']:,.0f} ms, fully hidden {rows[-1]['fully_hidden']:.1%}",
              file=sys.stderr, flush=True)
    return rows


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--system", action="append", required=True)
    ap.add_argument("--model", default=os.environ.get("SCRUBPII_MODEL") or "ChadTollison/pii-distilbert-v5")
    ap.add_argument("--repeats", type=int, default=3)
    ap.add_argument("--sizes", default=",".join(map(str, SIZES)))
    ap.add_argument("--out", help="write OUT.json and OUT.md")
    ap.add_argument("--one", help=argparse.SUPPRESS)          # internal: run one system, print JSON
    a = ap.parse_args()
    sizes = [int(x) for x in a.sizes.split(",")]
    if a.one:
        print(json.dumps(run_one(a.one, a.model, sizes, a.repeats)))
        return
    results = {}
    for spec in a.system:
        name, _, py = spec.partition("=")
        if py:          # another install, e.g. scrubpii@0.11.0=/tmp/old/bin/python
            out = subprocess.run([py, __file__, "--one", "scrubpii", "--model", a.model, "--repeats", str(a.repeats),
                                  "--sizes", a.sizes, "--system", "x"], check=True, capture_output=True, text=True)
            results[name] = json.loads(out.stdout)
        else:
            results[name] = run_one(spec, a.model, sizes, a.repeats)
    meta = {"cpu": platform.processor() or platform.machine(), "cores": os.cpu_count(), "python": platform.python_version(),
            "repeats": a.repeats, "model": a.model}
    print(json.dumps({"meta": meta, "results": results}, indent=2))
    if a.out:
        Path(a.out + ".json").write_text(json.dumps({"meta": meta, "results": results}, indent=2) + "\n")
        names = list(results)
        L = ["# Speed on long documents", "",
             f"Synthetic finance letters (training/long_docs.py, fixed seed), median of {a.repeats} runs after a warm-up, "
             f"CPU only, {meta['cores']} cores. Each cell is milliseconds for the whole document, then the share of marked "
             "items fully hidden (every character redacted).", "",
             "| Characters | Items | " + " | ".join(names) + " |", "|---:|---:|" + "---:|" * len(names)]
        for i, n in enumerate(sizes):
            r0 = results[names[0]][i]
            L.append(f"| {r0['chars']:,} | {r0['items']} | " + " | ".join(
                f"{results[s][i]['ms']:,.0f} ms ({results[s][i]['fully_hidden']:.1%})" for s in names) + " |")
        Path(a.out + ".md").write_text("\n".join(L) + "\n")


if __name__ == "__main__":
    main()
