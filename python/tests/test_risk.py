"""scrubpii.risk gives the same numbers as risk.js (tests/fixtures/risk.json)."""
import json
from pathlib import Path

import pytest

from scrubpii.risk import apply_steps, assess, generalize, quasi_kind, suggest, table_from_rows

F = json.loads((Path(__file__).resolve().parents[2] / "tests" / "fixtures" / "risk.json").read_text())


@pytest.mark.parametrize("value,step,want", F["generalize"])
def test_generalize(value, step, want):
    assert generalize(value, step) == want


@pytest.mark.parametrize("name,values,want", F["quasiKind"])
def test_quasi_kind(name, values, want):
    assert quasi_kind(name, values) == want


@pytest.mark.parametrize("case", F["assess"], ids=lambda c: c["name"])
def test_assess(case):
    a = assess(case["table"], case["qi"], steps=case["steps"], sensitive=case["sensitive"], k=case["k"])
    assert {key: a[key] for key in case["expect"]} == case["expect"]


@pytest.mark.parametrize("case", F["suggest"], ids=lambda c: c["name"])
def test_suggest(case):
    s = suggest(case["table"], case["qi"], k=case["k"], sensitive=case["sensitive"])
    got = {"steps": s["steps"], "plan": [[p["column"], p["step"], p["atRisk"]] for p in s["plan"]], "reached": s["reached"],
           "dropRows": s["dropRows"], "atRisk": s["result"]["atRisk"], "k": s["result"]["k"]}
    assert got == case["expect"]


def test_apply_steps_drops_and_generalizes():
    t = {"cols": ["zip", "dob", "plan"], "rows": [["02138", "1965-07-31", "pro"]]}
    assert apply_steps(t, {"zip": "zip3", "dob": "drop"}) == {"cols": ["zip", "plan"], "rows": [["021**", "pro"]]}


def test_rows_and_dataframes():
    t = table_from_rows([{"zip": "02138", "age": 34}, {"zip": None, "sex": "F"}])
    assert t == {"cols": ["zip", "age", "sex"], "rows": [["02138", "34", ""], ["", "", "F"]]}
    pd = pytest.importorskip("pandas")
    from scrubpii.risk import table_from_dataframe
    df = pd.DataFrame({"zip": ["02138", None], "age": [34.0, float("nan")]})
    assert table_from_dataframe(df)["rows"] == [["02138", "34.0"], ["", ""]]


def test_errors():
    with pytest.raises(ValueError, match="no column named b"):
        assess({"cols": ["a"], "rows": []}, ["b"])
