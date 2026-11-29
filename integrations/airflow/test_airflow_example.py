"""The Airflow example's task function, without Airflow (python -m pytest integrations/airflow)."""
import json
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent))
from scrubpii_dag import protect  # noqa: E402

RECIPE = {"scrubpii_recipe": 1, "tables": {"customers": {"columns": {
    "email": {"action": "hash"}, "zip": {"action": "generalize", "step": "zip3"}, "ssn": {"action": "drop"}}}}}


def setup(tmp_path, header="email,zip,ssn", row="ann@example.com,94110,123-45-6789"):
    (tmp_path / "r.json").write_text(json.dumps(RECIPE))
    (tmp_path / "customers.csv").write_text(f"{header}\n{row}\n")
    return str(tmp_path / "r.json"), str(tmp_path / "customers.csv"), str(tmp_path / "safe.csv")


def test_protects_the_file(tmp_path, monkeypatch):
    monkeypatch.setenv("SCRUBPII_SALT", "s")
    r, i, o = setup(tmp_path)
    assert protect(r, i, o, fast=True) == {"table": "customers", "rows": 1, "columns_in": 3, "columns_out": 2}
    text = Path(o).read_text()
    assert "ann@example.com" not in text and "123-45-6789" not in text and "941**" in text


def test_refuses_without_a_salt(tmp_path, monkeypatch):
    monkeypatch.delenv("SCRUBPII_SALT", raising=False)
    with pytest.raises(ValueError, match="salt"):
        protect(*setup(tmp_path), fast=True)


def test_new_column_fails_and_writes_nothing(tmp_path, monkeypatch):
    monkeypatch.setenv("SCRUBPII_SALT", "s")
    r, i, o = setup(tmp_path, "email,zip,ssn,phone", "ann@example.com,94110,123-45-6789,415-555-0137")
    with pytest.raises(ValueError, match="phone"):
        protect(r, i, o, fast=True)
    assert not Path(o).exists()
