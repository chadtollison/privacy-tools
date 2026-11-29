"""Quality gate: fail when scrubpii hides less personal data than the baseline.

    python training/gate.py --new benchmarks/gate.json --baseline benchmarks/gate-baseline.json
    python training/gate.py --new benchmarks/gate.json --write benchmarks/gate-baseline.json

The headline is strict: "fully hidden" is the share of marked items with every
character redacted. A change to the model or the rules that lowers it on any
dataset by more than --tolerance points fails the build. Character precision is
checked too (redacting everything would hide every item), with --precision-tolerance.
Types with at least --min-items items are checked one by one with a looser
tolerance, so a loss on one type can't hide behind gains on another.

The scores are deterministic (same rows, same model, same rules), so any drop is
a real change. If a drop is intended, rerun with --write and commit the new
baseline in the same pull request, so the trade-off is reviewed, not hidden.

Both files may be full reports from training/compare.py ({"results": {dataset:
{system: scores}}}) or the slim baseline this script writes.
"""
import argparse
import json
import sys
from pathlib import Path


def slim(report, system):
    """{dataset: {"fully_hidden", "char_precision", "items", "by_type": {type: {"items", "fully_hidden"}}}}."""
    if "datasets" in report:
        return report["datasets"]
    out = {}
    for ds, systems in report["results"].items():
        r = systems.get(system)
        if r is None:
            matches = [n for n in systems if n.startswith(system)]
            if len(matches) != 1:
                raise SystemExit(f"{ds}: no results for system {system!r} (have {sorted(systems)})")
            r = systems[matches[0]]
        out[ds] = {"items": r["items"], "fully_hidden": r["fully_hidden"], "char_precision": r["char_precision"],
                   "by_type": {t: {"items": b["items"], "fully_hidden": b["fully_hidden"]} for t, b in r["by_type"].items()}}
        if r.get("fingerprint"):
            out[ds]["fingerprint"] = r["fingerprint"]
    return out


def compare(base, new, tolerance=0.002, precision_tolerance=0.005, type_tolerance=0.02, min_items=50):
    """Return (rows, failures). Each row: (dataset, what, baseline, new, ok)."""
    rows, failures = [], []

    def check(ds, what, b, n, tol):
        ok = n >= b - tol - 1e-9
        rows.append((ds, what, b, n, ok))
        if not ok:
            failures.append(f"{ds}: {what} fell from {b:.1%} to {n:.1%} (allowed drop {tol:.1%})")

    for ds, b in base.items():
        n = new.get(ds)
        if n is None:
            failures.append(f"{ds}: missing from the new run, so it can't be checked")
            rows.append((ds, "fully hidden", b["fully_hidden"], None, False))
            continue
        if b.get("fingerprint") and n.get("fingerprint") and b["fingerprint"] != n["fingerprint"]:
            failures.append(f"{ds}: the test set changed (different texts or labels than the baseline's); "
                            "pin the dataset revision in training/pii_data.py, or rerun with --write if that is intended")
        elif n["items"] != b["items"]:
            failures.append(f"{ds}: the test set changed ({b['items']} items before, {n['items']} now); "
                            "rerun with --write if that is intended")
        check(ds, "fully hidden", b["fully_hidden"], n["fully_hidden"], tolerance)
        check(ds, "char precision", b["char_precision"], n["char_precision"], precision_tolerance)
        for t, bt in sorted(b.get("by_type", {}).items()):
            if bt["items"] < min_items:
                continue
            nt = n.get("by_type", {}).get(t)
            if nt is None:
                failures.append(f"{ds}: type {t} is missing from the new run")
                continue
            check(ds, f"fully hidden, {t}", bt["fully_hidden"], nt["fully_hidden"], type_tolerance)
    return rows, failures


def markdown(rows, failures):
    L = ["## Quality gate (strict: every character hidden)", "",
         "| Dataset | Check | Baseline | This run | |", "|---|---|---:|---:|---|"]
    for ds, what, b, n, ok in rows:
        if what.startswith("fully hidden,") and ok and n is not None and abs(n - b) < 0.0005:
            continue   # unchanged per-type rows would drown the table
        L.append(f"| {ds} | {what} | {b:.1%} | {'–' if n is None else f'{n:.1%}'} | {'ok' if ok else '**FAIL**'} |")
    L.append("")
    L += [f"- {f}" for f in failures] or ["Every dataset hides at least as much as the baseline."]
    return "\n".join(L) + "\n"


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--new", required=True, help="report from training/compare.py")
    ap.add_argument("--baseline", help="baseline to compare against")
    ap.add_argument("--write", help="write the new run as the baseline to this path and exit")
    ap.add_argument("--system", default="scrubpii", help="which system in the report is scrubpii")
    ap.add_argument("--tolerance", type=float, default=0.002, help="allowed drop in fully hidden (0.002 = 0.2 points)")
    ap.add_argument("--precision-tolerance", type=float, default=0.005)
    ap.add_argument("--type-tolerance", type=float, default=0.02)
    ap.add_argument("--min-items", type=int, default=50)
    ap.add_argument("--summary", help="also append the table to this file (e.g. $GITHUB_STEP_SUMMARY)")
    a = ap.parse_args(argv)
    new = slim(json.loads(Path(a.new).read_text()), a.system)
    if a.write:
        Path(a.write).write_text(json.dumps({"note": "Baseline for training/gate.py. Regenerate with --write only "
                                             "when a drop is intended, and say why in the pull request.",
                                             "datasets": new}, indent=1, sort_keys=True) + "\n")
        print(f"wrote {a.write} ({len(new)} datasets)")
        return 0
    if not a.baseline:
        ap.error("--baseline or --write is required")
    base = slim(json.loads(Path(a.baseline).read_text()), a.system)
    rows, failures = compare(base, new, a.tolerance, a.precision_tolerance, a.type_tolerance, a.min_items)
    md = markdown(rows, failures)
    print(md)
    if a.summary:
        with open(a.summary, "a") as f:
            f.write(md)
    if failures:
        print(f"::error::Quality gate failed: {len(failures)} check(s) fell below the baseline", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
