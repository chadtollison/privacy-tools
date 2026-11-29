"""Tests for the quality gate (python -m pytest -q training/test_gate.py)."""
import copy
import json

import pytest

import gate


def report(fh=0.98, cp=0.99, items=1000, person=(800, 0.99), card=(12, 0.9), name="scrubpii"):
    r = {"items": items, "fully_hidden": fh, "char_precision": cp, "strict_f1": 0.98,
         "by_type": {"PERSON": {"items": person[0], "fully_hidden": person[1], "caught": 1, "covered_90": 1, "missed": 1, "exposed_chars": 3},
                     "CREDIT_CARD": {"items": card[0], "fully_hidden": card[1], "caught": 1, "covered_90": 1, "missed": 1, "exposed_chars": 3}}}
    return {"meta": {}, "results": {"set A": {name: r, "Microsoft Presidio (English setup)": copy.deepcopy(r)},
                                    "set B": {name: copy.deepcopy(r)}}}


def run(base, new, **kw):
    return gate.compare(gate.slim(base, "scrubpii"), gate.slim(new, "scrubpii"), **kw)


def test_same_scores_pass():
    rows, failures = run(report(), report())
    assert failures == [] and all(ok for *_, ok in rows)


def test_better_scores_pass():
    assert run(report(), report(fh=0.99, cp=0.995))[1] == []


def test_drop_within_tolerance_passes():
    assert run(report(fh=0.980), report(fh=0.9785))[1] == []


def test_exact_tolerance_edge_passes():
    assert run(report(fh=0.980), report(fh=0.978))[1] == []


def test_drop_beyond_tolerance_fails():
    failures = run(report(fh=0.98), report(fh=0.975))[1]
    assert len(failures) == 2 and "fully hidden fell from 98.0% to 97.5%" in failures[0]


def test_precision_drop_fails():
    # Redacting more text can raise fully hidden; precision stops that from passing.
    failures = run(report(), report(fh=1.0, cp=0.9))[1]
    assert failures and all("char precision" in f for f in failures)


def test_type_drop_fails_even_when_total_holds():
    failures = run(report(), report(person=(800, 0.95)))[1]
    assert any("PERSON" in f for f in failures)


def test_small_types_are_not_checked_one_by_one():
    assert run(report(), report(card=(12, 0.5)))[1] == []


def test_missing_dataset_fails():
    new = report()
    del new["results"]["set B"]
    failures = run(report(), new)[1]
    assert any("set B: missing" in f for f in failures)


def test_changed_test_set_fails():
    failures = run(report(), report(items=999))[1]
    assert any("test set changed" in f for f in failures)


def test_missing_type_fails():
    new = report()
    del new["results"]["set A"]["scrubpii"]["by_type"]["PERSON"]
    assert any("PERSON is missing" in f for f in run(report(), new)[1])


def test_system_found_by_prefix():
    s = gate.slim(report(name="scrubpii (../models/pii-distilbert-v5)"), "scrubpii")
    assert s["set A"]["fully_hidden"] == 0.98


def test_ambiguous_or_absent_system_is_an_error():
    r = report()
    r["results"]["set A"]["scrubpii v2"] = r["results"]["set A"]["scrubpii"]
    del r["results"]["set A"]["scrubpii"]
    r["results"]["set A"]["scrubpii v3"] = r["results"]["set A"]["scrubpii v2"]
    with pytest.raises(SystemExit):
        gate.slim(r, "scrubpii")
    with pytest.raises(SystemExit):
        gate.slim(report(), "nobody")


def test_write_then_check_round_trip(tmp_path):
    new = tmp_path / "new.json"
    new.write_text(json.dumps(report()))
    base = tmp_path / "base.json"
    assert gate.main(["--new", str(new), "--write", str(base)]) == 0
    saved = json.loads(base.read_text())
    assert "datasets" in saved and saved["datasets"]["set A"]["by_type"]["PERSON"]["items"] == 800
    summary = tmp_path / "summary.md"
    assert gate.main(["--new", str(new), "--baseline", str(base), "--summary", str(summary)]) == 0
    assert "Every dataset hides at least as much" in summary.read_text()
    worse = tmp_path / "worse.json"
    worse.write_text(json.dumps(report(fh=0.9)))
    assert gate.main(["--new", str(worse), "--baseline", str(base)]) == 1


def test_full_report_can_be_the_baseline(tmp_path):
    new = tmp_path / "new.json"
    new.write_text(json.dumps(report()))
    assert gate.main(["--new", str(new), "--baseline", str(new)]) == 0


def test_the_committed_benchmark_passes_against_itself():
    # The real report format, so a change to compare.py's output can't break the gate unnoticed.
    from pathlib import Path
    real = Path(__file__).resolve().parent.parent / "benchmarks" / "compare.json"
    assert gate.main(["--new", str(real), "--baseline", str(real)]) == 0


def test_different_texts_with_the_same_item_count_fail():
    base, new = report(), report()
    for r, fp in ((base, "aaaa"), (new, "bbbb")):
        for systems in r["results"].values():
            for x in systems.values():
                x["fingerprint"] = fp
    failures = run(base, new)[1]
    assert sum("test set changed" in f for f in failures) == 2


def test_fingerprint_is_kept_in_the_slim_baseline_and_optional():
    r = report()
    r["results"]["set A"]["scrubpii"]["fingerprint"] = "abc"
    s = gate.slim(r, "scrubpii")
    assert s["set A"]["fingerprint"] == "abc" and "fingerprint" not in s["set B"]
    assert run(report(), r)[1] == []   # an old baseline without fingerprints still works


def test_fingerprint_changes_with_texts_or_labels():
    import pii_data
    a = [("Call Ann", [(5, 8, "PERSON")])]
    assert pii_data.fingerprint(a) == pii_data.fingerprint([("Call Ann", [(5, 8, "PERSON")])])
    assert pii_data.fingerprint(a) != pii_data.fingerprint([("Call Ann", [(5, 8, "NAME")])])
    assert pii_data.fingerprint(a) != pii_data.fingerprint([("Call Bob", [(5, 8, "PERSON")])])
