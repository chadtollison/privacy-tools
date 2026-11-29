"""Run the Data Map's safe-view SQL in DuckDB over the three sample files.

    pip install duckdb pytest && python -m pytest -q tests/test_data_map_sql.py

The page runs the same SQL with duckdb-wasm; here the Python build of DuckDB checks
that every view parses and runs, keeps every row, hashes join keys the same way on
both sides, and leaves no email, SSN or phone number from the input in the output.
"""
import hashlib
import json
import re
import sqlite3
import subprocess
from pathlib import Path

import duckdb
import pytest

ROOT = Path(__file__).resolve().parents[1]
SAMPLES = ROOT / "data-map" / "samples"
SALT = "test-salt"


@pytest.fixture(scope="module")
def run(tmp_path_factory):
    tmp = tmp_path_factory.mktemp("dm")
    con = duckdb.connect()
    # Every table as text, the way the page loads it.
    sources = {
        "customers": f"read_csv('{SAMPLES / 'customers.csv'}', all_varchar = true, header = true)",
        "orders": f"(SELECT * FROM read_parquet('{SAMPLES / 'orders.parquet'}'))",
    }
    db = sqlite3.connect(SAMPLES / "clinic.sqlite")
    for (name,) in db.execute("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'"):
        cur = db.execute(f'SELECT * FROM "{name}"')
        cols = [d[0] for d in cur.description]
        defs = ", ".join('"%s" VARCHAR' % c for c in cols)
        con.execute(f"CREATE TABLE src_{name} ({defs})")
        con.executemany(f"INSERT INTO src_{name} VALUES ({', '.join('?' * len(cols))})", [[None if v is None else str(v) for v in r] for r in cur])
        sources[name] = f"src_{name}"
    args = []
    for name, src in sources.items():
        con.execute(f'CREATE TABLE "{name}" AS SELECT CAST(COLUMNS(*) AS VARCHAR) FROM {src}')
        path = tmp / f"{name}.csv"
        con.execute(f"COPY \"{name}\" TO '{path}' (FORMAT csv, HEADER true)")
        args.append(f"{name}={path}")
    out = subprocess.run(["node", str(ROOT / "tests" / "data_map_sql.mjs"), SALT, *args], capture_output=True, text=True, check=True, cwd=ROOT)
    res = json.loads(out.stdout)
    for stmt in res["sql"].split(";\n"):
        if re.sub(r"--[^\n]*", "", stmt).strip():
            con.execute(stmt)
    res["con"] = con
    return res


def rows(con, sql):
    return con.execute(sql).fetchall()


def test_every_view_runs_and_keeps_every_row(run):
    con = run["con"]
    for name in run["cols"]:
        assert rows(con, f'SELECT count(*) FROM "{name}_safe"') == rows(con, f'SELECT count(*) FROM "{name}"'), name


def test_joins_found_and_still_work_after_hashing(run):
    rel = {(r["from"][0], r["from"][1], r["to"][0], r["to"][1]) for r in run["relations"]}
    assert ("orders", "customer_id", "customers", "customer_id") in rel
    assert ("visits", "patient_id", "patients", "patient_id") in rel
    assert len(rel) == 2, rel  # row numbers that overlap by chance are not joins
    con = run["con"]
    for a, ac, b, bc in rel:
        before = rows(con, f'SELECT count(*) FROM "{a}" x JOIN "{b}" y ON x."{ac}" = y."{bc}"')
        after = rows(con, f'SELECT count(*) FROM "{a}_safe" x JOIN "{b}_safe" y ON x."{ac}" = y."{bc}"')
        assert before == after and before[0][0] > 0, (a, b)


def test_hashes_are_salted_sha256(run):
    con = run["con"]
    (h,), = rows(con, 'SELECT email FROM customers_safe LIMIT 1')
    assert re.fullmatch(r"[0-9a-f]{64}", h)
    (raw,), = rows(con, 'SELECT email FROM customers LIMIT 1')
    assert h == hashlib.sha256((SALT + raw.strip().lower()).encode()).hexdigest()


def test_no_identifier_survives(run):
    con = run["con"]
    patterns = {
        "email": r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}",
        "ssn": r"\b\d{3}-\d{2}-\d{4}\b",
        "phone": r"\(?\d{3}\)?[ .-]?\d{3}[ .-]\d{4}",
        "card": r"\b(?:\d[ -]?){13,19}\b",
    }
    for name, cols in run["cols"].items():
        for col, c in cols.items():
            if c["action"] == "drop":
                assert col not in [d[0] for d in con.execute(f'SELECT * FROM "{name}_safe" LIMIT 0').description]
                continue
            if c["action"] == "keep":
                continue
            for (v,) in rows(con, f'SELECT CAST("{col}" AS VARCHAR) FROM "{name}_safe"'):
                if v is None or c["action"] == "hash":
                    continue
                for kind, p in patterns.items():
                    assert not re.search(p, v), f"{name}.{col} ({c['action']}) still has a {kind}: {v!r}"


def test_masks_and_generalizations_have_the_right_shape(run):
    con = run["con"]
    for name, cols in run["cols"].items():
        for col, c in cols.items():
            vals = [v for (v,) in rows(con, f'SELECT CAST("{col}" AS VARCHAR) FROM "{name}_safe"') if v is not None] if c["action"] not in ("drop",) else []
            if c["action"] == "mask" and c["type"] in ("PHONE", "CREDIT_CARD"):
                assert all(re.fullmatch(r"\*{4}\d{4}", v) for v in vals), (name, col, vals[:3])
            if c["action"] == "generalize" and c["step"] == "zip3":
                assert all(re.fullmatch(r"\d{3}\*\*", v) for v in vals), (name, col, vals[:3])
            if c["action"] == "generalize" and c["step"] == "year":
                assert all(re.fullmatch(r"(19|20)\d\d", v) for v in vals), (name, col, vals[:3])
            if c["action"] == "generalize" and c["step"] == "decade":
                assert all(re.fullmatch(r"(19|20)\d0s", v) for v in vals), (name, col, vals[:3])
            if c["action"] == "generalize" and (c["step"] or "").startswith("band"):
                assert all(re.fullmatch(r"-?\d+--?\d+", v) for v in vals), (name, col, vals[:3])


def test_scrub_keeps_the_text(run):
    con = run["con"]
    scrubbed = [(n, c) for n, cols in run["cols"].items() for c, x in cols.items() if x["action"] == "scrub"]
    assert scrubbed
    for n, c in scrubbed:
        (kept,), = rows(con, f'SELECT count(*) FROM "{n}_safe" WHERE length("{c}") > 0')
        (before,), = rows(con, f'SELECT count(*) FROM "{n}" WHERE length("{c}") > 0')
        assert kept == before
