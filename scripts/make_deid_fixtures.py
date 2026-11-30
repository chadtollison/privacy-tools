"""Writes tests/fixtures/deid/from-python.*: a file de-identified by scrubpii and its key,
which tests/deid.test.mjs opens with the web page's code.   python scripts/make_deid_fixtures.py"""
from pathlib import Path

from scrubpii import deid

DIR = Path(__file__).resolve().parents[1] / "tests" / "fixtures" / "deid"
out, payload, _ = deid.deidentify_bytes("from-python.txt", (DIR / "original.txt").read_bytes(), fast=True)
(DIR / "from-python.deidentified.txt").write_bytes(out)
(DIR / "from-python.key.json").write_text(deid.lock_key(payload, "fixture passphrase"), encoding="utf-8")
print(f"from-python: {len(payload['entries'])} values")
