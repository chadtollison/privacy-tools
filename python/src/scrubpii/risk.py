"""Re-identification risk for a table, after names and emails are gone.

    >>> from scrubpii.risk import assess, suggest
    >>> table = {"cols": ["zip", "dob", "gender"], "rows": rows}
    >>> assess(table, ["zip", "dob", "gender"], k=5)["atRisk"]
    812
    >>> suggest(table, ["zip", "dob", "gender"], k=5)["steps"]
    {'zip': 'zip3', 'dob': 'year'}

Columns like ZIP code, birth date and gender are quasi-identifiers: none names
anyone alone, but together they can. A table is k-anonymous when every
combination of its quasi-identifiers is shared by at least k rows. l-diversity
adds that each such group must hold at least l different values of a sensitive
column, or the group gives that value away.

This mirrors risk.js in the browser tools line for line; both run the cases in
tests/fixtures/risk.json, so the two give the same numbers. Keys of the returned
dicts match the JavaScript (camelCase) for that reason.
"""
from __future__ import annotations

import math
import re
from typing import Dict, Iterable, List, Optional, Sequence

__all__ = ["quasi_kind", "is_sensitive", "date_parts", "generalize", "assess", "suggest", "apply_steps", "STEPS",
           "table_from_rows", "table_from_dataframe"]

_I = re.IGNORECASE
QI_HINTS = [
    ("birth_date", re.compile(r"dob|birth|bday", _I)),
    ("zip", re.compile(r"zip|postal|postcode|post_code|plz", _I)),
    ("age", re.compile(r"(^|_)age($|_)|^age_?years$", _I)),
    ("gender", re.compile(r"gender|(^|_)sex($|_)", _I)),
    ("race", re.compile(r"race|ethnic", _I)),
    ("location", re.compile(r"(^|_)(city|town|county|state|province|region|country|nationality)($|_)", _I)),
    ("occupation", re.compile(r"occupation|job_?title|(^|_)title$|profession|employer", _I)),
    ("marital", re.compile(r"marital|married", _I)),
    ("date", re.compile(r"(^|_)(date|dt)($|_)|_at$|_on$|admitted|discharged|visit_?(date|dt|day|time)", _I)),
]
SENSITIVE_HINTS = re.compile(r"diagnos|condition|disease|illness|icd|medication|drug|treatment|procedure|salary|income|wage|"
                             r"religio|politic|orientation|disabilit|hiv|pregnan|criminal|conviction|credit_?score|debt", _I)
_GENDER = re.compile(r"^(m|f|male|female|man|woman|x|nonbinary|non-binary|other|unknown)$")


def _s(v) -> str:
    return "" if v is None else str(v).strip()


def quasi_kind(name: str, values: Iterable = ()) -> Optional[str]:
    n = str(name).strip()
    for kind, rx in QI_HINTS:
        if rx.search(n):
            return kind
    vals = [x for x in (_s(v) for v in values) if x][:300]
    if len(vals) < 5:
        return None
    if sum(1 for v in vals if re.fullmatch(r"[0-9]{5}(-[0-9]{4})?", v)) / len(vals) > 0.9 and re.search(r"code|zip|post", n, _I):
        return "zip"
    distinct = {v.lower() for v in vals}
    if len(distinct) <= 3 and all(_GENDER.match(v) for v in distinct):
        return "gender"
    return None


def is_sensitive(name: str) -> bool:
    return bool(SENSITIVE_HINTS.search(str(name)))


MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]


def _raw_date_parts(v):
    s = _s(v)
    m = re.fullmatch(r"([0-9]{4})[-/.]([0-9]{1,2})[-/.]([0-9]{1,2})(?:[T ].*)?", s)
    if m:
        return [int(m[1]), int(m[2]), int(m[3])]
    m = re.fullmatch(r"([0-9]{1,2})/([0-9]{1,2})/([0-9]{4})", s)
    if m:
        return [int(m[3]), int(m[1]), int(m[2])]
    m = re.fullmatch(r"([0-9]{1,2})\.([0-9]{1,2})\.([0-9]{4})", s)
    if m:
        return [int(m[3]), int(m[2]), int(m[1])]
    m = re.fullmatch(r"([A-Za-z]{3,9})\.? ([0-9]{1,2}),? ([0-9]{4})", s)
    if m and m[1][:3].lower() in MONTHS:
        return [int(m[3]), MONTHS.index(m[1][:3].lower()) + 1, int(m[2])]
    m = re.fullmatch(r"([0-9]{1,2}) ([A-Za-z]{3,9})\.? ([0-9]{4})", s)
    if m and m[2][:3].lower() in MONTHS:
        return [int(m[3]), MONTHS.index(m[2][:3].lower()) + 1, int(m[1])]
    m = re.fullmatch(r"([0-9]{4})", s)
    if m:
        return [int(m[1]), None, None]
    return None


def date_parts(v):
    """[year, month, day] (month and day None for a bare year) or None."""
    p = _raw_date_parts(v)
    return p if p and (p[1] is None or (1 <= p[1] <= 12 and 1 <= p[2] <= 31)) else None


def _band(n: int, w: int) -> str:
    lo = (n // w) * w
    return f"{lo}-{lo + w - 1}"


STEPS: Dict[str, List[List[str]]] = {
    "zip": [["zip3", "first 3 digits"], ["zip2", "first 2 digits"], ["drop", "drop the column"]],
    "birth_date": [["month", "month and year"], ["year", "year only"], ["decade", "10-year band"], ["drop", "drop the column"]],
    "date": [["month", "month and year"], ["year", "year only"], ["drop", "drop the column"]],
    "age": [["band5", "5-year bands"], ["band10", "10-year bands"], ["band20", "20-year bands"], ["drop", "drop the column"]],
    "gender": [["drop", "drop the column"]],
    "race": [["drop", "drop the column"]],
    "location": [["drop", "drop the column"]],
    "occupation": [["drop", "drop the column"]],
    "marital": [["drop", "drop the column"]],
    "other": [["drop", "drop the column"]],
}


def generalize(value, step: Optional[str]) -> str:
    s = _s(value)
    if not step or step == "keep":
        return s
    if step == "drop":
        return "*"
    if not s:
        return ""
    if step in ("zip3", "zip2"):
        d = re.sub(r"[^0-9]", "", s)
        n = 3 if step == "zip3" else 2
        return d[:n] + "*" * max(0, min(5, len(d)) - n) if len(d) >= n else s
    if step in ("month", "year", "decade"):
        p = date_parts(s)
        if not p:
            return s
        if step == "decade":
            return f"{(p[0] // 10) * 10}s"
        if step == "year" or p[1] is None:
            return str(p[0])
        return f"{p[0]}-{p[1]:02d}"
    if re.fullmatch(r"band[0-9]+", step):
        t = s.replace(",", "")
        return _band(math.floor(float(t)), int(step[4:])) if re.fullmatch(r"-?[0-9]+(\.[0-9]+)?", t) else s
    return s


def _ladder(c, kinds):
    return STEPS.get(kinds.get(c) or quasi_kind(c) or "other") or STEPS["other"]


def assess(table: dict, qi: Sequence[str], *, steps: Optional[dict] = None, sensitive: Optional[str] = None, k: int = 5) -> dict:
    """k-anonymity (and l-diversity with a sensitive column) of table {"cols": [...], "rows": [[...]]}."""
    steps = steps or {}
    cols = list(table["cols"])
    for c in qi:
        if c not in cols:
            raise ValueError(f"no column named {c}")
    if sensitive is not None and sensitive not in cols:
        raise ValueError(f"no column named {sensitive}")
    idx = [cols.index(c) for c in qi]
    sj = cols.index(sensitive) if sensitive is not None else -1
    groups: Dict[str, dict] = {}
    for row in table["rows"]:
        key = "\u0001".join(generalize(row[j], steps.get(cols[j])).lower() for j in idx) if idx else ""
        g = groups.get(key)
        if g is None:
            g = groups[key] = {"n": 0, "values": set(), "example": row}
        g["n"] += 1
        if sj >= 0:
            g["values"].add(_s(row[sj]).lower())
    rows = len(table["rows"])
    kmin, lmin, unique, at_risk, leaking = math.inf, math.inf, 0, 0, 0
    sizes: Dict[int, int] = {}
    for g in groups.values():
        kmin = min(kmin, g["n"])
        if g["n"] == 1:
            unique += 1
        if g["n"] < k:
            at_risk += g["n"]
        sizes[g["n"]] = sizes.get(g["n"], 0) + 1
        if sj >= 0:
            lmin = min(lmin, len(g["values"]))
            if len(g["values"]) == 1:
                leaking += g["n"]
    if not rows:
        kmin, lmin = 0, 0
    smallest = [{"n": g["n"], "values": {c: generalize(g["example"][idx[i]], steps.get(c)) for i, c in enumerate(qi)}}
                for g in sorted(groups.values(), key=lambda g: g["n"])[:5]]
    return {
        "rows": rows, "groups": len(groups), "k": 0 if kmin == math.inf else kmin, "target": k, "unique": unique,
        "atRisk": at_risk, "atRiskShare": at_risk / rows if rows else 0,
        "l": (0 if lmin == math.inf else lmin) if sj >= 0 else None, "leaking": leaking if sj >= 0 else None,
        "sizes": [{"size": s, "groups": n} for s, n in sorted(sizes.items())],
        "smallest": smallest,
    }


def _distinct(table, c, step):
    j = list(table["cols"]).index(c)
    return len({generalize(r[j], step).lower() for r in table["rows"]}) or 1


def suggest(table: dict, qi: Sequence[str], *, k: int = 5, kinds: Optional[dict] = None, sensitive: Optional[str] = None,
            max_steps: int = 12) -> dict:
    """The generalization steps that bring every group to k rows, greedily (same algorithm as risk.js)."""
    kinds = kinds or {}
    steps: Dict[str, str] = {}
    plan: List[dict] = []
    current = assess(table, qi, steps=steps, sensitive=sensitive, k=k)
    start = current
    i = 0
    while i < max_steps and current["atRisk"] > 0:
        i += 1
        best = None
        for c in qi:
            ladder = _ladder(c, kinds)
            at = next((x for x, (s, _) in enumerate(ladder) if s == steps.get(c)), -1)
            for r in range(at + 1, len(ladder)):
                step, label = ladder[r]
                trial = assess(table, qi, steps={**steps, c: step}, sensitive=sensitive, k=k)
                cost = (r - at) + (1 if step == "drop" else 0)
                before, after = _distinct(table, c, steps.get(c)), _distinct(table, c, step)
                gain = ((current["atRisk"] - trial["atRisk"]) * 1e6 + (current["groups"] - trial["groups"]) * 1e3
                        + (before - after) / before) / cost
                if gain > 0 and (best is None or gain > best["gain"]):
                    best = {"c": c, "step": step, "label": label, "gain": gain, "trial": trial}
        if best is None:
            break
        steps[best["c"]] = best["step"]
        current = best["trial"]
        plan.append({"column": best["c"], "step": best["step"], "label": best["label"], "k": current["k"],
                     "atRisk": current["atRisk"], "groups": current["groups"]})
    if current["atRisk"] > 0:
        last = -1
        for x, p in enumerate(plan):
            if p["atRisk"] < (plan[x - 1]["atRisk"] if x else start["atRisk"]):
                last = x
        del plan[last + 1:]
        steps = {p["column"]: p["step"] for p in plan}
        current = assess(table, qi, steps=steps, sensitive=sensitive, k=k)
    if plan:
        for c in qi:
            if c not in steps:
                continue
            for rung in ["keep"] + [s for s, _ in _ladder(c, kinds)]:
                if rung == steps[c]:
                    break
                trial = assess(table, qi, steps={**steps, c: rung}, sensitive=sensitive, k=k)
                if trial["atRisk"] <= current["atRisk"]:
                    if rung == "keep":
                        del steps[c]
                    else:
                        steps[c] = rung
                    current = trial
                    break
        order = [c for c in dict.fromkeys(p["column"] for p in plan) if c in steps]
        plan = []
        so: Dict[str, str] = {}
        for c in order:
            so[c] = steps[c]
            a = assess(table, qi, steps=so, sensitive=sensitive, k=k)
            label = next((lab for s, lab in _ladder(c, kinds) if s == steps[c]), steps[c])
            plan.append({"column": c, "step": steps[c], "label": label, "k": a["k"], "atRisk": a["atRisk"], "groups": a["groups"]})
    drop_rows = current["atRisk"] if 0 < current["atRisk"] <= max(1, current["rows"] * 5 // 100) else 0
    return {"start": start, "steps": steps, "plan": plan, "result": current, "dropRows": drop_rows, "reached": current["atRisk"] == 0}


def apply_steps(table: dict, steps: dict) -> dict:
    """A copy of the table with the steps applied ('drop' removes the column)."""
    cols = list(table["cols"])
    keep = [steps.get(c) != "drop" for c in cols]
    return {**table, "cols": [c for c, kp in zip(cols, keep) if kp],
            "rows": [[generalize(v, steps[cols[j]]) if steps.get(cols[j]) else v for j, v in enumerate(r) if keep[j]]
                     for r in table["rows"]]}


def table_from_rows(rows: List[dict]) -> dict:
    """{"cols", "rows"} from a list of dicts (csv.DictReader rows, JSON records)."""
    cols: List[str] = []
    for r in rows:
        for c in r:
            if c not in cols:
                cols.append(c)
    return {"cols": cols, "rows": [["" if r.get(c) is None else str(r.get(c)) for c in cols] for r in rows]}


def table_from_dataframe(df) -> dict:
    """{"cols", "rows"} from a pandas DataFrame (values as strings, missing values empty)."""
    cols = [str(c) for c in df.columns]
    return {"cols": cols, "rows": [["" if v is None or (isinstance(v, float) and math.isnan(v)) else str(v) for v in row]
                                   for row in df.itertuples(index=False, name=None)]}
