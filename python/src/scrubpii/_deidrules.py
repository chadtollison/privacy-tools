"""SSNs in every common format, and health-data mode's date, ZIP and age rules.

Mirrors de-identify/ssn.js and de-identify/health.js of the web page, so a key made by
either one moves dates back the same way. Both run tests/fixtures/deid/ssn.json.
"""
from __future__ import annotations

import base64
import calendar
import hashlib
import hmac
import re
import unicodedata
from datetime import date, timedelta
from typing import Callable, Dict, List, Optional, Tuple

# ---------------------------------------------------------------- SSNs
_SEP = "[-. –]"
_MASK = "[Xx*#•]"
_CTX = (r"(?<![A-Za-z])(?:s\.?s\.?n\.?s?|ss\#|ss ?no\.?|soc(?:ial)?\.? ?sec(?:urity)?\.?(?: ?(?:number|num|no\.?|\#))?"
        r"|taxpayer id(?:entification)?(?: number)?)(?![A-Za-z])")
_WITH_WORD = re.compile(_CTX + r"(?P<gap>[^0-9\n]{0,30}?)(?P<v>[0-9]{3}(?P<s1>" + _SEP + r"?)[0-9]{2}(?P=s1)[0-9]{4}|"
                        + _MASK + r"{3}(?P<s2>" + _SEP + r"?)" + _MASK + r"{2}(?P=s2)[0-9]{4}|(?P<l4>[0-9]{4}))(?![0-9])", re.I)
_SHAPE = re.compile(r"(?<![A-Za-z0-9_.–-])([0-9]{3})(" + _SEP + r")([0-9]{2})\2([0-9]{4})(?![A-Za-z0-9_–-]|\.[0-9])")
_MASKED = re.compile(r"(?<![A-Za-z0-9_*#•])" + _MASK + r"{3}(" + _SEP + r")" + _MASK + r"{2}\1[0-9]{4}(?![0-9])")
_LAST4_WORDS = re.compile(r"last|end|final", re.I)


def ssn_valid(area: str, group: str, serial: str) -> bool:
    return area not in ("000", "666") and area[0] != "9" and group != "00" and serial != "0000"


def ssn_spans(text: str) -> List[dict]:
    """[{start, end, text, type: 'SSN', last4?}], sorted, no overlaps. last4 marks a bare
    "6789": replaced where it was found, but not hunted for elsewhere in the file."""
    out = []
    for m in _WITH_WORD.finditer(text):
        a, b = m.span("v")
        if m.group("l4"):
            before = re.split(r"[.;!?\n]\s", text[max(0, m.start() - 25):a])[-1]
            if not _LAST4_WORDS.search(before):
                continue
        d = {"start": a, "end": b, "text": m.group("v"), "type": "SSN"}
        if m.group("l4"):
            d["last4"] = True
        out.append(d)
    for m in _SHAPE.finditer(text):
        if ssn_valid(m.group(1), m.group(3), m.group(4)):
            out.append({"start": m.start(), "end": m.end(), "text": m.group(0), "type": "SSN"})
    for m in _MASKED.finditer(text):
        out.append({"start": m.start(), "end": m.end(), "text": m.group(0), "type": "SSN"})
    out.sort(key=lambda s: (s["start"], -(s["end"] - s["start"])))
    clean: List[dict] = []
    for s in out:
        if not clean or s["start"] >= clean[-1]["end"]:
            clean.append(s)
    return clean


# ---------------------------------------------------------------- dates
LOW_POP_ZIP3 = ("036", "059", "063", "102", "203", "556", "692", "790", "821", "823", "830", "831", "878", "879", "884", "890", "893")
MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"]
_MON = r"(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)"
_DATE_RES = [
    ("ymd", re.compile(r"(?<![0-9/.-])([0-9]{4})([-/.])([0-9]{1,2})\2([0-9]{1,2})(?![0-9])(?!\2[0-9])")),
    ("mdy", re.compile(r"(?<![0-9/.-])([0-9]{1,2})([/-])([0-9]{1,2})\2([0-9]{4}|[0-9]{2})(?![0-9])(?!\2[0-9])")),
    ("dmy.", re.compile(r"(?<![0-9/.-])([0-9]{1,2})(\.)([0-9]{1,2})\.([0-9]{4})(?![0-9])(?!\.[0-9])")),
    ("Mdy", re.compile(r"(?<![A-Za-z])(" + _MON + r")(\.?) ([0-9]{1,2})(st|nd|rd|th)?(,?) ([0-9]{4})(?![0-9])", re.I)),
    ("dMy", re.compile(r"(?<![A-Za-z0-9_])([0-9]{1,2})(st|nd|rd|th)? (" + _MON + r")(\.?)(,?) ([0-9]{4})(?![0-9])", re.I)),
]
_MONTH_YEAR = re.compile(r"(?<![A-Za-z0-9_])(" + _MON + r")(\.?),? ([0-9]{4})(?![0-9])", re.I)


def _month_of(s: str) -> int:
    s = s.lower()[:3]
    return next(i + 1 for i, m in enumerate(MONTHS) if m.startswith(s))


def _case_like(word: str, src: str) -> str:
    if src == src.upper():
        return word.upper()
    if src == src.lower():
        return word.lower()
    return word[0].upper() + word[1:]


def _month_name(M: int, src: str) -> str:
    """The month in full, in the original's capitals ("May" can't say whether it was short)."""
    return _case_like(MONTHS[M - 1], src)


def _ordinal(D: int, src: str) -> str:
    t = "th" if 11 <= D % 100 <= 13 else (["th", "st", "nd", "rd"] + ["th"] * 6)[D % 10]
    return t.upper() if src == src.upper() else t


def find_dates(text: str, pivot: int = 2026) -> List[dict]:
    """Every full date: [{start, end, text, y, m, d, render(y, m, d)}]. render writes the date in its own
    format but always the same way (02/04/2024, never 2/4/24), so a shifted date reads back exactly."""
    out: List[dict] = []
    for kind, rx in _DATE_RES:
        for g in rx.finditer(text):
            if kind == "ymd":
                y, m, d = int(g.group(1)), int(g.group(3)), int(g.group(4))
                render = (lambda sep: lambda Y, M, D: f"{Y}{sep}{M:02d}{sep}{D:02d}")(g.group(2))
            elif kind == "mdy":
                m, d, y = int(g.group(1)), int(g.group(3)), int(g.group(4))
                if len(g.group(4)) == 2:
                    y += 2000 if y <= pivot % 100 else 1900
                render = (lambda sep: lambda Y, M, D: f"{M:02d}{sep}{D:02d}{sep}{Y}")(g.group(2))
            elif kind == "dmy.":
                d, m, y = int(g.group(1)), int(g.group(3)), int(g.group(4))
                render = lambda Y, M, D: f"{D:02d}.{M:02d}.{Y}"
            elif kind == "Mdy":
                m, d, y = _month_of(g.group(1)), int(g.group(3)), int(g.group(6))
                name, ord_, comma = g.group(1), g.group(4), g.group(5)
                render = (lambda name, ord_, comma: lambda Y, M, D:
                          f"{_month_name(M, name)} {D}{_ordinal(D, ord_) if ord_ else ''}{comma} {Y}")(name, ord_, comma)
            else:
                d, m, y = int(g.group(1)), _month_of(g.group(3)), int(g.group(6))
                name, ord_, comma = g.group(3), g.group(2), g.group(5)
                render = (lambda name, ord_, comma: lambda Y, M, D:
                          f"{D}{_ordinal(D, ord_) if ord_ else ''} {_month_name(M, name)}{comma} {Y}")(name, ord_, comma)
            if not (1800 <= y <= 2200 and 1 <= m <= 12 and 1 <= d <= calendar.monthrange(y, m)[1]):
                continue
            if any(g.start() < o["end"] and g.end() > o["start"] for o in out):
                continue
            out.append({"start": g.start(), "end": g.end(), "text": g.group(0), "y": y, "m": m, "d": d, "render": render})
    return sorted(out, key=lambda x: x["start"])


def shift_date(dt: dict, days: int) -> str:
    t = date(dt["y"], dt["m"], dt["d"]) + timedelta(days=days)
    return dt["render"](t.year, t.month, t.day)


def norm_person(p: str) -> str:
    return re.sub(r"\s+", " ", unicodedata.normalize("NFC", str(p)).strip()).lower()


def offset_for(secret_b64: str, person: str) -> int:
    """Days to shift one person's dates by, from an HMAC with the key's secret: -365..365, never 0."""
    mac = hmac.new(base64.b64decode(secret_b64), norm_person(person).encode("utf-8"), hashlib.sha256).digest()
    n = int.from_bytes(mac[:4], "big")
    return (n % 731) - 365 or 1


# ---------------------------------------------------------------- one-way rules
_BIRTH_WORDS = re.compile(r"\b(born|birth|dob|d\.o\.b)\b", re.I)
# A birth year on its own ("born in 1930", "Birth year: 1930"): HHS counts a year that shows
# an age over 89 as part of that age.
_BIRTH_YEAR = re.compile(r"\b(?:born|birth(?:[ _-]?year)?|year of birth|yob|dob|d\.o\.b\.?)\b[^0-9\n]{0,12}?(?<![0-9])([0-9]{4})(?![0-9/.-][0-9]|[0-9])", re.I)
_AGE_RES = [
    re.compile(r"(?<![0-9.,])([0-9]{2,3})(?![.,][0-9])(?=[- ]?(?:years?|yrs?|y/o|yo|y\.o\.)(?![A-Za-z]))", re.I),
    re.compile(r"(?<![A-Za-z])(?:aged?|age:)\s?([0-9]{2,3})(?![0-9]|[.,][0-9])", re.I),
]
_ZIP_RE = re.compile(r"(?:(?<![A-Za-z])[A-Z]{2},? |(?<![A-Za-z])(?:[Zz][Ii][Pp](?: ?[Cc]ode)?|[Pp]ostal [Cc]ode|ZIP)[:#]? ?)([0-9]{5})(?:-[0-9]{4})?(?![0-9])")
ZIP_COL = re.compile(r"zip|postal|postcode|post_code", re.I)
AGE_COL = re.compile(r"(^|[^a-z])age($|[^a-z])|^age_?years$", re.I)
BIRTH_COL = re.compile(r"dob|birth|bday", re.I)
_PERSON_ID_COL = re.compile(r"^(patient|client|customer|member|subject|person|participant)[ _-]?(id|no|number|#)$|^(mrn|medical[ _-]?record[ _-]?(number|no)?)$", re.I)
_PERSON_NAME_COL = re.compile(r"^(?!.*(doctor|clinician|physician|provider|nurse|agent|staff|author|owner|contact|guardian)).*(patient|client|customer|member|subject|person|participant|^name$|full[ _-]?name)", re.I)


def zip3(z: str) -> str:
    d = re.sub(r"[^0-9]", "", str(z))[:3]
    if len(d) < 3:
        return z
    return ("000" if d in LOW_POP_ZIP3 else d) + "**"


def one_way_edits(text: str, dates: str = "year", now: int = 2026, pivot: Optional[int] = None,
                  counts: Optional[Dict[str, int]] = None, birth_context: Optional[Callable[[int], bool]] = None) -> List[tuple]:
    """[(start, end, to)] for health mode's one-way rules in a piece of free text."""
    pivot = now if pivot is None else pivot
    counts = {} if counts is None else counts
    edits: List[tuple] = []

    def add(a, b, to, what):
        if any(a < e[1] and b > e[0] for e in edits):
            return
        edits.append((a, b, to))
        counts[what] = counts.get(what, 0) + 1

    full = find_dates(text, pivot)
    for dt in full:
        birth = birth_context(dt["start"]) if birth_context else bool(_BIRTH_WORDS.search(text[max(0, dt["start"] - 20):dt["start"]]))
        if birth and dt["y"] <= now - 90:
            add(dt["start"], dt["end"], f"{now - 90} or earlier", "birth90")
        elif dates == "year":
            add(dt["start"], dt["end"], str(dt["y"]), "year")
        elif dt["render"](dt["y"], dt["m"], dt["d"]) != dt["text"]:
            add(dt["start"], dt["end"], dt["render"](dt["y"], dt["m"], dt["d"]), "format")
    def birth_at(a: int) -> bool:
        return birth_context(a) if birth_context else bool(_BIRTH_WORDS.search(text[max(0, a - 20):a]))

    for g in _MONTH_YEAR.finditer(text):
        a, b, y = g.start(), g.end(), int(g.group(3))
        if y < 1800 or y > 2200 or any(a < d["end"] and b > d["start"] for d in full):
            continue
        # A birth month and year of someone 90 or older shows the age just as a full date does.
        if birth_at(a) and y <= now - 90:
            add(a, b, f"{now - 90} or earlier", "birth90")
        else:
            add(a, b, str(y), "monthYear")
    for g in _BIRTH_YEAR.finditer(text):
        y = int(g.group(1))
        if 1800 <= y <= now - 90:
            add(g.start(1), g.end(1), f"{now - 90} or earlier", "birth90")
    for rx in _AGE_RES:
        for g in rx.finditer(text):
            n = int(g.group(1))
            if 90 <= n <= 130:
                add(g.start(1), g.end(1), "90+", "age")
    for g in _ZIP_RE.finditer(text):
        add(g.start(1), g.end(), zip3(g.group(1)), "zip")
    return sorted(edits)


def person_columns(header: List[str]) -> Tuple[int, int]:
    """(ID column, name column) of a table, each -1 when there is none."""
    i = next((j for j, h in enumerate(header) if _PERSON_ID_COL.search(h.strip())), -1)
    n = next((j for j, h in enumerate(header) if j != i and _PERSON_NAME_COL.search(h.strip()) and not _PERSON_ID_COL.search(h.strip())), -1)
    return i, n


def person_column(header: List[str]) -> int:
    for rx in (_PERSON_ID_COL, _PERSON_NAME_COL):
        for j, h in enumerate(header):
            if rx.search(h.strip()):
                return j
    return -1
