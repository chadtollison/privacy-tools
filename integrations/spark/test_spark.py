"""scrubpii.spark on a local Spark session (python -m pytest integrations/spark; needs pyspark and Java)."""
import json
from pathlib import Path

import pytest

pyspark = pytest.importorskip("pyspark")
from pyspark.sql import SparkSession  # noqa: E402

from scrubpii.recipe import apply_recipe_frame  # noqa: E402
from scrubpii.spark import apply_recipe, redact_columns  # noqa: E402

MODEL = str(Path(__file__).resolve().parents[2] / "models" / "pii-distilbert-v5")
ROWS = [(1, "Call Sarah Johnson at 415-555-0198 or sarah.johnson@example.com", "ann@example.com", "94110", "1985-03-14"),
        (2, "SSN 219-09-9999 on file", "bo@example.org", "10001", "1990-07-02"),
        (3, None, None, None, None),
        (4, "nothing personal here", "cy@example.net", "60601", "2001-12-31")]
COLS = ["id", "notes", "email", "zip", "dob"]


@pytest.fixture(scope="module")
def spark():
    s = (SparkSession.builder.master("local[2]").appName("scrubpii-test")
         .config("spark.sql.execution.arrow.pyspark.enabled", "true")
         .config("spark.ui.enabled", "false").getOrCreate())
    yield s
    s.stop()


@pytest.fixture()
def df(spark):
    return spark.createDataFrame(ROWS, COLS).repartition(2)


def test_redact_columns_rules_only(df):
    out = {r["id"]: r for r in redact_columns(df, ["notes", "email"], fast=True).collect()}
    assert out[1]["notes"] == "Call [PERSON] at [PHONE] or [EMAIL]"
    assert out[2]["notes"] == "SSN [SSN] on file"
    assert out[1]["email"] == "[EMAIL]"
    assert out[3]["notes"] is None and out[4]["notes"] == "nothing personal here"
    assert out[1]["zip"] == "94110"                     # columns not asked for pass through


def test_schema_kept_and_default_is_every_string_column(df):
    safe = redact_columns(df, fast=True, mode="mask")
    assert safe.schema == df.schema
    row = safe.filter("id = 1").first()
    assert "sarah" not in row["notes"].lower() and "@" not in row["email"]


def test_model_on_the_executors(df):
    out = {r["id"]: r["notes"] for r in redact_columns(df, ["notes"], model=MODEL).collect()}
    assert "Sarah" not in out[1] and "415-555-0198" not in out[1] and "[PERSON]" in out[1]
    assert out[4] == "nothing personal here"


def test_same_value_same_fake_in_every_partition(spark):
    d = spark.createDataFrame([(i, "Email sarah.johnson@example.com now") for i in range(40)], ["id", "t"]).repartition(4)
    vals = {r["t"] for r in redact_columns(d, ["t"], mode="fake", fast=True).collect()}
    assert len(vals) == 1 and "sarah.johnson@example.com" not in vals.pop()


def test_token_mode_refused(df):
    with pytest.raises(ValueError):
        redact_columns(df, mode="token")


def test_recipe_matches_pandas(df):
    recipe = {"scrubpii_recipe": 1, "tables": {"customers": {"columns": {
        "id": {"action": "keep"}, "notes": {"action": "scrub"}, "email": {"action": "hash"},
        "zip": {"action": "generalize", "step": "zip3"}, "dob": {"action": "drop"}}}}}
    got = apply_recipe(df, recipe, salt="s", fast=True).orderBy("id").toPandas()
    want = apply_recipe_frame(df.orderBy("id").toPandas(), recipe, salt="s", fast=True)
    assert list(got.columns) == ["id", "notes", "email", "zip"]
    assert json.loads(got.to_json(orient="records")) == json.loads(want.to_json(orient="records"))
    assert got["zip"][0] == "941**" and "[PERSON]" in got["notes"][0]


def test_recipe_refuses_an_unlisted_column(df):
    recipe = {"scrubpii_recipe": 1, "tables": {"t": {"columns": {"id": {"action": "keep"}}}}}
    with pytest.raises(ValueError, match="not in the recipe"):
        apply_recipe(df, recipe)
