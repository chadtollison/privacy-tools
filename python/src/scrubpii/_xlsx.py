"""Personal data that Excel stores as numbers.

A phone number, SSN, account number or birth date typed into Excel is often
kept as a number (`<c r="B2"><v>5125550147</v></c>`), not as text, so it never
reaches the text redactor. This module reads those cells, shows each one the
way Excel would (its number format: `000-00-0000` gives an SSN its dashes and
leading zero back, a date format turns 33604 into 1992-01-01), and checks it
with the rules, given its column header and the label to its left as context
("SSN: 078-05-1120"). Only cells the rules call personal data are returned.

A cell found this way is rewritten as a text cell holding the stand-in, so it
keeps its place and style. Cells with a formula are left alone (their value is
worked out again when the file is opened).
"""
from __future__ import annotations

import datetime as _dt
import html
import re
from dataclasses import dataclass
from typing import Dict, List, Optional

from . import Entity, find, phone_context

_CELL = re.compile(r"<c\b([^>]*?)(?:/>|>(.*?)</c>)", re.S)
_ATTR = re.compile(r'(\w+)="([^"]*)"')
_REF = re.compile(r"([A-Z]+)(\d+)$")
_DATE_IDS = set(range(14, 23)) | {27, 30, 36, 45, 46, 47, 50, 57}
_PHONEISH = re.compile(r"(?i)phone|mobile|cell|\btel\b|telephone|fax|contact|whatsapp")
_SSNISH = re.compile(r"(?i)\bssn\b|social security|\bitin\b|\btin\b")


@dataclass
class NumberCell:
    part: str            # xl/worksheets/sheetN.xml
    start: int           # the whole <c ...>...</c> in the part's XML
    end: int
    attrs: str           # the cell's attributes, without t=
    display: str         # the value as Excel shows it ("078-05-1120")
    entity: Entity       # what the rules found, offsets inside display
    context: str         # "SSN: 078-05-1120" (never stored in reports)


def _texts(xml: str, tag: str) -> List[str]:
    out = []
    for m in re.finditer(rf"<{tag}\b[^>]*>(.*?)</{tag}>", xml, re.S):
        body = re.sub(r"<rPh\b.*?</rPh>", "", m.group(1), flags=re.S)
        out.append(html.unescape("".join(re.findall(r"<t\b[^>]*>(.*?)</t>", body, re.S))))
    return out


def _formats(styles: str) -> List[str]:
    """Number format code for each cell style index."""
    codes = {int(m.group(1)): html.unescape(m.group(2))
             for m in re.finditer(r'<numFmt\b[^>]*numFmtId="(\d+)"[^>]*formatCode="([^"]*)"', styles)}
    xfs = re.search(r"<cellXfs\b[^>]*>(.*?)</cellXfs>", styles, re.S)
    out = []
    for m in re.finditer(r"<xf\b([^>]*)", xfs.group(1) if xfs else ""):
        a = dict(_ATTR.findall(m.group(1)))
        fid = int(a.get("numFmtId", "0"))
        out.append(codes.get(fid, f"#builtin{fid}"))
    return out


def _is_date(code: str) -> bool:
    m = re.fullmatch(r"#builtin(\d+)", code)
    if m:
        return int(m.group(1)) in _DATE_IDS
    plain = re.sub(r'"[^"]*"|\\.|\[[^\]]*\]', "", code)
    return bool(re.search(r"[dy]|m{3,}", plain, re.I)) and not re.search(r"[0#?]", plain)


def _fill(code: str, digits: str) -> str:
    """Put digits into a format like 000-00-0000 or (###) ###-####; digits as they are otherwise."""
    for section in code.split(";"):
        sec = re.sub(r"\[[^\]]*\]", "", section)
        sec = re.sub(r'"([^"]*)"', r"\1", sec)
        sec = re.sub(r"\\(.)", r"\1", sec)
        if not sec or re.search(r"[^0#? ()\-./+]", sec):
            continue
        zeros = sec.count("0")
        d = digits.zfill(zeros) if zeros else digits
        slots = sum(sec.count(c) for c in "0#?")
        if slots != len(d):
            continue
        it = iter(d)
        return "".join(next(it) if c in "0#?" else c for c in sec)
    return digits


def _col(letters: str) -> int:
    n = 0
    for ch in letters:
        n = n * 26 + ord(ch) - 64
    return n


def number_cells(parts: Dict[str, str]) -> List[NumberCell]:
    """Number cells that hold personal data, in every sheet of a workbook.

    parts maps part names to XML for at least the sheets, and if present
    xl/sharedStrings.xml, xl/styles.xml and xl/workbook.xml."""
    shared = _texts(parts.get("xl/sharedStrings.xml", ""), "si")
    formats = _formats(parts.get("xl/styles.xml", ""))
    epoch = _dt.date(1904, 1, 1) if re.search(r'date1904="(?:1|true)"', parts.get("xl/workbook.xml", "")) \
        else _dt.date(1899, 12, 30)
    found: List[NumberCell] = []
    for name, xml in parts.items():
        if not re.match(r"xl/worksheets/sheet\d+\.xml$", name):
            continue
        cells = []                      # (row, col, kind, value, match, attrs)
        for m in _CELL.finditer(xml):
            a = dict(_ATTR.findall(m.group(1)))
            ref = _REF.match(a.get("r", ""))
            if not ref:
                continue
            body = m.group(2) or ""
            t = a.get("t", "n")
            v = re.search(r"<v>([^<]*)</v>", body)
            if t == "s" and v and v.group(1).strip().isdigit() and int(v.group(1)) < len(shared):
                cells.append((int(ref.group(2)), _col(ref.group(1)), "text", shared[int(v.group(1))], m, a))
            elif t in ("inlineStr", "str"):
                txt = "".join(_texts(body, "is")) if t == "inlineStr" else html.unescape(v.group(1)) if v else ""
                cells.append((int(ref.group(2)), _col(ref.group(1)), "text", txt, m, a))
            elif t == "n" and v and "<f" not in body:
                cells.append((int(ref.group(2)), _col(ref.group(1)), "num", v.group(1).strip(), m, a))
        if not any(c[2] == "num" for c in cells):
            continue
        header: Dict[int, str] = {}
        first_row = min(c[0] for c in cells)
        for r, c, kind, val, _, _ in cells:
            if r == first_row and kind == "text" and val.strip():
                header[c] = val.strip()
        last_text: Dict[int, tuple] = {}
        for r, c, kind, val, m, a in sorted(cells, key=lambda x: (x[0], x[1])):
            if kind == "text":
                if val.strip():
                    last_text[r] = (c, val.strip())
                continue
            try:
                num = float(val)
            except ValueError:
                continue
            style = int(a.get("s", "0") or 0)
            code = formats[style] if style < len(formats) else "#builtin0"
            # The column header, or a label right next to the cell ("Phone" | 5125550147).
            left = last_text.get(r)
            label = (header.get(c) if r != first_row else None) or (left[1] if left and left[0] == c - 1 else "")
            label = label[:80]
            if _is_date(code) and 1 <= num < 2958466:
                display = (epoch + _dt.timedelta(days=int(num))).isoformat()
            elif num.is_integer() and num >= 0:
                digits = str(int(num))
                if _SSNISH.search(label) and 7 <= len(digits) <= 9:
                    digits = digits.zfill(9)
                display = _fill(code, digits)
                if len(re.sub(r"\D", "", display)) < 7:
                    continue
            else:
                continue
            context = f"{label}: {display}" if label else display
            off = len(context) - len(display)
            for e in find(context, fast=True):
                if e.end <= off:
                    continue
                phone_fmt = bool(re.search(r"\(\d{3}\)|\d{3}-\d{3}-\d{4}", display))
                if e.type == "PHONE" and not (phone_fmt or _PHONEISH.search(label) or phone_context(context, off)):
                    continue        # a 10-digit amount or order number is not a phone number without a hint
                s, t2 = max(e.start, off) - off, e.end - off
                keep = {k: v for k, v in a.items() if k != "t"}
                found.append(NumberCell(name, m.start(), m.end(), " ".join(f'{k}="{v}"' for k, v in keep.items()),
                                        display, Entity(e.type, display[s:t2], s, t2, 1.0, e.rule, "rule"), context))
                break
    return found


def text_cell(cell: NumberCell, new_text: str) -> str:
    """The cell rewritten as an inline text cell holding new_text."""
    esc = new_text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
    space = ' xml:space="preserve"' if new_text != new_text.strip() else ""
    return f'<c {cell.attrs} t="inlineStr"><is><t{space}>{esc}</t></is></c>'


def sheet_parts(z) -> Dict[str, str]:
    """The parts number_cells reads, from an open zipfile."""
    names = set(z.namelist())
    want = sorted((n for n in names if re.match(r"xl/worksheets/sheet\d+\.xml$", n)), key=lambda n: int(re.sub(r"\D", "", n)))
    want += [n for n in ("xl/sharedStrings.xml", "xl/styles.xml", "xl/workbook.xml") if n in names]
    return {n: z.read(n).decode("utf-8") for n in want}


def note(n: int) -> Optional[str]:
    if not n:
        return None
    return (f"Excel: {n} number cell{'s' if n != 1 else ''} held personal data (phone, SSN, ID or date stored as a "
            "number) and now hold text")


def numbers_to_text(data: bytes):
    """A copy of a workbook where each number cell holding personal data is a text cell
    with the value as Excel shows it, and {shown value: type} for those cells."""
    import io
    import zipfile
    z = zipfile.ZipFile(io.BytesIO(data))
    cells = number_cells(sheet_parts(z))
    if not cells:
        return data, {}
    by_part: Dict[str, List[NumberCell]] = {}
    for c in cells:
        by_part.setdefault(c.part, []).append(c)
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as zout:
        for info in z.infolist():
            body = z.read(info.filename)
            if info.filename in by_part:
                xml = body.decode("utf-8")
                for c in sorted(by_part[info.filename], key=lambda c: c.start, reverse=True):
                    xml = xml[:c.start] + text_cell(c, c.display) + xml[c.end:]
                body = xml.encode("utf-8")
            zout.writestr(info, body)
    return out.getvalue(), {c.display: c.entity.type for c in cells}
