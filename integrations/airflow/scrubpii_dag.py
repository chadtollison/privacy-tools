"""Airflow example: protect a nightly export with a Data Map recipe before it leaves.

Copy this file into your dags/ folder and set three Airflow Variables:
  scrubpii_recipe   path to scrubpii_recipe.json (from the privacy-tools Data Map)
  scrubpii_input    the raw export, e.g. /data/exports/customers.csv
  scrubpii_output   where the protected copy goes
and the salt as an environment variable on the workers (SCRUBPII_SALT, or the name
the recipe's "salt_env" gives). Needs: pip install scrubpii

The task fails, and nothing is written, when the export has a column the recipe
doesn't cover: a new column has to be classified before it ships.
"""
import json
import os
from datetime import datetime


def protect(recipe_path: str, input_path: str, output_path: str, fast: bool = False) -> dict:
    """Apply the recipe to one file. Returns counts for the task log (no values)."""
    from scrubpii.recipe import apply_recipe, check_recipe, pick_table, read_table, table_name, write_table

    with open(recipe_path, encoding="utf-8") as f:
        recipe = json.load(f)
    problems = check_recipe(recipe)
    if problems:
        raise ValueError("bad recipe: " + "; ".join(problems))
    table = pick_table(recipe, table_name(input_path))
    if not table:
        raise ValueError(f"{input_path}: no matching table in the recipe ({', '.join(recipe['tables'])})")
    salt = os.environ.get(recipe.get("salt_env") or "SCRUBPII_SALT", "")
    if not salt:
        raise ValueError(f"set {recipe.get('salt_env') or 'SCRUBPII_SALT'} on the workers: hashes without a secret salt can be reversed by guessing")
    cols, rows = read_table(input_path)
    out_cols, out_rows, _ = apply_recipe(recipe, cols, rows, salt=salt, table=table, fast=fast)
    tmp = output_path + ".tmp"
    write_table(out_cols, out_rows, tmp, "jsonl" if output_path.endswith((".jsonl", ".ndjson")) else "csv")
    os.replace(tmp, output_path)   # all or nothing
    return {"table": table, "rows": len(out_rows), "columns_in": len(cols), "columns_out": len(out_cols)}


try:
    from airflow.decorators import dag, task
    from airflow.models import Variable
except ImportError:   # not running inside Airflow: protect() can still be imported and tested
    dag = None

if dag is not None:
    @dag(schedule="@daily", start_date=datetime(2026, 1, 1), catchup=False, tags=["privacy", "scrubpii"])
    def scrubpii_protect_export():
        @task
        def check_and_protect() -> dict:
            return protect(Variable.get("scrubpii_recipe"), Variable.get("scrubpii_input"), Variable.get("scrubpii_output"))

        check_and_protect()

    scrubpii_protect_export()
