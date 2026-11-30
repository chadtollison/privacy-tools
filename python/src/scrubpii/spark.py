"""scrubpii for Apache Spark DataFrames (PySpark 3.4 or later).

    from scrubpii.spark import redact_columns, apply_recipe

    safe = redact_columns(df, ["notes", "email"])                 # model + rules
    safe = redact_columns(df, fast=True)                          # rules only, every string column
    safe = apply_recipe(df, json.load(open("scrubpii_recipe.json")), salt=os.environ["SCRUBPII_SALT"])

Both run on the executors with mapInPandas, a batch of rows at a time, so the
model loads once per Python worker and reads many values per call. Each
executor needs scrubpii installed (`pip install scrubpii pyarrow`). Workers
download the model on first use; to keep a cluster offline, copy the model
folder to every node and pass its path as `model=`.

mode "label", "mask" or "fake" give the same output for the same value in
every partition. "token" isn't offered: its key would be split across workers.
"""
from __future__ import annotations

from typing import Callable, Iterable, Iterator, List, Optional

from . import MODEL_ID

MODES = ("label", "mask", "fake")


def _string_columns(df) -> List[str]:
    from pyspark.sql.types import StringType
    return [f.name for f in df.schema.fields if isinstance(f.dataType, StringType)]


def _redact_batches(columns: List[str], mode: str, min_score: float, model: str, fast: bool,
                    batch_size: int) -> Callable[[Iterator], Iterator]:
    def run(batches):
        from . import _apply, find, find_many
        for pdf in batches:
            for c in columns:
                vals = pdf[c]
                todo = [i for i, v in enumerate(vals) if isinstance(v, str) and v.strip()]
                if not todo:
                    continue
                texts = [vals.iat[i] for i in todo]
                if fast:
                    found = [find(t, fast=True) for t in texts]
                else:
                    found = find_many(texts, min_score, model, batch_size=batch_size)
                new = vals.astype(object).copy()
                for i, t, ents in zip(todo, texts, found):
                    if ents:
                        new.iat[i] = _apply(t, ents, mode)[0]
                pdf[c] = new
            yield pdf
    return run


def redact_columns(df, columns: Optional[Iterable[str]] = None, mode: str = "label", *, fast: bool = False,
                   min_score: float = 0.5, model: str = MODEL_ID, batch_size: int = 16):
    """A copy of a Spark DataFrame with personal data redacted inside text columns.

    columns: which columns (default: every string column). Other columns pass through
    unchanged, and the schema stays the same. fast=True uses the rules only (no model).
    """
    if mode not in MODES:
        raise ValueError(f"mode must be one of {', '.join(MODES)} on Spark (got {mode!r})")
    strings = _string_columns(df)
    cols = list(columns) if columns is not None else strings
    bad = [c for c in cols if c not in strings]
    if bad:
        raise ValueError(f"not string columns: {', '.join(bad)}")
    if not cols:
        return df
    return df.mapInPandas(_redact_batches(cols, mode, min_score, model, fast, batch_size), schema=df.schema)


def apply_recipe(df, recipe: dict, *, salt: str = "", table: Optional[str] = None, fast: bool = False,
                 min_score: float = 0.5, model: str = MODEL_ID):
    """Apply a Data Map recipe (keep, drop, hash, mask, generalize, scrub) to a Spark DataFrame.

    Gives the same values as `scrubpii recipe run` and recipe.apply_recipe_frame. Every
    kept column comes back as text. Raises ValueError before any work when the recipe
    doesn't cover a column and its "unlisted" policy is "error".
    """
    from pyspark.sql.types import StringType, StructField, StructType
    from .recipe import apply_recipe as _plan
    cols = [str(c) for c in df.columns]
    out_cols, _, _ = _plan(recipe, cols, [], salt=salt, table=table, find=lambda t: [])   # checks the recipe
    schema = StructType([StructField(c, StringType(), True) for c in out_cols])

    def run(batches):
        from . import find
        from .recipe import apply_recipe_frame
        if fast:
            finder = lambda t: find(t, fast=True)       # noqa: E731
        else:
            finder = lambda t: find(t, min_score, model)  # noqa: E731
        for pdf in batches:
            yield apply_recipe_frame(pdf, recipe, salt=salt, table=table, find=finder)

    return df.mapInPandas(run, schema=schema)
