# Plug-ins

Ways to run the same protection in a data pipeline that the
[Data Map](https://chadtollison.github.io/privacy-tools/data-map/) shows in the browser. Each one reads
what the Data Map writes: `meta.scrubpii` in a dbt `schema.yml`, or a `scrubpii_recipe.json`.

| Folder | What it is | Tested by |
| --- | --- | --- |
| [`dbt-scrubpii/`](dbt-scrubpii/) | dbt package. `{{ scrubpii.safe_select(ref('customers')) }}` builds the SELECT from `meta.scrubpii` (hash, mask, generalize, scrub, drop), and fails the build when a column has no classification. Hashing dispatches for DuckDB, Postgres, Snowflake and BigQuery; the date steps use DuckDB functions. | `test_dbt.py`: dbt-duckdb builds the integration project and its output must match `scrubpii recipe run` column for column. |
| [`airflow/`](airflow/) | Example DAG: a daily task that applies a recipe to an export and writes the protected copy all at once, or fails when a new column appears. | `test_airflow_example.py` runs the task function without Airflow. |
| [`../.pre-commit-hooks.yaml`](../.pre-commit-hooks.yaml) | pre-commit hooks: `scrubpii` (rules only, fast), `scrubpii-model` (with the AI model) and `scrubpii-recipe-check`. | CI runs `pre-commit try-repo` on a file with an email in it and expects the hook to fail. |

pandas and Polars DataFrames are handled in the package itself: `scrubpii.recipe.apply_recipe_frame`.

## dbt

```yaml
# packages.yml
packages:
  - git: "https://github.com/chadtollison/privacy-tools.git"
    subdirectory: "integrations/dbt-scrubpii"
    revision: main
```

```sql
-- models/customers_safe.sql
{{ scrubpii.safe_select(ref('customers')) }}
```

Paste the Data Map's dbt `schema.yml` into your project, and pass the salt at run time:
`dbt build --vars '{scrubpii_salt: "..."}'`. Free text gets the format rules (emails, SSNs, card and phone
numbers); names inside text need the Python package (`scrubpii recipe run`).

## pre-commit

```yaml
# .pre-commit-config.yaml
repos:
  - repo: https://github.com/chadtollison/privacy-tools
    rev: main
    hooks:
      - id: scrubpii
      - id: scrubpii-recipe-check
        args: [scrubpii_recipe.json]
        files: ^exports/
```

`scrubpii-recipe-check` needs scrubpii 0.8.0 or later.
