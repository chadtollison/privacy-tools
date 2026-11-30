"""De-identify a file and re-identify it later with an encrypted key.

    scrubpii deidentify visits.csv                      -> visits.deidentified.csv + visits.key.json
    scrubpii deidentify letter.docx --style realistic   -> format-keeping fake values instead of PERSON_001
    scrubpii reidentify visits.deidentified.csv --key visits.key.json -> visits.reidentified.csv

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

Word, Excel and PowerPoint copies keep their layout; text, CSV and JSON files come
back byte for byte when re-identified. A PDF's text comes back as a .txt file
(needs scrubpii[files] to read the PDF). Encryption needs scrubpii[key] (cryptography).
"""
from __future__ import annotations

import base64
import hashlib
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

PathLike = Union[str, Path]
KEY_FORMAT = "scrubpii-key"
PAYLOAD_FORMAT = "scrubpii-deidentify"
ITERATIONS = 600_000
AAD = b"scrubpii-key/1"
STYLES = ("token", "realistic")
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
    pages = []
    for i in range(len(pdf)):
        tp = pdf[i].get_textpage()
        pages.append(tp.get_text_range().replace("\r\n", "\n"))
        tp.close()
    pdf.close()
    return pages


def _read(name: str, data: bytes) -> _File:
    ext = Path(name).suffix.lower()
    if ext in OFFICE:
        try:
            z = zipfile.ZipFile(io.BytesIO(data))
        except zipfile.BadZipFile:
            raise UnsupportedFile("this document is password-protected or damaged (it is not a zip package)")
        f = _File("office", name, [], zip_bytes=data)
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
        if not f.parts:
            raise UnsupportedFile("no text found in this document")
        return f
    if ext == ".pdf":
        pages = _pdf_pages(data)
        if not "".join(pages).strip():
            raise UnsupportedFile("this PDF has no text layer (a scanned image?)")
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


# ---------------------------------------------------------------- finding
def _find_all(f: _File, min_score: float, model: str, fast: bool) -> List[List[Entity]]:
    texts = [p.text for p in f.pieces]
    found = [find(t, min_score, model, fast=True) for t in texts] if fast else find_many(texts, min_score, model)
    if f.kind == "text" and Path(f.name).suffix.lower() in (".csv", ".tsv"):
        _columns(f, found)
    # Every other place a found value appears is hidden too, so a name caught once is caught everywhere.
    known: Dict[str, str] = {}
    for ents in found:
        for e in ents:
            if len(e.text.strip()) >= 3:
                known.setdefault(e.text, e.type)
    for v, t in list(known.items()):
        if t == "PERSON" and re.search(r"\s", v):
            for part in v.split():
                if len(part) > 3 and part[0].isupper() and part[1:2].islower():
                    known.setdefault(part, t)
    out = []
    rx = None
    if known:
        alts = "|".join(re.escape(v) for v in sorted(known, key=len, reverse=True))
        rx = re.compile(rf"(?<![\w@.-])(?:{alts})(?![\w@-])")
    for text, ents in zip(texts, found):
        spans = [(e.start, e.end, e.text, e.type) for e in ents]
        if rx:
            for m in rx.finditer(text):
                a, b = m.span()
                over = [x for x in spans if x[0] < b and x[1] > a]
                # A longer known value wins over shorter finds inside it ("Maria" -> "Maria Lopez").
                if any(x[0] < a or x[1] > b or (x[0] == a and x[1] == b) for x in over):
                    continue
                spans = [x for x in spans if x not in over]
                spans.append((a, b, m.group(0), known[m.group(0)]))
        clean = []
        for s in sorted((s for s in spans if s[1] > s[0] and s[2].strip()), key=lambda s: (s[0], -(s[1] - s[0]))):
            if clean and s[0] < clean[-1][1]:
                continue
            clean.append(s)
        out.append([Entity(t, x, a, b, 1.0) for a, b, x, t in clean])
    return out


# CSV and TSV: when the header says what a column holds ("patient", "email") or most of
# its cells were found as one kind, every cell in the column is hidden whole.
_HEADER_TYPES = [
    (re.compile(r"e-?mail", re.I), "EMAIL"), (re.compile(r"phone|mobile|cell|fax|tel\b", re.I), "PHONE"),
    (re.compile(r"\b(ssn|social)", re.I), "SSN"), (re.compile(r"dob|birth", re.I), "DATE_OF_BIRTH"),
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


def _assign(f: _File, plan: List[List[Entity]], style: str, seed: str):
    original = f.words()
    by_real: Dict[str, str] = {}
    taken = set()
    counts: Dict[str, int] = {}
    entries = []

    def pick(e: Entity) -> str:
        if e.text in by_real:
            return by_real[e.text]
        stand = None
        if style == "realistic":
            for salt in range(80):
                cand = _realistic(e, f"{seed}|{salt}")
                if cand and cand != e.text and cand not in taken and cand not in original and cand.strip() == cand:
                    stand = cand
                    break
        if stand is None:
            n = token_name(e.type)
            while True:
                counts[n] = counts.get(n, 0) + 1
                stand = f"{n}_{counts[n]:03d}"
                if stand not in taken and stand not in original:
                    break
        taken.add(stand)
        by_real[e.text] = stand
        entries.append({"standIn": stand, "real": e.text, "type": e.type})
        return stand

    texts = [_rewrite(p.texts, [(e.start, e.end, pick(e)) for e in ents]) for p, ents in zip(f.pieces, plan)]
    return texts, entries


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
                edits.setdefault(p.part, []).append((a, b, _esc(nw)))
    zin = zipfile.ZipFile(io.BytesIO(f.zip_bytes))
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as zout:
        for info in zin.infolist():
            body = zin.read(info.filename)
            if info.filename in edits:
                xml = f.parts[info.filename]
                for a, b, s in sorted(edits[info.filename], reverse=True):
                    xml = xml[:a] + s + xml[b:]
                body = xml.encode("utf-8")
            elif info.filename == "docProps/core.xml" and props:
                body = props(body.decode("utf-8")).encode("utf-8")
            zout.writestr(info, body)
    return out.getvalue()


def out_name(name: str, kind: str) -> str:
    p = Path(name)
    return f"{p.stem}.deidentified{'.txt' if kind == 'pdf' else (p.suffix or '.txt')}"


def key_name(name: str) -> str:
    return f"{Path(name).stem}.key.json"


def restored_name(name: str) -> str:
    if re.search(r"\.deidentified(\.[^.]+)$", name):
        return re.sub(r"\.deidentified(\.[^.]+)$", r".reidentified\1", name)
    p = Path(name)
    return f"{p.stem}.reidentified{p.suffix}"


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
    doc = {"format": KEY_FORMAT, "version": 1,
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
    if k.get("version") != 1:
        raise ValueError(f"this key file is version {k.get('version')}; this scrubpii reads version 1")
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


# ---------------------------------------------------------------- whole jobs
def deidentify_bytes(name: str, data: bytes, style: str = "token", min_score: float = 0.5, model: str = MODEL_ID,
                     fast: bool = False, seed: Optional[str] = None):
    """De-identify a file held in memory. Returns (new bytes, payload for the key, counts by type)."""
    if style not in STYLES:
        raise ValueError(f"style must be one of {STYLES}")
    f = _read(name, data)
    plan = _find_all(f, min_score, model, fast)
    seed = seed if seed is not None else _b64(os.urandom(12))
    texts, entries = _assign(f, plan, style, seed)
    removed: Dict[str, str] = {}

    def scrub(xml: str) -> str:
        new, got = _props(xml)
        removed.update(got)
        return new

    out = _write(f, texts, scrub)
    # Round trip: putting the values back must give exactly the original words.
    again = _read(out_name(name, f.kind), out)
    back, _ = _restore_pieces(again, entries)
    got = ("\n" if again.kind == "office" else "").join("".join(t) for t in back)
    if got != f.words():
        raise RuntimeError("the round-trip check failed (putting the values back didn't give the original), "
                           "so nothing was written. Try the other style.")
    found: Dict[str, int] = {}
    for ents in plan:
        for e in ents:
            found[e.type] = found.get(e.type, 0) + 1
    payload = {"format": PAYLOAD_FORMAT, "version": 1, "created": datetime.now(timezone.utc).isoformat(timespec="seconds"),
               "style": style,
               "source": {"name": Path(name).name, "kind": f.kind, "sha256": hashlib.sha256(data).hexdigest()},
               "output": {"name": out_name(Path(name).name, f.kind), "sha256": hashlib.sha256(out).hexdigest()},
               "entries": entries}
    if removed:
        payload["properties"] = removed
    return out, payload, found


def deidentify_file(path: PathLike, output: Optional[PathLike] = None, key: Optional[PathLike] = None,
                    passphrase: Optional[str] = None, style: str = "token", min_score: float = 0.5,
                    model: str = MODEL_ID, fast: bool = False) -> DeidReport:
    """Write NAME.deidentified.EXT and NAME.key.json (encrypted with passphrase) next to the file.

    passphrase=None writes no key (the copy can then never be re-identified)."""
    src = Path(path)
    dst = Path(output) if output else src.with_name(out_name(src.name, "pdf" if src.suffix.lower() == ".pdf" else "text"))
    if dst.resolve() == src.resolve():
        raise ValueError("output must be a different file from the original")
    out, payload, found = deidentify_bytes(src.name, src.read_bytes(), style, min_score, model, fast)
    key_path = Path(key) if key else (dst.with_name(key_name(src.name)) if passphrase else None)
    locked = lock_key(payload, passphrase) if passphrase else None    # before writing anything
    dst.parent.mkdir(parents=True, exist_ok=True)
    dst.write_bytes(out)
    if locked:
        key_path.parent.mkdir(parents=True, exist_ok=True)
        key_path.write_text(locked, encoding="utf-8")
    rep = DeidReport(str(src), str(dst), str(key_path) if locked else None, style, found, len(payload["entries"]))
    if payload["source"]["kind"] == "pdf":
        rep.notes.append("PDF: the de-identified copy is the PDF's text, as a .txt file")
    if src.suffix.lower() in (".xlsx", ".xlsm"):
        rep.notes.append("Excel: text cells are de-identified; numbers stored as numbers are left as they are")
    if "properties" in payload:
        rep.notes.append("removed the author names from the file's properties (the key puts them back)")
    return rep


@dataclass
class ReidReport:
    source: str
    output: str
    restored: int
    missing: int
    matches: bool          # the file is exactly the one this key was made for
    original: Optional[bool]   # text files: the result is byte for byte the original


def reidentify_bytes(name: str, data: bytes, payload: dict):
    f = _read(name, data)
    texts, counter = _restore_pieces(f, payload.get("entries", []))
    props = (lambda xml: _props(xml, payload["properties"], put=True)[0]) if payload.get("properties") else None
    out = _write(f, texts, props)
    matches = hashlib.sha256(data).hexdigest() == payload.get("output", {}).get("sha256")
    original = (hashlib.sha256(out).hexdigest() == payload["source"]["sha256"]) if matches and f.kind == "text" and payload.get("source", {}).get("kind") == "text" else None
    missing = sum(1 for e in payload.get("entries", []) if e["standIn"] not in counter)
    return out, sum(counter.values()), missing, matches, original


def reidentify_file(path: PathLike, key: PathLike, passphrase: str, output: Optional[PathLike] = None) -> ReidReport:
    src = Path(path)
    payload = unlock_key(Path(key).read_text(encoding="utf-8"), passphrase)
    out, restored, missing, matches, original = reidentify_bytes(src.name, src.read_bytes(), payload)
    dst = Path(output) if output else src.with_name(restored_name(src.name))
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


def main_deidentify(argv=None) -> int:
    import argparse
    import sys
    ap = argparse.ArgumentParser(prog="scrubpii deidentify", description="Write a de-identified copy of a file plus an "
                                 "encrypted key that can re-identify it (scrubpii reidentify).")
    ap.add_argument("file", help="Word, Excel, PowerPoint, PDF, CSV, JSON or text file (never changed)")
    ap.add_argument("-o", "--output", help="the copy (default: NAME.deidentified.EXT next to the file)")
    ap.add_argument("--key", help="the key file (default: NAME.key.json next to the copy)")
    ap.add_argument("--style", choices=STYLES, default="token", help="token: PERSON_001; realistic: fake values in the same format")
    ap.add_argument("--passphrase-env", metavar="VAR", help="read the key's passphrase from this environment variable")
    ap.add_argument("--new-passphrase", action="store_true", help="make a strong passphrase and print it (once) to standard error")
    ap.add_argument("--no-key", action="store_true", help="write no key: the copy can never be re-identified")
    ap.add_argument("--min-score", type=float, default=0.5)
    ap.add_argument("--fast", action="store_true", help="rules only, no model (names and addresses only in common forms)")
    a = ap.parse_args(argv)
    pw = None
    if not a.no_key:
        if a.new_passphrase:
            pw = make_passphrase()
            print(f"passphrase (save it now; it is not stored anywhere): {pw}", file=sys.stderr)
        else:
            pw = _passphrase(a, confirm=True)
    try:
        rep = deidentify_file(a.file, a.output, a.key, pw, a.style, a.min_score, fast=a.fast)
    except (UnsupportedFile, ValueError, RuntimeError, OSError) as e:
        print(f"{a.file}: not de-identified: {e}", file=sys.stderr)
        return 1
    found = ", ".join(f"{v} {k}" for k, v in sorted(rep.found.items(), key=lambda kv: -kv[1])) or "nothing found"
    print(f"{a.file} -> {rep.output}: {found} ({rep.values} different values)", file=sys.stderr)
    if rep.key_path:
        print(f"key -> {rep.key_path} (keep it apart from the copy)", file=sys.stderr)
    for n in rep.notes:
        print(f"  note: {n}", file=sys.stderr)
    return 0


def main_reidentify(argv=None) -> int:
    import argparse
    import sys
    ap = argparse.ArgumentParser(prog="scrubpii reidentify", description="Put the real values back into a de-identified file.")
    ap.add_argument("file", help="the de-identified file")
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
    print(f"{a.file} -> {rep.output}: {rep.restored} values put back", file=sys.stderr)
    if rep.matches and rep.original:
        print("  the result is byte for byte the original file", file=sys.stderr)
    elif not rep.matches:
        print("  note: this file changed after it was de-identified; stand-ins still in it were put back", file=sys.stderr)
    if rep.missing:
        print(f"  note: {rep.missing} stand-ins in the key weren't in this file", file=sys.stderr)
    return 0
