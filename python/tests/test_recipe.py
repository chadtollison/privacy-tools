"""scrubpii.recipe against tests/fixtures/recipe.json, the browser's output (recipe.js).

Scrub runs rules only here (fast=True), the same as the fixture.
"""
import json
import subprocess
import sys
from pathlib import Path

import pytest

from scrubpii.recipe import apply_recipe, check_recipe, coverage, hash_value, mask_value, table_name

FIX = json.loads((Path(__file__).resolve().parents[2] / "tests" / "fixtures" / "recipe.json").read_text(encoding="utf-8"))
T = FIX["table"]


@pytest.mark.parametrize("case", FIX["cases"], ids=[c["name"] for c in FIX["cases"]])
def test_same_as_the_browser(case):
    if "error" in case:
        with pytest.raises(ValueError) as e:
            apply_recipe(case["recipe"], T["cols"], T["rows"], salt=case["salt"], table=T["name"], fast=True)
        assert str(e.value).startswith(case["error"])
        return
    cols, rows, _ = apply_recipe(case["recipe"], T["cols"], T["rows"], salt=case["salt"], table=T["name"], fast=True)
    assert cols == case["expect"]["cols"]
    assert rows == case["expect"]["rows"]


def test_hash_matches_the_safe_view_sql():
    import hashlib
    assert hash_value("  Ann@Example.com ", "s", "lower") == hashlib.sha256(b"sann@example.com").hexdigest()
    assert hash_value("  AbC123 ", "s") == hashlib.sha256(b"sAbC123").hexdigest()


def test_case_sensitive_ids_stay_apart():
    # Review finding (Nov 2026): lowercasing every hash merged "AbC123" and "abc123".
    assert hash_value("AbC123", "s") != hash_value("abc123", "s")
    assert hash_value("Ann@Example.com", "s", "lower") == hash_value("ann@example.com", "s", "lower")
    bad = {"scrubpii_recipe": 1, "tables": {"t": {"columns": {"id": {"action": "keep", "normalize": "lower"}}}}}
    assert check_recipe(bad)
    assert hash_value("", "s") == "" and hash_value(None, "s") == ""


def test_masks():
    assert mask_value("ann@example.com", "EMAIL") == "***@example.com"
    assert mask_value("no-at-sign", "EMAIL") == "***@"
    assert mask_value("(415) 555-0137", "PHONE") == "****0137"
    assert mask_value("", "PHONE") == ""


def test_check_and_coverage():
    assert check_recipe([]) == ["a recipe is a JSON object"]
    assert len(check_recipe({"scrubpii_recipe": 1, "unlisted": "maybe", "tables": {}})) == 2
    r = {"scrubpii_recipe": 1, "tables": {"t": {"columns": {"a": {"action": "keep"}, "gone": {"action": "drop"}}}}}
    assert coverage(r, "t", ["a", "new"]) == {"unlisted": ["new"], "missing": ["gone"]}


def test_table_name():
    assert table_name("exports/Customer Export (May).csv") == "customer_export_may"
    assert table_name("2024.csv") == "t_2024"


def _cli(*args, env=None):
    return subprocess.run([sys.executable, "-m", "scrubpii.cli", "recipe", *args], capture_output=True, text=True, env=env)


def test_cli_run_and_check(tmp_path):
    recipe = {"scrubpii_recipe": 1, "salt_env": "MY_SALT", "tables": {"people": {"columns": {
        "email": {"action": "hash"}, "zip": {"action": "generalize", "step": "zip3"}, "ssn": {"action": "drop"}, "note": {"action": "scrub"}}}}}
    rp = tmp_path / "recipe.json"
    rp.write_text(json.dumps(recipe))
    data = tmp_path / "people.csv"
    data.write_text('email,zip,ssn,note\nann@example.com,94110,123-45-6789,"mail ann@example.com, thanks"\n')
    import os
    env = {**os.environ, "MY_SALT": "pepper"}
    out = tmp_path / "safe.csv"
    r = _cli("run", str(rp), str(data), "-o", str(out), "--fast", env=env)
    assert r.returncode == 0, r.stderr
    lines = out.read_text().splitlines()
    assert lines[0] == "email,zip,note"
    assert lines[1] == f"{hash_value('ann@example.com', 'pepper')},941**,\"mail [EMAIL], thanks\""
    assert _cli("check", str(rp), str(data)).returncode == 0
    data.write_text("email,zip,ssn,note,phone\n")
    r = _cli("check", str(rp), str(data))
    assert r.returncode == 1 and "people.phone" in r.stdout
    other = tmp_path / "orders.csv"
    other.write_text("id\n1\n")
    r = _cli("check", str(rp), str(data), str(other))
    assert r.returncode == 1 and "people.phone" in r.stdout
    r = _cli("run", str(rp), str(data), "--fast", env=env)
    assert r.returncode == 1 and "phone" in r.stderr
    rp.write_text(json.dumps({**recipe, "scrubpii_recipe": 9}))
    assert _cli("run", str(rp), str(data)).returncode == 2


@pytest.mark.parametrize("lib", ["pandas", "polars"])
def test_dataframes_match_the_rows_api(lib):
    mod = pytest.importorskip(lib)
    from scrubpii.recipe import apply_recipe_frame
    case = FIX["cases"][0]
    df = mod.DataFrame({c: [r[j] for r in T["rows"]] for j, c in enumerate(T["cols"])})
    out = apply_recipe_frame(df, case["recipe"], salt=case["salt"], table=T["name"], fast=True)
    assert list(out.columns) == case["expect"]["cols"]
    rows = [list(r) for r in (out.iter_rows() if lib == "polars" else out.itertuples(index=False, name=None))]
    assert rows == case["expect"]["rows"]


def test_dataframe_missing_values_are_empty():
    pd = pytest.importorskip("pandas")
    from scrubpii.recipe import apply_recipe_frame
    r = {"scrubpii_recipe": 1, "tables": {"t": {"columns": {"a": {"action": "keep"}, "b": {"action": "hash"}}}}}
    out = apply_recipe_frame(pd.DataFrame({"a": [None, 1.5], "b": [float("nan"), "x"]}), r, salt="s")
    assert out["a"].tolist() == ["", "1.5"] and out["b"].tolist() == ["", hash_value("x", "s")]
