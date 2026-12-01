"""De-identify a file and re-identify it later with an encrypted key.

    scrubpii deidentify visits.csv                      -> visits.deidentified.csv + visits.key.json
    scrubpii deidentify letter.docx --style realistic   -> format-keeping fake values instead of PERSON_001
    scrubpii reidentify visits.deidentified.csv --key visits.key.json -> visits.reidentified.csv
    scrubpii deidentify clinic/ --health                -> clinic.deidentified/ + clinic.key.json (one key)

    from scrubpii.deid import deidentify_file, reidentify_file
    rep = deidentify_file("visits.csv", passphrase="...")     # writes the copy and the key
    reidentify_file(rep.output, rep.key_path, passphrase="...")

The same real value always gets the same stand-in (PERSON_001, EMAIL_002...), so the
copy stays usable for analysis, and two different values never share one. The key
maps the stand-ins back. It is encrypted with your passphrase (PBKDF2-HMAC-SHA256,
600,000 rounds, then AES-256-GCM) and has the same format as the key the De-Identifier
web page makes, so either one opens the other's keys.

This is pseudonymization, not anonymization: while the key exists the copy is still
personal data under the GDPR (Article 4(5)), and a detector alone can't certify HIPAA
de-identification. Keep the key apart from the copy. For a one-way copy with no key,
use mode="fake" (scrubpii redact --mode fake).

A folder gets one key, and the same value gets the same stand-in in every file. SSNs are
replaced in every common format even where the detector misses them. health={"dates": "shift"}
or {"dates": "year"} applies HIPAA Safe Harbor's date, ZIP and age rules: shifted dates move
back with the key, while cut ZIPs, 90+ ages and year-only dates are one-way.

Word, Excel and PowerPoint copies keep their layout; text, CSV and JSON files come
back byte for byte when re-identified. A PDF's text comes back as a .txt file
(needs scrubpii[files] to read the PDF). Encryption needs scrubpii[key] (cryptography).
"""
from __future__ import annotations

import base64
import hashlib
import html
import io
import json
import os
import re
import unicodedata
import zipfile
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Callable, Dict, List, Optional, Tuple, Union

from . import MODEL_ID, Entity, find, find_many
from . import fake_for as _fake_for
from .files import OFFICE, TEXT, UnsupportedFile, _esc, _part_kind, _segments
from ._deidrules import (AGE_COL, BIRTH_COL, ZIP_COL, find_dates, norm_person, offset_for, one_way_edits, person_column,
                         person_columns, shift_date, ssn_spans, zip3)

PathLike = Union[str, Path]
KEY_FORMAT = "scrubpii-key"
PAYLOAD_FORMAT = "scrubpii-deidentify"
ITERATIONS = 600_000
AAD = b"scrubpii-key/1"
STYLES = ("token", "realistic")
DATES = ("shift", "year")
LINES_PER_PIECE = 60
PROP_TAGS = ("dc:creator", "cp:lastModifiedBy")


@dataclass
class Piece:
    texts: List[str]
    part: Optional[str] = None
    nodes: Optional[List[Tuple[int, int]]] = None

    @property
    def text(self) -> str:
        return "".join(self.texts)


@dataclass
class _File:
    kind: str                       # text, office or pdf
    name: str
    pieces: List[Piece]
    bom: bool = False
    zip_bytes: Optional[bytes] = None
    parts: Dict[str, str] = field(default_factory=dict)
    numbers: Dict[str, str] = field(default_factory=dict)   # Excel numbers made text: shown value -> type
    unchecked: Dict[str, List[str]] = field(default_factory=dict)   # Office parts copied unread

    def words(self) -> str:
        return ("\n" if self.kind == "office" else "").join(p.text for p in self.pieces)


@dataclass
class DeidReport:
    """What deidentify_file did. Never holds the values themselves."""
    source: str
    output: str
    key_path: Optional[str]
    style: str
    found: Dict[str, int] = field(default_factory=dict)
    values: int = 0
    notes: List[str] = field(default_factory=list)
    files: int = 1
    tables: List[Tuple[str, Optional[str]]] = field(default_factory=list)   # (copy, re-identification risk line)

    @property
    def total(self) -> int:
        return sum(self.found.values())


# ---------------------------------------------------------------- reading
def _text_pieces(text: str) -> List[Piece]:
    lines = text.split("\n")
    out = []
    for i in range(0, len(lines), LINES_PER_PIECE):
        last = i + LINES_PER_PIECE >= len(lines)
        out.append(Piece(["\n".join(lines[i:i + LINES_PER_PIECE]) + ("" if last else "\n")]))
    return out


def _pdf_pages(data: bytes) -> List[str]:
    try:
        import pypdfium2 as pdfium
    except ImportError as e:
        raise UnsupportedFile("reading PDFs needs pypdfium2: pip install scrubpii[files]") from e
    try:
        pdf = pdfium.PdfDocument(data)
    except pdfium.PdfiumError as e:
        raise UnsupportedFile(f"can't open this PDF ({e}); it may be password-protected or damaged")
    from . import _ocr
    pages = []
    for i in range(len(pdf)):
        tp = pdf[i].get_textpage()
        text = tp.get_text_range().replace("\r\n", "\n")
        tp.close()
        if not text.strip() and _ocr.available():
            # A scanned page: read its words with OCR (scrubpii[ocr]).
            text, _ = _ocr.read_image(pdf[i].render(scale=150 / 72).to_pil())
        pages.append(text)
    pdf.close()
    return pages


def _read(name: str, data: bytes, numbers: bool = False) -> _File:
    """numbers=True: Excel number cells that hold personal data (a phone, SSN, ID or birth date
    stored as a number) become text cells first, so they are de-identified like text."""
    ext = Path(name).suffix.lower()
    if ext in OFFICE:
        try:
            z = zipfile.ZipFile(io.BytesIO(data))
        except zipfile.BadZipFile:
            raise UnsupportedFile("this document is password-protected or damaged (it is not a zip package)")
        found_numbers: Dict[str, str] = {}
        if numbers and ext in (".xlsx", ".xlsm"):
            from ._xlsx import numbers_to_text
            data, found_numbers = numbers_to_text(data)
            z = zipfile.ZipFile(io.BytesIO(data))
        f = _File("office", name, [], zip_bytes=data, numbers=found_numbers)
        for n in z.namelist():
            if not n.endswith(".xml"):
                continue
            kind = _part_kind(n)
            if kind == "p":
                kind = "a" if b"<a:t" in z.read(n) else None
            if not kind:
                continue
            xml = z.read(n).decode("utf-8")
            if kind == "x" and n.startswith("xl/worksheets/") and "<is>" not in xml:
                continue
            f.parts[n] = xml
            for nodes, texts in _segments(xml, kind):
                f.pieces.append(Piece(texts, n, nodes))
        for n in z.namelist():
            kind = _extra_kind(n)
            if not kind:
                continue
            xml = z.read(n).decode("utf-8")
            if kind == "r" and 'TargetMode="External"' not in xml:
                continue
            f.parts[n] = xml
            for nodes in _extra_segments(xml, kind):
                a, b = nodes
                t = html.unescape(xml[a:b])
                f.pieces.append(Piece([_uri_decode(t) if kind == "r" else t], n, [nodes]))
        if not f.parts:
            raise UnsupportedFile("no text found in this document")
        f.unchecked = _unchecked(z.namelist(), f.parts)
        return f
    if ext == ".pdf":
        pages = _pdf_pages(data)
        if not "".join(pages).strip():
            from . import _ocr
            raise UnsupportedFile("this PDF has no text layer (a scanned image?)" + (
                "" if _ocr.available() else "; install OCR to read it: pip install scrubpii[ocr]"))
        return _File("pdf", name, _text_pieces("\n\f\n".join(pages)))
    if ext and ext not in TEXT and ext not in (".csv", ".json", ".jsonl"):
        raise UnsupportedFile(f"{ext} files aren't supported")
    bom = data[:3] == b"\xef\xbb\xbf"
    try:
        text = data[3 if bom else 0:].decode("utf-8")
    except UnicodeDecodeError:
        raise UnsupportedFile("this is not a UTF-8 text file")
    if "\0" in text:
        raise UnsupportedFile("this looks like a binary file")
    return _File("text", name, _text_pieces(text), bom=bom)


# Document properties a person can type (title, subject, description, keywords, category,
# company, manager, custom properties; author names: see PROP_TAGS) and the addresses of
# links out of the package (mailto:, web links). Each one is a piece of its own.
_PROP_TAG = r"(?:dc:title|dc:subject|dc:description|cp:keywords|cp:category|cp:contentStatus|Company|Manager|HyperlinkBase|vt:lpwstr|vt:lpstr)"
_EXTRA = {
    "p": re.compile(r"<" + _PROP_TAG + r"\b[^>]*(?<!/)>([^<]*)</" + _PROP_TAG + r">"),
    "r": re.compile(r'<Relationship\b(?=[^>]*\bTargetMode="External")[^>]*?\bTarget="([^"]*)"'),
}


def _extra_kind(name: str) -> Optional[str]:
    if re.fullmatch(r"docProps/(core|app|custom)\.xml", name):
        return "p"
    if re.search(r"(^|/)_rels/[^/]*\.rels$", name):
        return "r"
    return None


def _extra_segments(xml: str, kind: str) -> List[Tuple[int, int]]:
    return [(m.start(1), m.end(1)) for m in _EXTRA[kind].finditer(xml)]


# A link's address is read with %20 and %C3%A9 decoded, so "Maria%20Lopez" is found; escapes
# of reserved characters (%26, %3F...) stay as they are, so the link means the same.
_RESERVED = re.compile(r"[;/?:@&=+$,#%\x00-\x1f]")


def _uri_decode(t: str) -> str:
    from urllib.parse import unquote

    def run(m):
        try:
            d = unquote(m.group(0), errors="strict")
        except UnicodeDecodeError:
            return m.group(0)
        return m.group(0) if _RESERVED.search(d) else d
    return re.sub(r"(?:%[0-9A-Fa-f]{2})+", run, t)


def _uri_encode(t: str) -> str:
    from urllib.parse import quote
    return re.sub(r'[\s"<>]|[^\x00-\x7F]+', lambda m: quote(m.group(0), safe=""), t)


def _unchecked(names: List[str], parts: Dict[str, str]) -> Dict[str, List[str]]:
    """What an Office package holds that is copied as it is, unread: pictures, embedded files,
    macros, ActiveX controls and custom XML data (the same list the web page shows)."""
    out: Dict[str, List[str]] = {"images": [], "embedded": [], "macros": [], "other": []}
    for n in names:
        if n in parts or n.endswith(".rels") or n == "[Content_Types].xml" or n.endswith("/"):
            continue
        if "/media/" in n:
            out["images"].append(n)
        elif "/embeddings/" in n:
            out["embedded"].append(n)
        elif re.search(r"vbaProject|vbaData|/activeX/", n, re.I):
            out["macros"].append(n)
        elif re.fullmatch(r"customXml/item[0-9]*\.xml", n):
            out["other"].append(n)
    return out


# ---------------------------------------------------------------- finding
_DATEISH = re.compile(r"DATE|DOB|BIRTH|AGE|ZIP|POSTAL", re.I)
_HEALTH_KEPT = re.compile(r"^([0-9]{4}|[0-9]{3}\*\*|90\+|[0-9]{4} or earlier)$")


def _detect_all(f: _File, min_score: float, model: str, fast: bool, health: Optional[dict] = None,
                pivot: int = 2026) -> List[List[Entity]]:
    """What the detector finds per piece, plus every SSN (ssn_spans), before repeats are spread."""
    texts = [p.text for p in f.pieces]
    found = [find(t, min_score, model, fast=True) for t in texts] if fast else find_many(texts, min_score, model)
    found = [list(x) for x in found]
    # SSNs: the SSN pass wins over a detector find it overlaps, unless that find holds it whole.
    for k, t in enumerate(texts):
        ssn = ssn_spans(t)
        if not ssn:
            continue
        found[k] = [e for e in found[k] if not any(e.start < x["end"] and e.end > x["start"] and not (
            e.start <= x["start"] and e.end >= x["end"] and e.end - e.start > x["end"] - x["start"]) for x in ssn)]
        for x in ssn:
            if not any(e.start <= x["start"] and e.end >= x["end"] for e in found[k]):
                found[k].append(Entity("SSN", x["text"], x["start"], x["end"], 1.0, source="ssn-last4" if x.get("last4") else "ssn"))
        found[k].sort(key=lambda e: e.start)
    # Excel numbers made text: the shown value alone ("123456789") lacks the header that said SSN.
    if f.numbers:
        for k, p in enumerate(f.pieces):
            typ = f.numbers.get(p.text)
            if typ and not any(e.start <= 0 and e.end >= len(p.text) for e in found[k]):
                found[k] = [Entity(typ, p.text, 0, len(p.text), 1.0, "a number cell with a personal-data header", "rule")]
    if f.kind == "text" and Path(f.name).suffix.lower() in (".csv", ".tsv"):
        _columns(f, found)
    # Health mode: dates, ZIPs and ages have their own rules, so a date find over them gets no stand-in.
    if health:
        for k, t in enumerate(texts):
            dates = find_dates(t, pivot)
            found[k] = [e for e in found[k] if not (_DATEISH.search(e.type) and (
                _HEALTH_KEPT.match(e.text.strip()) or any(e.start < d["end"] and e.end > d["start"] for d in dates)))]
    return found


def _plan_all(founds: List[Tuple[_File, List[List[Entity]]]], reject=(), add=()) -> List[List[List[Entity]]]:
    """Every other place a found value appears is hidden too (in every file), so a name caught once
    is caught everywhere. reject: real values to leave as they are. add: [(value, type)] the
    detector missed, replaced everywhere."""
    reject = set(reject)
    add = [(v, t or "OTHER") for v, t in add if v and v.strip() and v not in reject]
    known: Dict[str, str] = {}
    for v, t in add:
        known.setdefault(v, t)
    for _, found in founds:
        for ents in found:
            for e in ents:
                if e.source != "ssn-last4" and len(e.text.strip()) >= 3:
                    known.setdefault(e.text, e.type)
    for v in reject:
        known.pop(v, None)
    for v, t in list(known.items()):
        if t == "PERSON" and re.search(r"\s", v):
            for part in v.split():
                if len(part) > 3 and part[0].isupper() and part[1:2].islower() and part not in reject:
                    known.setdefault(part, t)
    added = {v for v, _ in add}

    def rx_of(vals):
        if not vals:
            return None
        alts = "|".join(re.escape(v) for v in sorted(vals, key=len, reverse=True))
        return re.compile(rf"(?<![\w@.-])(?:{alts})(?![\w@-])")

    add_rx, rx = rx_of(added), rx_of([v for v in known if v not in added])
    plans = []
    for f, found in founds:
        out = []
        for p, ents in zip(f.pieces, found):
            text = p.text
            spans = [(e.start, e.end, e.text, e.type, e.source) for e in ents if e.text not in reject]
            if add_rx:
                for m in add_rx.finditer(text):
                    a, b = m.span()
                    spans = [x for x in spans if not (x[0] < b and x[1] > a)]
                    spans.append((a, b, m.group(0), known[m.group(0)], "added"))
            if rx:
                for m in rx.finditer(text):
                    a, b = m.span()
                    over = [x for x in spans if x[0] < b and x[1] > a]
                    # A longer known value wins over shorter finds inside it ("Maria" -> "Maria Lopez").
                    if any(x[4] == "added" or x[0] < a or x[1] > b or (x[0] == a and x[1] == b) for x in over):
                        continue
                    spans = [x for x in spans if x not in over]
                    spans.append((a, b, m.group(0), known[m.group(0)], "repeat"))
            clean = []
            for x in sorted((x for x in spans if x[1] > x[0] and x[2].strip()), key=lambda x: (x[0], -(x[1] - x[0]))):
                if clean and x[0] < clean[-1][1]:
                    continue
                clean.append(x)
            out.append([Entity(t, v, a, b, 1.0, source=src) for a, b, v, t, src in clean])
        plans.append(out)
    return plans


def _find_all(f: _File, min_score: float, model: str, fast: bool) -> List[List[Entity]]:
    return _plan_all([(f, _detect_all(f, min_score, model, fast))])[0]


# CSV and TSV: when the header says what a column holds ("patient", "email") or most of
# its cells were found as one kind, every cell in the column is hidden whole.
_HEADER_TYPES = [
    (re.compile(r"e-?mail", re.I), "EMAIL"), (re.compile(r"phone|mobile|cell|fax|tel\b", re.I), "PHONE"),
    (re.compile(r"(^|[^a-z])(ssn|social)", re.I), "SSN"), (re.compile(r"dob|birth", re.I), "DATE_OF_BIRTH"),
    (re.compile(r"address|street", re.I), "ADDRESS"),
    (re.compile(r"^(?!.*(product|file|company|item|org|business|brand|street|city|state|country|host|domain|table|column|field|plan|drug|test|type))"
                r".*(name|patient|client|customer|clinician|doctor|physician|provider|contact|owner|employee|member|person|author|nurse|agent|guardian)", re.I), "PERSON"),
]


def csv_cells(text: str, delim: str):
    """[[(start, end, quoted)]] per row, as offsets into text (inside the quotes for quoted cells)."""
    rows, row, i, n = [], [], 0, len(text)
    while i <= n:
        if i == n:
            if row:
                rows.append(row)
            break
        a, quoted = i, False
        if text[i] == '"':
            quoted = True
            i += 1
            while i < n and not (text[i] == '"' and (i + 1 >= n or text[i + 1] != '"')):
                i += 2 if text[i] == '"' else 1
            a, b = a + 1, i
            i += 1
        else:
            while i < n and text[i] not in (delim, "\n", "\r"):
                i += 1
            b = i
        row.append((a, b, quoted))
        while i < n and text[i] not in (delim, "\n", "\r"):
            i += 1
        if i >= n:
            rows.append(row)
            break
        if text[i] == delim:
            i += 1
            continue
        if text[i] == "\r" and i + 1 < n and text[i + 1] == "\n":
            i += 1
        i += 1
        rows.append(row)
        row = []
    return rows


def _columns(f: "_File", found: List[List[Entity]]) -> None:
    text = "".join(p.text for p in f.pieces)
    rows = csv_cells(text, "\t" if Path(f.name).suffix.lower() == ".tsv" else ",")
    if len(rows) < 2:
        return
    starts, off = [], 0
    for p in f.pieces:
        starts.append(off)
        off += len(p.text)

    def piece_of(pos: int) -> int:
        k = len(starts) - 1
        while k > 0 and starts[k] > pos:
            k -= 1
        return k

    allf = [(e.start + starts[k], e.end + starts[k], e.type) for k, ents in enumerate(found) for e in ents]
    header = [text[a:b] for a, b, _ in rows[0]]
    for j, name in enumerate(header):
        cells = [r[j] for r in rows[1:] if len(r) > j and text[r[j][0]:r[j][1]].strip()]
        if not cells:
            continue
        typ = next((t for rx, t in _HEADER_TYPES if rx.search(name)), None)
        if not typ:
            votes: Dict[str, int] = {}
            for a, b, _ in cells:
                ln = len(text[a:b].strip())
                hit = next((t for s, e, t in allf if s >= a and e <= b and (e - s) >= 0.6 * ln), None)
                if hit:
                    votes[hit] = votes.get(hit, 0) + 1
            if votes:
                best = max(votes.items(), key=lambda kv: kv[1])
                if best[1] >= max(2, len(cells) * 0.5):
                    typ = best[0]
        if not typ:
            continue
        for c0, c1, quoted in cells:
            raw = text[c0:c1]
            if quoted and '""' in raw:
                continue
            a, b = c0 + len(raw) - len(raw.lstrip()), c1 - (len(raw) - len(raw.rstrip()))
            k = piece_of(a)
            if piece_of(b - 1) != k:
                continue
            pa, pb = a - starts[k], b - starts[k]
            if any(e.start == pa and e.end == pb for e in found[k]):
                continue
            found[k] = [e for e in found[k] if e.end <= pa or e.start >= pb]
            found[k].append(Entity(typ, text[a:b], pa, pb, 1.0, source="column"))


# ---------------------------------------------------------------- stand-ins
def token_name(type_: str) -> str:
    return re.sub(r"[^A-Z]+", "_", type_.upper().replace("'", "")).strip("_") or "VALUE"


def _realistic(e: Entity, seed: str) -> str:
    import sys
    pkg = sys.modules[__package__]
    old = pkg._FAKE_SEED
    pkg._FAKE_SEED = seed + "|"
    try:
        return _fake_for(e)
    finally:
        pkg._FAKE_SEED = old


class _State:
    """Shared by every file of a batch, so one person gets one stand-in in all of them."""
    def __init__(self, original: str):
        self.by_real: Dict[str, str] = {}
        self.taken: set = set()
        self.counts: Dict[str, int] = {}
        self.entries: List[dict] = []
        self.original = original


def _assign(f: _File, plan: List[List[Entity]], style: str, seed: str, state: Optional[_State] = None, health: Optional[dict] = None):
    st = state or _State(f.words())
    is_json = f.kind == "text" and Path(f.name).suffix.lower() in JSON_EXT

    def pick(e: Entity, text: str) -> str:
        # JSON: a value outside quotes (a numeric SSN) gets a quoted stand-in of its own, so
        # the copy still parses; the key turns "SSN_002" back into the bare number.
        bare = is_json and outside_json_string(text, e.start)
        ident = f"\0json\0{e.text}" if bare else e.text
        if ident in st.by_real:
            return st.by_real[ident]
        stand = None
        # Health mode keeps dates as tokens: a fake date could be moved by the date shift.
        if style == "realistic" and not (health and _DATEISH.search(e.type)):
            for salt in range(80):
                cand = _realistic(e, f"{seed}|{salt}")
                if cand and cand != e.text and cand not in st.taken and cand not in st.original and cand.strip() == cand:
                    stand = cand
                    break
        if stand is None:
            n = token_name(e.type)
            while True:
                st.counts[n] = st.counts.get(n, 0) + 1
                stand = f"{n}_{st.counts[n]:03d}"
                if stand not in st.taken and stand not in st.original:
                    break
        st.taken.add(stand)
        if bare:
            stand = json.dumps(stand, ensure_ascii=False)
        st.by_real[ident] = stand
        st.entries.append({"standIn": stand, "real": e.text, "type": e.type})
        return stand

    texts = [_rewrite(p.texts, [(e.start, e.end, pick(e, p.text)) for e in ents]) for p, ents in zip(f.pieces, plan)]
    return texts, st.entries


JSON_EXT = (".json", ".jsonl", ".ndjson", ".geojson")


def outside_json_string(text: str, pos: int) -> bool:
    """Is pos outside every JSON string? Strings can't hold a raw line break, so reading from
    the start of pos's line is enough."""
    in_str, i = False, text.rfind("\n", 0, pos) + 1
    while i < pos:
        ch = text[i]
        if in_str:
            if ch == "\\":
                i += 1
            elif ch == '"':
                in_str = False
        elif ch == '"':
            in_str = True
        i += 1
    return not in_str


def _check_json(name: str, before: str, after: str) -> None:
    """A JSON or JSON Lines copy must parse wherever the original did."""
    def parses(t: str) -> bool:
        try:
            json.loads(t)
            return True
        except ValueError:
            return False
    if Path(name).suffix.lower() in (".jsonl", ".ndjson"):
        old = before.split("\n")
        for i, line in enumerate(after.split("\n")):
            if line.strip() and parses(old[i] if i < len(old) else "") and not parses(line):
                raise RuntimeError(f"{name}: the de-identified copy is not valid JSON (line {i + 1}), so nothing was written")
    elif parses(before) and not parses(after):
        raise RuntimeError(f"{name}: the de-identified copy is not valid JSON, so nothing was written")


def _rewrite(texts: List[str], edits: List[Tuple[int, int, str]]) -> List[str]:
    """Each replacement goes in the node where its item starts; the rest is cut from the nodes it spills into."""
    if not edits:
        return list(texts)
    starts, pos = [], 0
    for t in texts:
        starts.append(pos)
        pos += len(t)
    out = list(texts)
    for start, end, to in sorted(edits, key=lambda x: -x[0]):
        first = True
        for i, t in enumerate(texts):
            a, b = starts[i], starts[i] + len(t)
            lo, hi = max(a, start), min(b, end)
            if lo >= hi:
                continue
            out[i] = out[i][:lo - a] + (to if first else "") + out[i][hi - a:]
            first = False
    return out


def _restorer(entries: List[dict]):
    m = {e["standIn"]: e["real"] for e in entries}
    if not m:
        return None, m
    return re.compile("|".join(re.escape(k) for k in sorted(m, key=len, reverse=True))), m


def restore_text(text: str, entries: List[dict]) -> str:
    """Stand-ins back to real values, in one pass (a value put back is never rewritten)."""
    rx, m = _restorer(entries)
    return rx.sub(lambda x: m[x.group(0)], text) if rx else text


def _restore_pieces(f: _File, entries: List[dict]):
    rx, m = _restorer(entries)
    counter: Dict[str, int] = {}
    out = []
    for p in f.pieces:
        if not rx:
            out.append(list(p.texts))
            continue
        edits = []
        for x in rx.finditer(p.text):
            edits.append((x.start(), x.end(), m[x.group(0)]))
            counter[x.group(0)] = counter.get(x.group(0), 0) + 1
        out.append(_rewrite(p.texts, edits))
    return out, counter


# ---------------------------------------------------------------- writing
def _props(xml: str, removed: Optional[Dict[str, str]] = None, put: bool = False):
    got: Dict[str, str] = {}
    for tag in PROP_TAGS:
        rx = re.compile(rf"(<{tag}\b[^>]*>)(.*?)(</{tag}>)", re.S)
        if put:
            if removed and tag in removed:
                xml = rx.sub(lambda m: m.group(1) + removed[tag] + m.group(3), xml, count=1)
        else:
            m = rx.search(xml)
            if m and m.group(2).strip():
                got[tag] = m.group(2)
                xml = xml[:m.start(2)] + xml[m.end(2):]
    return xml, got


def _write(f: _File, texts: List[List[str]], props: Optional[Callable[[str], str]] = None) -> bytes:
    if f.kind in ("text", "pdf"):
        out = "".join("".join(t) for t in texts).encode("utf-8")
        return (b"\xef\xbb\xbf" + out) if f.bom else out
    edits: Dict[str, List[Tuple[int, int, str]]] = {}
    for p, new in zip(f.pieces, texts):
        for (a, b), old, nw in zip(p.nodes, p.texts, new):
            if nw != old:
                rels = p.part.endswith(".rels")
                edits.setdefault(p.part, []).append((a, b, _esc(_uri_encode(nw)).replace('"', "&quot;") if rels else _esc(nw)))
    zin = zipfile.ZipFile(io.BytesIO(f.zip_bytes))
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as zout:
        for info in zin.infolist():
            body = zin.read(info.filename)
            core = info.filename == "docProps/core.xml" and props
            if info.filename in edits or core:
                xml = f.parts.get(info.filename) or body.decode("utf-8")
                for a, b, s in sorted(edits.get(info.filename, []), reverse=True):
                    xml = xml[:a] + s + xml[b:]
                if core:
                    xml = props(xml)
                body = xml.encode("utf-8")
            zout.writestr(info, body)
    return out.getvalue()


def out_name(name: str, kind: str) -> str:
    """report.docx -> report.deidentified.docx (a folder path in name is kept)."""
    from pathlib import PurePosixPath
    p = PurePosixPath(name)
    return str(p.with_name(f"{p.stem}.deidentified{'.txt' if kind == 'pdf' else (p.suffix or '.txt')}"))


def scrub_name(name: str, entries: List[dict]) -> str:
    """A file or folder name can name the person ("Maria_Lopez_case.docx"): every value the key
    replaces is taken out of it, written with spaces, _ , - or . between its words and in any
    case, and its stand-in put there instead (the same as the web page)."""
    out = name
    for e in sorted((e for e in entries if len(e["real"].strip()) >= 3), key=lambda e: -len(e["real"])):
        words = [re.escape(w) for w in re.split(r"[\s_.-]+", e["real"].strip()) if w]
        if not words:
            continue
        rx = re.compile(r"(?<![^\W_])" + r"[\s_.-]*".join(words) + r"(?![^\W_])", re.I)
        to = re.sub(r"[^\w-]+", "_", e["standIn"].strip('"'))
        out = rx.sub(lambda _m: to, out)
    return out


def key_name(name: str) -> str:
    return f"{Path(name).stem}.key.json"


def restored_name(name: str) -> str:
    if re.search(r"\.deidentified(\.[^.]+)$", name):
        return re.sub(r"\.deidentified(\.[^.]+)$", r".reidentified\1", name)
    from pathlib import PurePosixPath
    p = PurePosixPath(name)
    return str(p.with_name(f"{p.stem}.reidentified{p.suffix}"))


# ---------------------------------------------------------------- the key
def _b64(b: bytes) -> str:
    return base64.b64encode(b).decode("ascii")


def _aes():
    try:
        from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    except ImportError as e:
        raise RuntimeError("encrypting the key needs cryptography: pip install scrubpii[key]") from e
    return AESGCM


def _derive(passphrase: str, salt: bytes, iterations: int) -> bytes:
    return hashlib.pbkdf2_hmac("sha256", unicodedata.normalize("NFC", passphrase).encode("utf-8"), salt, iterations, 32)


def lock_key(payload: dict, passphrase: str, iterations: int = ITERATIONS) -> str:
    """The key file's text: the payload encrypted with the passphrase. The header holds no values."""
    if not passphrase or len(passphrase) < 8:
        raise ValueError("the passphrase must be at least 8 characters")
    AESGCM = _aes()
    salt, iv = os.urandom(16), os.urandom(12)
    data = AESGCM(_derive(passphrase, salt, iterations)).encrypt(iv, json.dumps(payload, ensure_ascii=False).encode("utf-8"), AAD)
    # Version 2 marks a key that needs scrubpii 0.11+ to be read right (a batch, or shifted
    # dates), so an older reader refuses it instead of leaving dates moved.
    # Version 3: shifted dates that follow a person across files by name -> ID links.
    version = 3 if (payload.get("health") or {}).get("aliases") else 2 if payload.get("batch") or (payload.get("health") or {}).get("secret") else 1
    doc = {"format": KEY_FORMAT, "version": version,
           "kdf": {"name": "PBKDF2-HMAC-SHA256", "iterations": iterations, "salt": _b64(salt)},
           "cipher": {"name": "AES-256-GCM", "iv": _b64(iv)},
           "note": "Re-identification key from the De-Identifier (scrubpii). Keep it apart from the de-identified file. "
                   "Open it with the passphrase at https://chadtollison.github.io/privacy-tools/de-identify/ or with `scrubpii reidentify`.",
           "data": _b64(data)}
    return json.dumps(doc, indent=2) + "\n"


def unlock_key(text: str, passphrase: str) -> dict:
    try:
        k = json.loads(text)
    except ValueError:
        raise ValueError("this isn't a key file (it isn't JSON)")
    if not isinstance(k, dict) or k.get("format") != KEY_FORMAT or not all(x in k for x in ("kdf", "cipher", "data")):
        raise ValueError("this isn't a De-Identifier key file")
    if k.get("version") not in (1, 2, 3):
        raise ValueError(f"this key file is version {k.get('version')}; this scrubpii reads versions 1 to 3")
    AESGCM = _aes()
    from cryptography.exceptions import InvalidTag
    key = _derive(passphrase, base64.b64decode(k["kdf"]["salt"]), int(k["kdf"]["iterations"]))
    try:
        plain = AESGCM(key).decrypt(base64.b64decode(k["cipher"]["iv"]), base64.b64decode(k["data"]), AAD)
    except InvalidTag:
        raise ValueError("wrong passphrase, or the key file was changed")
    payload = json.loads(plain.decode("utf-8"))
    if payload.get("format") != PAYLOAD_FORMAT:
        raise ValueError("the key file holds something other than a De-Identifier key")
    return payload


def make_passphrase() -> str:
    """Easy to type: 6 groups of 4 letters and digits (about 124 bits)."""
    alpha = "abcdefghjkmnpqrstuvwxyz23456789"
    import secrets
    return "-".join("".join(secrets.choice(alpha) for _ in range(4)) for _ in range(6))


# ---------------------------------------------------------------- health mode and table fixes
def _is_table(f: _File) -> bool:
    return f.kind == "text" and Path(f.name).suffix.lower() in (".csv", ".tsv")


def _delim(f: _File) -> str:
    return "\t" if Path(f.name).suffix.lower() == ".tsv" else ","


def _with_texts(f: _File, texts: List[List[str]]) -> _File:
    return _File(f.kind, f.name, [Piece(list(t), p.part, p.nodes) for p, t in zip(f.pieces, texts)], f.bom, f.zip_bytes, f.parts,
                 f.numbers)


def _edit_pieces(texts: List[List[str]], edits: List[Tuple[int, int, str]]) -> List[List[str]]:
    """Whole-text edits of a text file, put into its pieces."""
    starts, o = [], 0
    for t in texts:
        starts.append(o)
        o += len("".join(t))
    per: List[list] = [[] for _ in texts]
    for a, b, to in edits:
        k = len(starts) - 1
        while k > 0 and starts[k] > a:
            k -= 1
        if b - starts[k] > len("".join(texts[k])):
            continue
        per[k].append((a - starts[k], b - starts[k], to))
    return [_rewrite(t, e) for t, e in zip(texts, per)]


def table_cells(text: str, delim: str):
    rows = csv_cells(text, delim)
    header = [text[a:b] for a, b, _ in rows[0]] if rows else []
    return header, rows[1:]


def table_of(f: _File, texts: Optional[List[List[str]]] = None) -> dict:
    """{"cols", "rows"} of a CSV/TSV (for scrubpii.risk)."""
    text = "".join("".join(t) for t in (texts if texts is not None else [p.texts for p in f.pieces]))
    header, rows = table_cells(text, _delim(f))
    return {"cols": header, "rows": [[text[r[j][0]:r[j][1]] if j < len(r) else "" for j in range(len(header))]
                                     for r in rows if any(c[1] > c[0] for c in r)]}


def _prepare(f: _File, health: Optional[dict], fix: Optional[dict], now: int):
    """The one-way changes, made before anything is found: health mode's ZIP, age and date rules,
    and the generalizing scrubpii.risk suggests for a table (fix: {column: step})."""
    counts: Dict[str, int] = {}
    if not health and not fix:
        return f, counts
    from .risk import generalize
    texts = [list(p.texts) for p in f.pieces]
    dates = (health or {}).get("dates", "year")
    if _is_table(f):
        text = "".join("".join(t) for t in texts)
        header, rows = table_cells(text, _delim(f))
        edits = []
        for r in rows:
            for j, (a, b, _) in enumerate(r):
                v, name = text[a:b], (header[j] if j < len(header) else "").strip()
                if not v.strip():
                    continue
                if fix and name in fix:
                    to = generalize(v, fix[name])
                    if to != v:
                        edits.append((a, b, to))
                        counts["generalized"] = counts.get("generalized", 0) + 1
                    continue
                if not health:
                    continue
                if ZIP_COL.search(name) and re.fullmatch(r"\s*[0-9]{5}(-[0-9]{4})?\s*", v):
                    edits.append((a, b, zip3(v.strip())))
                    counts["zip"] = counts.get("zip", 0) + 1
                    continue
                if AGE_COL.search(name) and re.fullmatch(r"\s*[0-9]{2,3}\s*", v):
                    if int(v) >= 90:
                        edits.append((a, b, "90+"))
                        counts["age"] = counts.get("age", 0) + 1
                    continue
                # A birth year on its own (birth_year 1930) shows an age over 89 as plainly as the age.
                if BIRTH_COL.search(name) and re.fullmatch(r"\s*[0-9]{4}\s*", v):
                    if int(v) <= now - 90:
                        edits.append((a, b, f"{now - 90} or earlier"))
                        counts["birth90"] = counts.get("birth90", 0) + 1
                    continue
                bc = (lambda _: True) if BIRTH_COL.search(name) else None
                for s0, e0, to in one_way_edits(v, dates, now, now, counts, bc):
                    edits.append((a + s0, a + e0, to))
        texts = _edit_pieces(texts, edits)
    elif health:
        texts = [_rewrite(p.texts, one_way_edits(p.text, dates, now, now, counts)) for p in f.pieces]
    if not counts:
        return f, counts
    if f.kind == "office":
        g = _read(f.name, _write(f, texts))
        g.numbers = f.numbers
        return g, counts
    return _with_texts(f, texts), counts


def person_aliases(files: List[_File]) -> Dict[str, str]:
    """One person, one date shift, in every file: a table with both a patient ID and a name links
    the name to the ID, so a letter that names the patient (or a table with only the name) shifts
    by the ID's offset. A name that goes with two IDs is two people and is left unlinked."""
    m: Dict[str, str] = {}
    clash = set()
    for f in files:
        if not _is_table(f):
            continue
        text = f.words()
        header, rows = table_cells(text, _delim(f))
        i, n = person_columns(header)
        if i < 0 or n < 0:
            continue
        for r in rows:
            pid = text[r[i][0]:r[i][1]].strip() if i < len(r) else ""
            who = norm_person(text[r[n][0]:r[n][1]]) if n < len(r) else ""
            if not pid or not who:
                continue
            if who in m and m[who] != pid:
                clash.add(who)
            m[who] = pid
    for who in clash:
        m.pop(who, None)
    return m


def _shift_texts(f: _File, texts: List[List[str]], meta: dict, entries: List[dict], secret: str, pivot: int, direction: int = 1,
                 aliases: Optional[Dict[str, str]] = None):
    """Move dates: one offset per person (the row's patient column in a table, the person a
    document names most otherwise; the file's own offset when there is none)."""
    cache: Dict[str, int] = {}

    def days(person: str) -> int:
        if not person or not person.strip():
            return meta["docOffset"]
        who = (aliases or {}).get(norm_person(person), person)     # a name -> that person's ID
        if who not in cache:
            cache[who] = offset_for(secret, who)
        return cache[who]

    shifted = 0
    if _is_table(f):
        text = "".join("".join(t) for t in texts)
        header, rows = table_cells(text, _delim(f))
        pc = next((j for j, h in enumerate(header) if h.strip() == meta.get("personColumn")), -1) if meta.get("personColumn") is not None else -1
        edits = []
        for r in rows:
            cell = text[r[pc][0]:r[pc][1]] if 0 <= pc < len(r) else ""
            d = days(restore_text(cell, entries))
            for a, b, _ in r:
                for dt in find_dates(text[a:b], pivot):
                    edits.append((a + dt["start"], a + dt["end"], shift_date(dt, direction * d)))
                    shifted += 1
        return _edit_pieces(texts, edits), shifted
    d = days(meta["docPerson"]) if meta.get("docPerson") else meta["docOffset"]
    out = []
    for t in texts:
        e = [(dt["start"], dt["end"], shift_date(dt, direction * d)) for dt in find_dates("".join(t), pivot)]
        shifted += len(e)
        out.append(_rewrite(t, e))
    return out, shifted


def _shift_meta(f: _File, plan: List[List[Entity]]) -> dict:
    import secrets
    doc_offset = (secrets.randbelow(731) - 365) or 1
    if _is_table(f):
        header, _ = table_cells(f.words(), _delim(f))
        j = person_column(header)
        return ({"personColumn": header[j].strip()} if j >= 0 else {}) | {"docOffset": doc_offset}
    n: Dict[str, int] = {}
    for ents in plan:
        for e in ents:
            if re.search(r"PERSON|NAME", e.type, re.I) and re.search(r"\s", e.text.strip()):
                n[e.text] = n.get(e.text, 0) + 1
    top = max(n.items(), key=lambda kv: kv[1])[0] if n else None   # first seen wins a tie, as on the page
    return ({"docPerson": top} if top else {}) | {"docOffset": doc_offset}


# ---------------------------------------------------------------- whole jobs
@dataclass
class _Scan:
    name: str
    data: bytes
    file: _File
    found: List[List[Entity]]
    counts: Dict[str, int]


def _scan(name: str, data: bytes, min_score: float, model: str, fast: bool, health: Optional[dict], fix: Optional[dict], now: int) -> _Scan:
    f, counts = _prepare(_read(name, data, numbers=True), health, fix, now)
    return _Scan(name, data, f, _detect_all(f, min_score, model, fast, health, now), counts)


def _build(scans: List[_Scan], plans, style: str, seed: str, health: Optional[dict], secret: Optional[str], now: int, batch: bool):
    shift = bool(health) and health.get("dates") == "shift"
    if shift and secret is None:
        secret = _b64(os.urandom(32))
    st = _State("\0".join(sc.file.words() for sc in scans))
    linked = (person_aliases([sc.file for sc in scans]) or None) if shift else None
    outs, metas, found = [], [], {}
    for sc, plan in zip(scans, plans):
        f = sc.file
        texts, _ = _assign(f, plan, style, seed, st, health)
        meta = None
        if shift:
            meta = _shift_meta(f, plan)
            texts, _ = _shift_texts(f, texts, meta, st.entries, secret, now, aliases=linked)
        removed: Dict[str, str] = {}

        def scrub(xml: str) -> str:
            new, got = _props(xml)
            removed.update(got)
            return new

        out = _write(f, texts, scrub)
        # Round trip: move dates back and put the values back; it must give exactly the words.
        again = _read(out_name(sc.name, f.kind), out)
        back = [list(p.texts) for p in again.pieces]
        if shift:
            back, _ = _shift_texts(again, back, meta, st.entries, secret, now, -1, aliases=linked)
        if f.kind == "text" and Path(sc.name).suffix.lower() in JSON_EXT:
            _check_json(sc.name, f.words(), again.words())
        restored, _ = _restore_pieces(_with_texts(again, back), st.entries)
        got = ("\n" if again.kind == "office" else "").join("".join(t) for t in restored)
        if got != f.words():
            raise RuntimeError(f"{sc.name}: the round-trip check failed (putting the values back didn't give the original), "
                               "so nothing was written. Try the other style.")
        for ents in plan:
            for e in ents:
                found[e.type] = found.get(e.type, 0) + 1
        m = {"source": {"name": sc.name, "kind": f.kind, "sha256": hashlib.sha256(sc.data).hexdigest()},
             "output": {"name": out_name(sc.name, f.kind), "sha256": hashlib.sha256(out).hexdigest()}}
        if any(f.unchecked.values()):
            m["unchecked"] = f.unchecked
        if removed:
            m["properties"] = removed
        if meta:
            m["shift"] = meta
        if sc.counts:
            m["oneWay"] = sc.counts
        outs.append(out)
        metas.append(m)
    # Output names: after every file, so a name found in a later file is out of them all.
    for m in metas:
        m["output"]["name"] = scrub_name(m["output"]["name"], st.entries)
    head = {"format": PAYLOAD_FORMAT, "version": 3 if linked else 2 if batch or shift else 1,
            "created": datetime.now(timezone.utc).isoformat(timespec="seconds"), "style": style}
    hp = {"health": {"dates": health["dates"], "pivot": now} | ({"secret": secret} if shift else {})
          | ({"aliases": linked} if linked else {})} if health else {}
    if batch:
        payload = head | {"batch": True, "files": metas, "entries": st.entries} | hp
    else:
        payload = head | metas[0] | {"entries": st.entries} | hp
    return outs, payload, found


def _check(style: str, health: Optional[dict]):
    if style not in STYLES:
        raise ValueError(f"style must be one of {STYLES}")
    if health and health.get("dates") not in DATES:
        raise ValueError(f"health dates must be one of {DATES}")


def deidentify_bytes(name: str, data: bytes, style: str = "token", min_score: float = 0.5, model: str = MODEL_ID,
                     fast: bool = False, seed: Optional[str] = None, health: Optional[dict] = None,
                     fix: Optional[dict] = None, keep=(), add=(), secret: Optional[str] = None, now: Optional[int] = None):
    """De-identify a file held in memory. Returns (new bytes, payload for the key, counts by type).

    health: None, or {"dates": "shift"} (each person's dates move by one random offset; the key
    moves them back) or {"dates": "year"} (Safe Harbor: the year only). Either way ZIP codes keep
    3 digits and ages over 89 become 90+ (one-way). fix: {column: step} from scrubpii.risk for a
    CSV. keep: real values to leave as they are. add: [(value, type)] the detector missed."""
    _check(style, health)
    now = now or datetime.now(timezone.utc).year
    sc = _scan(name, data, min_score, model, fast, health, fix, now)
    plans = _plan_all([(sc.file, sc.found)], keep, add)
    outs, payload, found = _build([sc], plans, style, seed if seed is not None else _b64(os.urandom(12)), health, secret, now, False)
    return outs[0], payload, found


def deidentify_batch(files: List[Tuple[str, bytes]], style: str = "token", min_score: float = 0.5, model: str = MODEL_ID,
                     fast: bool = False, seed: Optional[str] = None, health: Optional[dict] = None,
                     fix: Optional[Dict[str, dict]] = None, keep=(), add=(), secret: Optional[str] = None, now: Optional[int] = None):
    """Many files, one key: the same value gets the same stand-in in every file.
    Returns ([(name, new bytes)], payload, counts by type, [(name, why it was skipped)])."""
    _check(style, health)
    now = now or datetime.now(timezone.utc).year
    scans, failed = [], []
    for n, d in files:
        try:
            scans.append(_scan(n, d, min_score, model, fast, health, (fix or {}).get(n), now))
        except (UnsupportedFile, ValueError) as e:
            failed.append((n, str(e)))
    if not scans:
        return [], None, {}, failed
    plans = _plan_all([(sc.file, sc.found) for sc in scans], keep, add)
    outs, payload, found = _build(scans, plans, style, seed if seed is not None else _b64(os.urandom(12)), health, secret, now, True)
    return [(m["output"]["name"], o) for m, o in zip(payload["files"], outs)], payload, found, failed


def _notes(payload: dict, names: List[str]) -> List[str]:
    notes = []
    metas = payload.get("files") or [payload]
    if any(m["source"]["kind"] == "pdf" for m in metas):
        notes.append("PDF: the de-identified copy is the PDF's text, as a .txt file")
    if any(Path(n).suffix.lower() in (".xlsx", ".xlsm") for n in names):
        notes.append("Excel: phone numbers, SSNs, IDs and birth dates stored as numbers are de-identified too, "
                     "and come back as text when re-identified")
    if any("properties" in m for m in metas):
        notes.append("removed the author names from the file's properties (the key puts them back)")
    if any(m["source"]["kind"] == "office" for m in metas):
        notes.append("Office: typed properties (title, subject, keywords...) and link addresses are de-identified like the text")
    left: Dict[str, int] = {}
    for m in metas:
        for k, v in (m.get("unchecked") or {}).items():
            left[k] = left.get(k, 0) + len(v)
    words = {"images": "picture", "embedded": "embedded file", "macros": "macro or control part", "other": "custom data part"}
    if any(left.values()):
        notes.append("NOT CHECKED, copied as they are: " + ", ".join(f"{v} {words[k]}{'' if v == 1 else 's'}" for k, v in left.items() if v)
                     + ". Check or remove them before sharing the copy")
    if len((payload.get("health") or {}).get("aliases") or {}):
        notes.append(f"{len(payload['health']['aliases'])} names linked to a patient ID, so their dates shift the same way in every file")
    one: Dict[str, int] = {}
    for m in metas:
        for k, v in (m.get("oneWay") or {}).items():
            one[k] = one.get(k, 0) + v
    labels = {"year": "dates cut to the year", "monthYear": "month-year dates cut to the year", "zip": "ZIP codes cut to 3 digits",
              "age": "ages over 89 made 90+", "birth90": "birth dates or years of people 90+ grouped", "generalized": "values generalized"}
    if one:
        notes.append("one-way (the key can't undo): " + ", ".join(f"{v} {labels.get(k, k)}" for k, v in one.items()))
    if (payload.get("health") or {}).get("secret"):
        notes.append("dates shifted per person (the key moves them back); shifted dates are not Safe Harbor, use --dates year for that")
    return notes


def deidentify_file(path: PathLike, output: Optional[PathLike] = None, key: Optional[PathLike] = None,
                    passphrase: Optional[str] = None, style: str = "token", min_score: float = 0.5,
                    model: str = MODEL_ID, fast: bool = False, health: Optional[dict] = None,
                    fix: Optional[dict] = None, keep=(), add=()) -> DeidReport:
    """Write NAME.deidentified.EXT and NAME.key.json (encrypted with passphrase) next to the file.
    A folder gives FOLDER.deidentified/ (same layout) and one FOLDER.key.json for every file.

    passphrase=None writes no key (the copy can then never be re-identified)."""
    src = Path(path)
    if src.is_dir():
        return _deidentify_folder(src, output, key, passphrase, style, min_score, model, fast, health, fix, keep, add)
    out, payload, found = deidentify_bytes(src.name, src.read_bytes(), style, min_score, model, fast,
                                           health=health, fix=fix, keep=keep, add=add)
    # The default names come from the de-identified name, so the person's name isn't on them.
    safe = payload["output"]["name"]
    dst = Path(output) if output else src.with_name(safe)
    if dst.resolve() == src.resolve():
        raise ValueError("output must be a different file from the original")
    key_path = Path(key) if key else (dst.with_name(key_name(re.sub(r"\.deidentified(\.[^.]+)?$", "", safe))) if passphrase else None)
    locked = lock_key(payload, passphrase) if passphrase else None    # before writing anything
    dst.parent.mkdir(parents=True, exist_ok=True)
    dst.write_bytes(out)
    if locked:
        key_path.parent.mkdir(parents=True, exist_ok=True)
        key_path.write_text(locked, encoding="utf-8")
    rep = DeidReport(str(src), str(dst), str(key_path) if locked else None, style, found, len(payload["entries"]))
    rep.notes.extend(_notes(payload, [src.name]))
    rep.tables.append((str(dst), _risk_line(dst, out)))
    return rep


_SKIP_DIRS = {".git", "__pycache__", "node_modules", ".venv"}


def _deidentify_folder(src: Path, output, key, passphrase, style, min_score, model, fast, health, fix, keep, add) -> DeidReport:
    files = []
    for p in sorted(src.rglob("*")):
        rel = p.relative_to(src)
        if p.is_file() and not any(part.startswith(".") or part in _SKIP_DIRS for part in rel.parts) and not p.name.endswith(".key.json"):
            files.append((rel.as_posix(), p.read_bytes()))
    outs, payload, found, failed = deidentify_batch(files, style, min_score, model, fast, health=health, fix=fix, keep=keep, add=add)
    if payload is None:
        raise ValueError(f"no file in {src} could be de-identified" + (f" ({failed[0][0]}: {failed[0][1]})" if failed else ""))
    base = scrub_name(src.name, payload["entries"])     # a folder named after a person isn't copied
    dst = Path(output) if output else src.with_name(f"{base}.deidentified")
    if dst.resolve() == src.resolve() or src.resolve() in dst.resolve().parents:
        raise ValueError("the output folder must be outside the folder being de-identified")
    key_path = Path(key) if key else (dst.with_name(f"{base}.key.json") if passphrase else None)
    locked = lock_key(payload, passphrase) if passphrase else None
    for rel, data in outs:
        (dst / rel).parent.mkdir(parents=True, exist_ok=True)
        (dst / rel).write_bytes(data)
    if locked:
        key_path.parent.mkdir(parents=True, exist_ok=True)
        key_path.write_text(locked, encoding="utf-8")
    rep = DeidReport(str(src), str(dst), str(key_path) if locked else None, style, found, len(payload["entries"]))
    rep.files = len(outs)
    rep.notes.extend(_notes(payload, [n for n, _ in files]))
    rep.notes.extend(f"skipped {n}: {why}" for n, why in failed)
    rep.tables.extend((str(dst / rel), _risk_line(dst / rel, data)) for rel, data in outs)
    return rep


def _risk_line(path: Path, data: bytes) -> Optional[str]:
    """For a CSV/TSV copy: a line when columns left in it (age, ZIP, sex...) single people out."""
    if Path(path).suffix.lower() not in (".csv", ".tsv"):
        return None
    from . import risk as R
    f = _read(Path(path).name, data)
    t = table_of(f)
    qi = [c for j, c in enumerate(t["cols"]) if R.quasi_kind(c, [r[j] for r in t["rows"]]) in
          ("birth_date", "zip", "age", "gender", "race", "location", "marital")
          and not any(re.fullmatch(r"[A-Z][A-Z_]*_[0-9]{3}", r[j]) for r in t["rows"])]
    if not qi or len(t["rows"]) < 2:
        return None
    a = R.assess(t, qi, k=5)
    if not a["atRisk"]:
        return None
    s = R.suggest(t, qi, k=5)
    fixes = ",".join(f"{p['column']}={p['step']}" for p in s["plan"])
    return (f"{a['atRisk']} of {a['rows']} rows share their {', '.join(qi)} with fewer than 4 other rows "
            f"({a['unique']} unique)" + (f"; to fix: --generalize {fixes}" if fixes else ""))


@dataclass
class ReidReport:
    source: str
    output: str
    restored: int
    missing: int
    matches: bool          # the file is exactly the one this key was made for
    original: Optional[bool]   # text files: the result is byte for byte the original
    unshifted: int = 0
    files: int = 1


def _meta_for(payload: dict, name: str, sha: str) -> Optional[dict]:
    if "files" not in payload:
        return payload
    fs = payload["files"]
    return (next((m for m in fs if m.get("output", {}).get("sha256") == sha), None)
            or next((m for m in fs if m.get("output", {}).get("name") == name), None)
            or next((m for m in fs if Path(m.get("output", {}).get("name", "")).name == Path(name).name), None))


def reidentify_bytes(name: str, data: bytes, payload: dict):
    """Returns (bytes, values put back, stand-ins missing, matches, original). Shifted dates move back."""
    f = _read(name, data)
    sha = hashlib.sha256(data).hexdigest()
    meta = _meta_for(payload, name, sha)
    texts = [list(p.texts) for p in f.pieces]
    secret = (payload.get("health") or {}).get("secret")
    if secret and meta and meta.get("shift"):
        texts, _ = _shift_texts(f, texts, meta["shift"], payload.get("entries", []), secret, payload["health"]["pivot"], -1,
                                aliases=payload["health"].get("aliases"))
    back, counter = _restore_pieces(_with_texts(f, texts), payload.get("entries", []))
    props = (lambda xml: _props(xml, meta["properties"], put=True)[0]) if meta and meta.get("properties") else None
    out = _write(f, back, props)
    matches = bool(meta) and sha == meta.get("output", {}).get("sha256")
    original = (hashlib.sha256(out).hexdigest() == meta["source"]["sha256"]) if matches and f.kind == "text" and meta.get("source", {}).get("kind") == "text" else None
    missing = 0 if "files" in payload else sum(1 for e in payload.get("entries", []) if e["standIn"] not in counter)
    return out, sum(counter.values()), missing, matches, original


def _back_name(payload: dict, rel: str, data: bytes) -> str:
    """The re-identified file's name: the original name from the key (the de-identified name had
    the person taken out of it), else NAME.reidentified.EXT."""
    from pathlib import PurePosixPath
    meta = _meta_for(payload, rel, hashlib.sha256(data).hexdigest())
    src = (meta or {}).get("source", {}).get("name")
    if not src:
        return restored_name(rel)
    p = PurePosixPath(src)
    return str(p.with_name(f"{p.stem}.reidentified{PurePosixPath(rel).suffix}"))


def reidentify_file(path: PathLike, key: PathLike, passphrase: str, output: Optional[PathLike] = None) -> ReidReport:
    """A file, a folder of de-identified files, or the .zip the web page gives for a folder."""
    src = Path(path)
    payload = unlock_key(Path(key).read_text(encoding="utf-8"), passphrase)
    if src.is_dir() or src.suffix.lower() == ".zip":
        if src.is_dir():
            items = [(p.relative_to(src).as_posix(), p.read_bytes()) for p in sorted(src.rglob("*")) if p.is_file()]
            base = re.sub(r"\.deidentified$", "", src.name)
        else:
            z = zipfile.ZipFile(src)
            items = [(n, z.read(n)) for n in z.namelist() if not n.endswith("/")]
            base = re.sub(r"\.deidentified$", "", src.stem)
        dst = Path(output) if output else src.with_name(f"{base}.reidentified")
        total = matches = 0
        for rel, data in items:
            out, restored, _, ok, _ = reidentify_bytes(rel, data, payload)
            target = dst / _back_name(payload, rel, data)
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(out)
            total += restored
            matches += ok
        return ReidReport(str(src), str(dst), total, 0, matches == len(items), None, files=len(items))
    data = src.read_bytes()
    out, restored, missing, matches, original = reidentify_bytes(src.name, data, payload)
    dst = Path(output) if output else src.with_name(Path(_back_name(payload, src.name, data)).name)
    if dst.resolve() == src.resolve():
        raise ValueError("output must be a different file from the input")
    dst.parent.mkdir(parents=True, exist_ok=True)
    dst.write_bytes(out)
    return ReidReport(str(src), str(dst), restored, missing, matches, original)


# ---------------------------------------------------------------- command line
def _passphrase(a, confirm: bool) -> str:
    import getpass
    import sys
    if a.passphrase_env:
        v = os.environ.get(a.passphrase_env)
        if not v:
            raise SystemExit(f"environment variable {a.passphrase_env} is empty")
        return v
    if not sys.stdin.isatty():
        raise SystemExit("no passphrase: use --passphrase-env VAR (or --new-passphrase when de-identifying)")
    p = getpass.getpass("Key passphrase: ")
    if confirm and getpass.getpass("Again: ") != p:
        raise SystemExit("the passphrases don't match")
    return p


def _pair(v: str, sep: str, what: str) -> Tuple[str, str]:
    if sep not in v:
        raise SystemExit(f"{what} must look like A{sep}B, got {v!r}")
    a, b = v.rsplit(sep, 1)
    return a, b


def main_deidentify(argv=None) -> int:
    import argparse
    import sys
    ap = argparse.ArgumentParser(prog="scrubpii deidentify", description="Write a de-identified copy of a file (or of every "
                                 "file in a folder) plus an encrypted key that can re-identify it (scrubpii reidentify).")
    ap.add_argument("file", help="Word, Excel, PowerPoint, PDF, CSV, JSON or text file, or a folder of them (never changed)")
    ap.add_argument("-o", "--output", help="the copy (default: NAME.deidentified.EXT, or FOLDER.deidentified/, next to it)")
    ap.add_argument("--key", help="the key file (default: NAME.key.json next to the copy)")
    ap.add_argument("--style", choices=STYLES, default="token", help="token: PERSON_001; realistic: fake values in the same format")
    ap.add_argument("--health", action="store_true", help="health data: HIPAA Safe Harbor's date, ZIP code and age rules")
    ap.add_argument("--dates", choices=DATES, default="shift", help="with --health: shift (per person, the key moves them back) "
                    "or year (Safe Harbor, one-way). Default: shift")
    ap.add_argument("--keep", action="append", default=[], metavar="VALUE", help="leave this value as it is (repeatable)")
    ap.add_argument("--add", action="append", default=[], metavar="VALUE[=TYPE]", help="also replace this value everywhere (repeatable)")
    ap.add_argument("--generalize", action="append", default=[], metavar="COLUMN=STEP",
                    help="CSV: coarsen a column one-way (zip3, zip2, month, year, decade, band5, band10, band20, drop)")
    ap.add_argument("--passphrase-env", metavar="VAR", help="read the key's passphrase from this environment variable")
    ap.add_argument("--new-passphrase", action="store_true", help="make a strong passphrase and print it (once) to standard error")
    ap.add_argument("--no-key", action="store_true", help="write no key: the copy can never be re-identified")
    ap.add_argument("--min-score", type=float, default=0.5)
    ap.add_argument("--fast", action="store_true", help="rules only, no model (names and addresses only in common forms)")
    a = ap.parse_args(argv)
    add = [(_pair(v, "=", "--add") if "=" in v else (v, "OTHER")) for v in a.add]
    fix = dict(_pair(v, "=", "--generalize") for v in a.generalize) or None
    health = {"dates": a.dates} if a.health else None
    pw = None
    if not a.no_key:
        if a.new_passphrase:
            pw = make_passphrase()
            print(f"passphrase (save it now; it is not stored anywhere): {pw}", file=sys.stderr)
        else:
            pw = _passphrase(a, confirm=True)
    try:
        if Path(a.file).is_dir() and fix:
            raise ValueError("--generalize is for one CSV file at a time")
        rep = deidentify_file(a.file, a.output, a.key, pw, a.style, a.min_score, fast=a.fast, health=health, fix=fix, keep=a.keep, add=add)
    except (UnsupportedFile, ValueError, RuntimeError, OSError) as e:
        print(f"{a.file}: not de-identified: {e}", file=sys.stderr)
        return 1
    found = ", ".join(f"{v} {k}" for k, v in sorted(rep.found.items(), key=lambda kv: -kv[1])) or "nothing found"
    what = f"{rep.files} files" if rep.files != 1 or Path(a.file).is_dir() else ""
    print(f"{a.file} -> {rep.output}{f' ({what})' if what else ''}: {found} ({rep.values} different values)", file=sys.stderr)
    if rep.key_path:
        print(f"key -> {rep.key_path} (keep it apart from the copy)", file=sys.stderr)
    for n in rep.notes:
        print(f"  note: {n}", file=sys.stderr)
    for path, line in rep.tables:
        if line:
            print(f"  re-identification risk in {path}: {line}", file=sys.stderr)
    return 0


def main_reidentify(argv=None) -> int:
    import argparse
    import sys
    ap = argparse.ArgumentParser(prog="scrubpii reidentify", description="Put the real values back into a de-identified file.")
    ap.add_argument("file", help="the de-identified file, a folder of them, or the page's .zip of a folder")
    ap.add_argument("--key", required=True, help="the key file from scrubpii deidentify or the De-Identifier page")
    ap.add_argument("-o", "--output", help="default: NAME.reidentified.EXT")
    ap.add_argument("--passphrase-env", metavar="VAR", help="read the key's passphrase from this environment variable")
    a = ap.parse_args(argv)
    pw = _passphrase(a, confirm=False)
    try:
        rep = reidentify_file(a.file, a.key, pw, a.output)
    except (UnsupportedFile, ValueError, RuntimeError, OSError) as e:
        print(f"{a.file}: not re-identified: {e}", file=sys.stderr)
        return 1
    print(f"{a.file} -> {rep.output}: {rep.restored} values put back" + (f" in {rep.files} files" if rep.files != 1 else ""), file=sys.stderr)
    if rep.matches and rep.original:
        print("  the result is byte for byte the original file", file=sys.stderr)
    elif not rep.matches:
        print("  note: this file changed after it was de-identified; stand-ins still in it were put back", file=sys.stderr)
    if rep.missing:
        print(f"  note: {rep.missing} stand-ins in the key weren't in this file", file=sys.stderr)
    return 0
