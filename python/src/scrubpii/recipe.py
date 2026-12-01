"""Recipes: what to do with each column of a table, as a JSON file.

The privacy-tools Data Map writes one from its column map; this module applies it
to the full file, the same way the browser does (recipe.js in the repo; the shared
cases are tests/fixtures/recipe.json).

    SCRUBPII_SALT=... scrubpii recipe run scrubpii_recipe.json customers.csv -o safe.csv
    scrubpii recipe check scrubpii_recipe.json customers.csv    # exit 1 on a column it doesn't cover

    {
      "scrubpii_recipe": 1,
      "salt_env": "SCRUBPII_SALT",
      "unlisted": "error",                  # a column the recipe doesn't name: error | keep | drop | scrub
      "tables": {"customers": {"columns": {"email": {"action": "hash"},
                                           "zip": {"action": "generalize", "step": "zip3"}}}}
    }

Actions: keep, drop, hash (hex SHA-256 of salt + the trimmed, lower-cased value),
mask (by "type"), generalize (a scrubpii.risk step), scrub ([TYPE] for personal data
inside text).
"""
import argparse
import csv
import hashlib
import io
import json
import os
import re
import sys
from pathlib import Path
from typing import Callable, Dict, List, Optional, Sequence

from .risk import generalize

RECIPE_VERSION = 1
ACTIONS = ("keep", "drop", "hash", "mask", "generalize", "scrub")
UNLISTED = ("error", "keep", "drop", "scrub")
_STEP = re.compile(r"(zip3|zip2|month|year|decade|band\d+|drop)")


def check_recipe(r) -> List[str]:
    """Problems with a recipe, as sentences. Empty when it's fine."""
    if not isinstance(r, dict):
        return ["a recipe is a JSON object"]
    out = []
    if r.get("scrubpii_recipe") != RECIPE_VERSION:
        out.append(f'"scrubpii_recipe" must be {RECIPE_VERSION}')
    if r.get("unlisted") is not None and r.get("unlisted") not in UNLISTED:
        out.append(f'"unlisted" must be one of {", ".join(UNLISTED)}')
    tables = r.get("tables")
    if not isinstance(tables, dict) or not tables:
        out.append('"tables" must name at least one table')
        tables = {}
    for t, spec in tables.items():
        for c, a in ((spec or {}).get("columns") or {}).items():
            action = (a or {}).get("action")
            if action not in ACTIONS:
                out.append(f'{t}.{c}: unknown action "{action}"')
            if action == "generalize" and not _STEP.fullmatch(a.get("step") or ""):
                out.append(f"{t}.{c}: generalize needs a step (zip3, zip2, month, year, decade, bandN)")
            if (a or {}).get("normalize") is not None and (action != "hash" or a.get("normalize") not in HASH_NORMALIZE):
                out.append(f'{t}.{c}: normalize is only for hash, and the only value is "lower"')
    return out


def pick_table(recipe: dict, name: str) -> Optional[str]:
    names = list(recipe.get("tables") or {})
    if name in names:
        return name
    return names[0] if len(names) == 1 else None


def coverage(recipe: dict, table: str, cols: Sequence[str]) -> Dict[str, List[str]]:
    spec = ((recipe.get("tables") or {}).get(table) or {}).get("columns") or {}
    return {"unlisted": [c for c in cols if c not in spec], "missing": [c for c in spec if c not in cols]}


HASH_NORMALIZE = ("lower",)


def hash_value(v, salt: str, normalize: Optional[str] = None) -> str:
    """Salted SHA-256, hex. Exact by default, so "AbC123" and "abc123" stay two IDs;
    normalize="lower" is an explicit column policy for values whose case means nothing."""
    s = "" if v is None else str(v).strip()
    if normalize == "lower":
        s = s.lower()
    return hashlib.sha256((salt + s).encode("utf-8")).hexdigest() if s else ""


def mask_value(v, type_: Optional[str]) -> str:
    s = "" if v is None else str(v)
    if not s.strip():
        return ""
    t = type_ or ""
    if t == "EMAIL":
        parts = s.split("@")
        return "***@" + (parts[1] if len(parts) > 1 else "")
    if t == "IP_ADDRESS":
        return re.sub(r"[.:][0-9a-fA-F]+$", ".0", s)
    if re.search(r"PHONE|CREDIT_CARD|SSN|IBAN|ID_NUMBER|ACCOUNT", t):
        return "****" + re.sub(r"[^0-9]", "", s)[-4:]
    if "PERSON" in t:
        return s[0] + "***"
    return re.sub(r"[A-Za-z0-9]", "*", s)


def scrub_with(text: str, spans) -> str:
    """Spans (objects or dicts with start, end, type) -> [TYPE] in the text."""
    out, pos = [], 0
    for s in spans:
        start, end, typ = (s["start"], s["end"], s["type"]) if isinstance(s, dict) else (s.start, s.end, s.type)
        if start < pos:
            continue
        out.append(text[pos:start] + f"[{typ}]")
        pos = end
    return "".join(out) + text[pos:]


def _default_find(fast: bool) -> Callable[[str], list]:
    from . import find
    return lambda text: find(text, fast=fast)


def apply_recipe(recipe: dict, cols: Sequence[str], rows, *, salt: str = "", table: Optional[str] = None,
                 find: Optional[Callable[[str], list]] = None, fast: bool = False):
    """Apply a recipe to rows (lists of values in `cols` order).

    Returns (columns, rows, unlisted). `find(text)` returns spans for "scrub"
    (default: scrubpii.find, rules only when fast=True). Raises ValueError for a bad
    recipe, an unknown table, or a column the recipe doesn't cover when "unlisted"
    is "error".
    """
    problems = check_recipe(recipe)
    if problems:
        raise ValueError("bad recipe: " + "; ".join(problems))
    name = pick_table(recipe, table or "")
    if not name:
        raise ValueError(f'the recipe has no table called "{table}" (it has {", ".join(recipe["tables"])})')
    spec = recipe["tables"][name].get("columns") or {}
    policy = recipe.get("unlisted") or "error"
    unlisted = coverage(recipe, name, cols)["unlisted"]
    if unlisted and policy == "error":
        raise ValueError(f"columns not in the recipe: {', '.join(unlisted)}. Add them, or set \"unlisted\" to keep, drop or scrub.")
    plan = [(j, spec.get(c) or {"action": policy}) for j, c in enumerate(cols)]
    plan = [(j, a) for j, a in plan if a["action"] != "drop"]
    find = find or _default_find(fast)
    out_rows = []
    for r in rows:
        out = []
        for j, a in plan:
            v = r[j] if j < len(r) else ""
            v = "" if v is None else str(v)
            act = a["action"]
            if act == "hash":
                out.append(hash_value(v, salt, a.get("normalize")))
            elif act == "mask":
                out.append(mask_value(v, a.get("type")))
            elif act == "generalize":
                out.append(generalize(v, a.get("step")))
            elif act == "scrub":
                out.append(scrub_with(v, find(v)) if v.strip() else v)
            else:
                out.append(v)
        out_rows.append(out)
    return [cols[j] for j, _ in plan], out_rows, unlisted


def apply_recipe_frame(df, recipe: dict, *, salt: str = "", table: Optional[str] = None,
                       find: Optional[Callable[[str], list]] = None, fast: bool = False):
    """apply_recipe() for a pandas or Polars DataFrame; returns the same kind of frame,
    every value as text (empty for missing).

        import polars as pl
        safe = apply_recipe_frame(pl.read_csv("customers.csv"), recipe, salt=os.environ["SCRUBPII_SALT"])
    """
    cols = [str(c) for c in df.columns]
    kind = type(df).__module__.split(".")[0]
    if kind == "polars":
        rows = [["" if v is None else str(v) for v in r] for r in df.iter_rows()]
    elif kind == "pandas":
        rows = [["" if v is None or v != v else str(v) for v in r] for r in df.itertuples(index=False, name=None)]
    else:
        raise TypeError(f"expected a pandas or Polars DataFrame, got {type(df).__name__}")
    out_cols, out_rows, _ = apply_recipe(recipe, cols, rows, salt=salt, table=table, find=find, fast=fast)
    data = {c: [r[i] for r in out_rows] for i, c in enumerate(out_cols)}
    if kind == "polars":
        import polars as pl
        return pl.DataFrame(data, schema={c: pl.String for c in out_cols})
    import pandas as pd
    return pd.DataFrame(data, columns=out_cols, dtype=object)


def table_name(path: str) -> str:
    """The Data Map's table name for a file: "Customer Export (May).csv" -> "customer_export_may"."""
    base = re.sub(r"[^a-z0-9]+", "_", Path(path).stem.lower()).strip("_") or "table"
    return f"t_{base}" if base[0].isdigit() else base


def read_table(path: str):
    p = Path(path)
    ext = p.suffix.lower()
    if ext == ".parquet":
        import pandas as pd  # optional: pip install pandas pyarrow
        df = pd.read_parquet(p)
        return list(map(str, df.columns)), [["" if v is None or v != v else str(v) for v in row] for row in df.itertuples(index=False)]
    text = p.read_text(encoding="utf-8-sig")
    if ext in (".json", ".jsonl", ".ndjson"):
        src = text.strip()
        recs = json.loads(src) if src.startswith("[") else [json.loads(l) for l in src.splitlines() if l.strip()]
        cols: List[str] = []
        for r in recs:
            for k in r:
                if k not in cols:
                    cols.append(k)
        cell = lambda v: "" if v is None else json.dumps(v, ensure_ascii=False) if isinstance(v, (dict, list)) else str(v)
        return cols, [[cell(r.get(c)) for c in cols] for r in recs]
    dialect = csv.Sniffer().sniff(text[:4096], delimiters=",;\t|") if ext != ".csv" else csv.excel
    rows = list(csv.reader(io.StringIO(text), dialect))
    return (rows[0], rows[1:]) if rows else ([], [])


def write_table(cols, rows, path: Optional[str], fmt: str) -> None:
    if fmt == "jsonl":
        data = "".join(json.dumps(dict(zip(cols, r)), ensure_ascii=False) + "\n" for r in rows)
    else:
        buf = io.StringIO()
        w = csv.writer(buf, lineterminator="\n")
        w.writerow(cols)
        w.writerows(rows)
        data = buf.getvalue()
    if path:
        Path(path).write_text(data, encoding="utf-8")
    else:
        sys.stdout.write(data)


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(prog="scrubpii recipe", description="Apply or check a column recipe from the privacy-tools Data Map.")
    sub = ap.add_subparsers(dest="cmd", required=True)
    run = sub.add_parser("run", help="apply the recipe to a CSV, JSON, JSONL or Parquet file")
    chk = sub.add_parser("check", help="exit 1 if the file has columns the recipe doesn't cover")
    run.add_argument("recipe")
    run.add_argument("file")
    chk.add_argument("recipe")
    chk.add_argument("files", nargs="+", metavar="file")
    for p in (run, chk):
        p.add_argument("--table", help="which table in the recipe (default: from the file name)")
    run.add_argument("-o", "--output", help="write here (default: standard output)")
    run.add_argument("--format", choices=("csv", "jsonl"), help="output format (default: from -o, else csv)")
    run.add_argument("--salt", help="hashing secret (default: the environment variable the recipe names)")
    run.add_argument("--fast", action="store_true", help='rules only for "scrub", no model (names in text are not found)')
    a = ap.parse_args(argv)
    recipe = json.loads(Path(a.recipe).read_text(encoding="utf-8"))
    problems = check_recipe(recipe)
    if problems:
        print("bad recipe:\n  " + "\n  ".join(problems), file=sys.stderr)
        return 2
    if a.cmd == "check":
        status = 0
        for path in a.files:
            table = pick_table(recipe, a.table or table_name(path))
            if not table:
                print(f'{path}: no table "{a.table or table_name(path)}" in the recipe (it has {", ".join(recipe["tables"])})')
                status = 1
                continue
            cols, _ = read_table(path)
            cov = coverage(recipe, table, cols)
            for c in cov["unlisted"]:
                print(f"{path}: not in the recipe: {table}.{c}")
            for c in cov["missing"]:
                print(f"{path}: in the recipe but not in the file: {table}.{c}", file=sys.stderr)
            if cov["unlisted"]:
                status = 1
            else:
                print(f"{path}: all {len(cols)} columns of {table} covered", file=sys.stderr)
        return status
    cols, rows = read_table(a.file)
    table = pick_table(recipe, a.table or table_name(a.file))
    if not table:
        print(f'no table "{a.table or table_name(a.file)}" in the recipe (it has {", ".join(recipe["tables"])}); pass --table', file=sys.stderr)
        return 2
    salt = a.salt if a.salt is not None else os.environ.get(recipe.get("salt_env") or "SCRUBPII_SALT", "")
    if not salt and any(x.get("action") == "hash" for x in recipe["tables"][table].get("columns", {}).values()):
        print(f"warning: no salt (set {recipe.get('salt_env') or 'SCRUBPII_SALT'} or pass --salt); hashes of known values can be guessed", file=sys.stderr)
    try:
        out_cols, out_rows, unlisted = apply_recipe(recipe, cols, rows, salt=salt, table=table, fast=a.fast)
    except ValueError as e:
        print(str(e), file=sys.stderr)
        return 1
    fmt = a.format or ("jsonl" if a.output and a.output.endswith((".jsonl", ".ndjson")) else "csv")
    write_table(out_cols, out_rows, a.output, fmt)
    print(f"{table}: {len(out_rows)} rows, {len(out_cols)} of {len(cols)} columns kept", file=sys.stderr)
    return 0
