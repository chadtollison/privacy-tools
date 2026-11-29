"""The scrubpii dbt package, run with dbt-duckdb on the Data Map's sample customers.

    pip install dbt-duckdb pytest ./python && python -m pytest -q integrations/dbt-scrubpii/test_dbt.py

The safe model must match `scrubpii recipe run` (the Data Map's recipe for the same
schema.yml) on every hashed, masked and generalized column.
"""
import csv
import json
import os
import re
import shutil
import subprocess
from pathlib import Path

import duckdb
import pytest

from scrubpii.recipe import apply_recipe, mask_value
from scrubpii.risk import generalize

HERE = Path(__file__).resolve().parent / "integration_tests"


@pytest.fixture(scope="module")
def db(tmp_path_factory):
    if not shutil.which("dbt"):
        pytest.skip("dbt is not installed (pip install dbt-duckdb)")
    path = tmp_path_factory.mktemp("dbt") / "test.duckdb"
    env = {**os.environ, "DBT_DUCKDB_PATH": str(path), "DBT_PROFILES_DIR": str(HERE), "DBT_SEND_ANONYMOUS_USAGE_STATS": "false", "DO_NOT_TRACK": "1"}
    for cmd in (["dbt", "deps"], ["dbt", "build"]):
        r = subprocess.run(cmd, cwd=HERE, env=env, capture_output=True, text=True)
        assert r.returncode == 0, r.stdout[-4000:] + r.stderr[-2000:]
    con = duckdb.connect(str(path), read_only=True)
    yield con
    con.close()


def table(con, name):
    cur = con.execute(f'select * from "{name}"')
    cols = [d[0] for d in cur.description]
    return cols, [["" if v is None else str(v) for v in r] for r in cur.fetchall()]


def test_matches_the_python_recipe(db):
    recipe = json.loads((HERE / "scrubpii_recipe.json").read_text())
    with open(HERE / "seeds" / "raw_customers.csv", newline="") as f:
        raw = list(csv.reader(f))
    want_cols, want_rows, _ = apply_recipe(recipe, raw[0], raw[1:], salt="test-salt", table="customers", fast=True)
    cols, rows = table(db, "customers_safe")
    assert cols == want_cols
    assert len(rows) == len(want_rows) == len(raw) - 1
    spec = recipe["tables"]["customers"]["columns"]
    order = {r[cols.index("customer_id")]: r for r in rows}
    for w in want_rows:
        got = order[w[want_cols.index("customer_id")]]
        for j, c in enumerate(cols):
            if spec[c]["action"] in ("hash", "mask", "generalize", "keep"):
                assert got[j] == w[j], (c, got[j], w[j])


def test_scrub_leaves_no_formats(db):
    cols, rows = table(db, "customers_safe")
    j = cols.index("notes")
    for r in rows:
        assert not re.search(r"@\w|\d{3}-\d{2}-\d{4}|\(\d{3}\) \d{3}-\d{4}", r[j]), r[j]


def test_every_step_matches_scrubpii(db):
    cols, (row,) = table(db, "steps_check")
    got = dict(zip(cols, row))
    for c, v, step in [("zip3", "94110-1234", "zip3"), ("zip2", "94110", "zip2"), ("year", "1957-01-14", "year"),
                       ("month", "1957-01-14", "month"), ("decade", "1957-01-14", "decade"), ("band10", "67", "band10"),
                       ("band5", "1,234", "band5"), ("dropped", "x", "drop")]:
        assert got[c] == generalize(v, step), c
    for c, v, t in [("m_email", "ann@example.com", "EMAIL"), ("m_ip", "203.0.113.42", "IP_ADDRESS"),
                    ("m_card", "4111 1111 1111 1111", "CREDIT_CARD"), ("m_person", "Maria Lopez", "PERSON"), ("m_other", "AB-12", None)]:
        assert got[c] == mask_value(v, t), c
    assert got["scrubbed"] == "mail [EMAIL], SSN [SSN], call [PHONE]"


def test_unclassified_column_fails_the_build(tmp_path):
    if not shutil.which("dbt"):
        pytest.skip("dbt is not installed")
    proj = tmp_path / "p"
    shutil.copytree(HERE, proj, ignore=shutil.ignore_patterns("target", "dbt_packages", "logs", "*.duckdb"))
    (proj / "packages.yml").write_text(f"packages:\n  - local: {HERE.parent}\n")
    schema = (proj / "models" / "schema.yml").read_text()
    (proj / "models" / "schema.yml").write_text(re.sub(r"      - name: plan\n(        .*\n)*", "", schema))
    env = {**os.environ, "DBT_DUCKDB_PATH": str(tmp_path / "t.duckdb"), "DBT_PROFILES_DIR": str(proj), "DBT_SEND_ANONYMOUS_USAGE_STATS": "false", "DO_NOT_TRACK": "1"}
    subprocess.run(["dbt", "deps"], cwd=proj, env=env, capture_output=True, check=True)
    r = subprocess.run(["dbt", "build", "--select", "+customers_safe"], cwd=proj, env=env, capture_output=True, text=True)
    assert r.returncode != 0 and "customers.plan has no meta.scrubpii" in r.stdout
