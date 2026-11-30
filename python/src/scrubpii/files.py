"""Redact whole files: Word, Excel, PowerPoint, PDF, CSV, JSON and text.

    scrubpii redact contract.docx                  -> contract.redacted.docx
    scrubpii redact statements/*.pdf -o safe/      -> one redacted copy per file
    scrubpii redact report.pdf --mode mask --report what.json

    from scrubpii.files import redact_file
    rep = redact_file("contract.docx", "safe.docx")
    print(rep.found)                                # {"PERSON": 4, "EMAIL": 2, ...}

Word, Excel and PowerPoint copies keep their layout and formatting. Only the
words change. Text in headers, footers, footnotes, comments, text boxes,
speaker notes and tracked deletions is redacted too, and the author names in
the file's properties are removed.

PDF copies are made safe the strict way: each page is redrawn as an image
with black boxes over what was found, so the hidden text can't be copied out
or recovered. The copy has no selectable text. That needs
`pip install scrubpii[files]` (pypdfium2 and Pillow, both permissive
licenses). Scanned pages (no text layer) are read with OCR when
`pip install scrubpii[ocr]` is installed (RapidOCR, which runs on the machine),
and boxes go over the words found; without it they are reported as not checked.
"""
from __future__ import annotations

import html
import io
import json
import re
import zipfile
from dataclasses import dataclass, field
from pathlib import Path
from typing import Dict, List, Optional, Tuple, Union

from . import MODEL_ID, Entity, _apply, find, find_many, redact_csv, redact_json

PathLike = Union[str, Path]
OFFICE = {".docx", ".docm", ".xlsx", ".xlsm", ".pptx", ".pptm"}
TEXT = {".txt", ".md", ".log", ".text", ".rtf", ".xml", ".html", ".htm", ".yaml", ".yml", ".ini", ".cfg", ".conf", ".env", ".tsv"}
SUPPORTED = sorted(OFFICE | TEXT | {".pdf", ".csv", ".json", ".jsonl"})


@dataclass
class FileReport:
    """What redact_file did. Never holds the values themselves."""
    source: str
    output: Optional[str]
    kind: str
    found: Dict[str, int] = field(default_factory=dict)
    pages: int = 0
    pages_without_text: int = 0
    pages_ocr: int = 0                          # scanned pages read with OCR
    notes: List[str] = field(default_factory=list)
    key: Optional[Dict[str, str]] = None        # mode="token" only: token -> real value. Keep it secret.

    @property
    def total(self) -> int:
        return sum(self.found.values())

    def as_dict(self) -> dict:
        d = {"source": self.source, "output": self.output, "kind": self.kind, "found": dict(self.found),
             "total": self.total, "notes": list(self.notes)}
        if self.kind == "pdf":
            d.update(pages=self.pages, pages_without_text=self.pages_without_text, pages_ocr=self.pages_ocr)
        return d


class UnsupportedFile(ValueError):
    pass


def _count(rep: FileReport, ents: List[Entity]) -> None:
    for e in ents:
        rep.found[e.type] = rep.found.get(e.type, 0) + 1


def default_output(path: PathLike) -> Path:
    p = Path(path)
    return p.with_name(f"{p.stem}.redacted{p.suffix}")


def redact_file(path: PathLike, output: Optional[PathLike] = None, mode: str = "label", min_score: float = 0.5,
                model: str = MODEL_ID, fast: bool = False, dpi: int = 150, ocr: bool = True) -> FileReport:
    """Write a redacted copy of a file and return a FileReport.

    output defaults to NAME.redacted.EXT next to the original. The original is never changed.
    mode: "label" ([PHONE]), "mask" (████), "fake" (realistic stand-ins) or "token" (<PHONE_1>,
    with the key in report.key). PDFs are always blacked out; mode only changes text formats.
    fast=True uses only the rules, no model (names and addresses only in common forms).
    dpi: image quality of redacted PDF pages.
    ocr: read scanned PDF pages with OCR when scrubpii[ocr] is installed.
    """
    src = Path(path)
    ext = src.suffix.lower()
    dst = Path(output) if output else default_output(src)
    if dst.resolve() == src.resolve():
        raise ValueError("output must be a different file from the original")
    data = src.read_bytes()
    if ext in OFFICE:
        out, rep = redact_office_bytes(data, ext, mode, min_score, model, fast)
    elif ext == ".pdf":
        out, rep = redact_pdf_bytes(data, min_score, model, fast, dpi, ocr)
    elif ext in (".csv", ".json", ".jsonl") or ext in TEXT or not ext:
        out, rep = _redact_text_file(data, ext, mode, min_score, model, fast)
    else:
        raise UnsupportedFile(f"{src.name}: {ext} files aren't supported (supported: {', '.join(SUPPORTED)})")
    dst.parent.mkdir(parents=True, exist_ok=True)
    dst.write_bytes(out)
    rep.source, rep.output = str(src), str(dst)
    return rep


# ---------------------------------------------------------------- text, CSV, JSON
def _redact_text_file(data: bytes, ext: str, mode: str, min_score: float, model: str, fast: bool):
    try:
        text = data.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise UnsupportedFile("not a UTF-8 text file")
    rep = FileReport("", None, ext.lstrip(".") or "text")
    if ext == ".csv" and not fast and mode != "token":
        out = redact_csv(text, mode, None, min_score, model)
        rep.notes.append("CSV: counts by type aren't reported for CSV files")
    elif ext in (".json", ".jsonl") and not fast and mode != "token":
        if ext == ".json":
            out = json.dumps(redact_json(json.loads(text), mode, None, min_score, model), indent=2, ensure_ascii=False) + "\n"
        else:
            rows = [json.loads(l) for l in text.splitlines() if l.strip()]
            out = "".join(json.dumps(x, ensure_ascii=False) + "\n" for x in redact_json(rows, mode, None, min_score, model))
        rep.notes.append("JSON: counts by type aren't reported for JSON files")
    else:
        ents = find(text, min_score, model, fast)
        _count(rep, ents)
        key: Dict[str, str] = {}
        out, key = _apply(text, ents, mode, key)
        if mode == "token":
            rep.key = key
    return out.encode("utf-8"), rep


# ---------------------------------------------------------------- Word, Excel, PowerPoint
# Each text node is redacted where it sits, so every other byte of the XML (styles,
# layout, images, fields) is kept exactly. Text is joined per paragraph first, so a
# name split over two runs ("Sar" in bold, "ah" not) is still found.
_NODE = {
    "w": re.compile(r"(<w:(?:t|delText|instrText)\b[^>]*(?<!/)>)(.*?)(</w:(?:t|delText|instrText)>)|(</w:p>)", re.S),
    "a": re.compile(r"(<a:t\b[^>]*(?<!/)>)(.*?)(</a:t>)|(</a:p>)", re.S),
    "x": re.compile(r"(<t\b[^>]*(?<!/)>)(.*?)(</t>)|(</si>|</is>)", re.S),
}


def _part_kind(name: str) -> Optional[str]:
    if re.match(r"word/(document|header\d*|footer\d*|footnotes|endnotes|comments\w*)\.xml$", name):
        return "w"
    if re.match(r"ppt/(slides/slide|notesSlides/notesSlide|comments/comment|slideMasters/slideMaster|slideLayouts/slideLayout)\d*\.xml$", name):
        return "a"
    if re.match(r"ppt/comments/.*\.xml$", name):
        return "p"
    if name == "xl/sharedStrings.xml" or re.match(r"xl/worksheets/sheet\d+\.xml$", name):
        return "x"
    if re.match(r"xl/comments\d*\.xml$", name) or re.match(r"xl/threadedComments/.*\.xml$", name):
        return "x"
    if re.match(r"(word|xl|ppt)/(charts/chart\d+|drawings/drawing\d+|diagrams/data\d+)\.xml$", name):
        return "a"
    return None


def _segments(xml: str, kind: str):
    """[(list of (start, end) of node text, joined text)] for each paragraph."""
    segs, cur = [], []
    for m in _NODE[kind].finditer(xml):
        if m.group(4):
            if cur:
                segs.append(cur)
            cur = []
        else:
            cur.append((m.start(2), m.end(2)))
    if cur:
        segs.append(cur)
    out = []
    for nodes in segs:
        texts = [html.unescape(xml[a:b]) for a, b in nodes]
        out.append((nodes, texts))
    return out


def _esc(s: str) -> str:
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def _rewrite(texts: List[str], ents: List[Entity], mode: str, key: Dict[str, str]) -> List[str]:
    """New text for each node: each replacement goes in the node where its item starts."""
    joined = "".join(texts)
    starts, pos = [], 0
    for t in texts:
        starts.append(pos)
        pos += len(t)
    new = list(texts)
    # Work from the last item back so earlier offsets stay right.
    for e in sorted(ents, key=lambda e: e.start, reverse=True):
        rep, _ = _apply(joined[e.start:e.end], [Entity(e.type, e.text, 0, e.end - e.start, e.score)], mode, key)
        first = True
        for i in range(len(texts)):
            a, b = starts[i], starts[i] + len(texts[i])
            lo, hi = max(a, e.start), min(b, e.end)
            if lo >= hi:
                continue
            t = new[i]
            # new[i] may already hold later replacements; offsets before them are unchanged.
            cut_lo, cut_hi = lo - a, hi - a
            new[i] = t[:cut_lo] + (rep if first else "") + t[cut_hi:]
            first = False
    return new


def _scrub_props(xml: str) -> str:
    for tag in ("dc:creator", "cp:lastModifiedBy", "cp:lastPrinted"):
        xml = re.sub(rf"<{tag}\b[^>]*>.*?</{tag}>", "", xml, flags=re.S)
    return xml


def redact_office_bytes(data: bytes, ext: str = ".docx", mode: str = "label", min_score: float = 0.5,
                        model: str = MODEL_ID, fast: bool = False) -> Tuple[bytes, FileReport]:
    """Redact a .docx, .xlsx or .pptx file held in memory. Returns (new file bytes, report)."""
    rep = FileReport("", None, ext.lstrip("."))
    try:
        zin = zipfile.ZipFile(io.BytesIO(data))
    except zipfile.BadZipFile:
        raise UnsupportedFile("password-protected or damaged document (not a zip package)")
    names = zin.namelist()
    parts: Dict[str, Tuple[str, str]] = {}
    jobs = []                                   # (part, segment index)
    seg_store: Dict[str, list] = {}
    for n in names:
        kind = _part_kind(n)
        if kind == "p":
            kind = "a" if b"<a:t" in zin.read(n) else None
            if kind is None:
                continue
        if not kind:
            continue
        xml = zin.read(n).decode("utf-8")
        if kind == "x" and n.startswith("xl/worksheets/"):
            if "<is>" not in xml:
                continue                            # only inline strings live in sheets
        parts[n] = (xml, kind)
        seg_store[n] = _segments(xml, kind)
        jobs += [(n, i) for i in range(len(seg_store[n]))]
    texts = ["".join(seg_store[n][i][1]) for n, i in jobs]
    if fast:
        found = [find(t, min_score, model, fast=True) for t in texts]
    else:
        found = find_many(texts, min_score, model)
    key: Dict[str, str] = {}
    edits: Dict[str, List[Tuple[int, int, str]]] = {}
    for (n, i), ents in zip(jobs, found):
        if not ents:
            continue
        _count(rep, ents)
        nodes, node_texts = seg_store[n][i]
        new = _rewrite(node_texts, ents, mode, key)
        for (a, b), old, nw in zip(nodes, node_texts, new):
            if nw != old:
                edits.setdefault(n, []).append((a, b, _esc(nw)))
    numbers = 0
    if ext in (".xlsx", ".xlsm"):
        # Phone numbers, SSNs, IDs and birth dates stored as numbers, not text.
        from ._xlsx import number_cells, sheet_parts, text_cell
        for cell in number_cells(sheet_parts(zin)):
            if cell.part not in parts:
                parts[cell.part] = (zin.read(cell.part).decode("utf-8"), "x")
            new, _ = _apply(cell.display, [cell.entity], mode, key)
            edits.setdefault(cell.part, []).append((cell.start, cell.end, text_cell(cell, new)))
            _count(rep, [cell.entity])
            numbers += 1
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as zout:
        for info in zin.infolist():
            body = zin.read(info.filename)
            if info.filename in edits:
                xml = parts[info.filename][0]
                for a, b, s in sorted(edits[info.filename], reverse=True):
                    xml = xml[:a] + s + xml[b:]
                body = xml.encode("utf-8")
            elif info.filename == "docProps/core.xml":
                body = _scrub_props(body.decode("utf-8")).encode("utf-8")
                rep.notes.append("removed the author names from the file's properties")
            zout.writestr(info, body)
    if mode == "token":
        rep.key = key
    if numbers:
        from ._xlsx import note
        rep.notes.append(note(numbers))
    return out.getvalue(), rep


# ---------------------------------------------------------------- PDF
def redact_pdf_bytes(data: bytes, min_score: float = 0.5, model: str = MODEL_ID, fast: bool = False,
                     dpi: int = 150, ocr: bool = True) -> Tuple[bytes, FileReport]:
    """Black out personal data in a PDF held in memory. Returns (new PDF bytes, report).

    Each page is redrawn as an image, so the copy holds no hidden text. Scanned
    pages are read with OCR when `pip install scrubpii[ocr]` is installed
    (ocr=False turns that off; such pages are then reported as not checked)."""
    try:
        import pypdfium2 as pdfium
        import pypdfium2.raw as raw
        from PIL import ImageDraw
    except ImportError as e:
        raise UnsupportedFile("PDF redaction needs pypdfium2 and Pillow: pip install scrubpii[files]") from e
    rep = FileReport("", None, "pdf")
    try:
        pdf = pdfium.PdfDocument(data)
    except pdfium.PdfiumError as e:
        raise UnsupportedFile(f"can't open this PDF ({e}); it may be password-protected or damaged")
    pdf.init_forms()
    pages, texts, tps = [], [], []
    flattened = 0
    for i in range(len(pdf)):
        page = pdf[i]
        # Form fields and annotations are drawn into the page first, so their text is read
        # and covered too, and nothing is drawn on top of the redacted page afterwards.
        if raw.FPDFPage_Flatten(page.raw, raw.FLAT_NORMALDISPLAY) == raw.FLATTEN_SUCCESS:
            flattened += 1
            page.close()
            page = pdf[i]
        tp = page.get_textpage()
        n = tp.count_chars()
        t = tp.get_text_range(0, n) if n > 0 else ""
        if len(t) != n:                     # characters outside the basic plane: read one by one
            t = "".join(tp.get_text_range(i, 1)[:1] or " " for i in range(n))
        pages.append(page)
        tps.append(tp)
        texts.append(t)
    rep.pages = len(pages)
    scale = dpi / 72.0
    # Scanned pages (no text layer) are read with OCR when it is installed.
    from . import _ocr
    use_ocr = ocr and any(not t.strip() for t in texts) and _ocr.available()
    rendered: Dict[int, object] = {}
    words: Dict[int, list] = {}
    if use_ocr:
        for i, t in enumerate(texts):
            if t.strip():
                continue
            # Read at the output's own resolution, so the boxes land where the words are drawn.
            img = pages[i].render(scale=scale, may_draw_forms=False, draw_annots=False).to_pil().convert("RGB")
            texts[i], words[i] = _ocr.read_image(img)
            rendered[i] = img
            rep.pages_ocr += 1
    if fast:
        found = [find(t, min_score, model, fast=True) for t in texts]
    else:
        found = find_many(texts, min_score, model)
    images = []
    for i, (page, tp, text, ents) in enumerate(zip(pages, tps, texts, found)):
        if not text.strip() and i not in words:
            rep.pages_without_text += 1
        _count(rep, ents)
        img = rendered.get(i) or page.render(scale=scale, may_draw_forms=False, draw_annots=False).to_pil().convert("RGB")
        draw = ImageDraw.Draw(img)
        w, h = img.size
        if i in words:
            pad = max(2, int(scale * 1.5))
            for e in ents:
                for left, top, right, bottom in _ocr.boxes_for(words[i], e.start, e.end):
                    # OCR word edges are estimates: widen by a third of the line height each side.
                    px = max(pad, (bottom - top) / 3)
                    draw.rectangle([left - px, top - pad, right + px, bottom + pad], fill="black")
            images.append(img)
            continue
        for e in ents:
            for r in range(tp.count_rects(e.start, e.end - e.start)):
                left, bottom, right, top = tp.get_rect(r)
                pts = []
                for x, y in ((left, bottom), (right, top), (left, top), (right, bottom)):
                    dx, dy = _to_device(raw, page, w, h, x, y)
                    pts.append((dx, dy))
                xs, ys = [p[0] for p in pts], [p[1] for p in pts]
                pad = max(1, int(scale))
                draw.rectangle([min(xs) - pad, min(ys) - pad, max(xs) + pad, max(ys) + pad], fill="black")
        images.append(img)
    for tp in tps:
        tp.close()
    pdf.close()
    if flattened:
        rep.notes.append(f"{flattened} pages had form fields or annotations; they were merged into the page and checked")
    if rep.pages_ocr:
        rep.notes.append(f"{rep.pages_ocr} of {rep.pages} pages had no text layer (scanned images?) and were read "
                         "with OCR; check them by eye, since OCR can misread a word")
    if rep.pages_without_text:
        hint = "" if _ocr.available() or not ocr else "; install OCR to read them: pip install scrubpii[ocr]"
        rep.notes.append(f"{rep.pages_without_text} of {rep.pages} pages have no text layer (scanned images?) "
                         f"and were not checked{hint}")
    rep.notes.append("PDF: pages are redrawn as images, so the copy has no selectable text")
    out = io.BytesIO()
    if images:
        images[0].save(out, "PDF", resolution=dpi, save_all=True, append_images=images[1:])
    return out.getvalue(), rep


def _to_device(raw, page, w, h, x, y):
    import ctypes
    dx, dy = ctypes.c_int(), ctypes.c_int()
    raw.FPDF_PageToDevice(page.raw, 0, 0, w, h, 0, ctypes.c_double(x), ctypes.c_double(y), ctypes.byref(dx), ctypes.byref(dy))
    return dx.value, dy.value


# ---------------------------------------------------------------- command line
def main(argv=None) -> int:
    import argparse
    import sys
    from . import MODES
    ap = argparse.ArgumentParser(prog="scrubpii redact", description="Write redacted copies of files: "
                                 "Word, Excel, PowerPoint, PDF, CSV, JSON and text.")
    ap.add_argument("files", nargs="+", help="files to redact (the originals are never changed)")
    ap.add_argument("-o", "--output", help="output file, or a folder when redacting several files "
                                           "(default: NAME.redacted.EXT next to each file)")
    ap.add_argument("--mode", choices=MODES, default="label", help="how to replace text (default: label); PDFs are always blacked out")
    ap.add_argument("--min-score", type=float, default=0.5)
    ap.add_argument("--fast", action="store_true", help="rules only, no model (names and addresses only in common forms)")
    ap.add_argument("--dpi", type=int, default=150, help="image quality of redacted PDF pages (default: 150)")
    ap.add_argument("--no-ocr", action="store_true", help="don't read scanned PDF pages with OCR (needs scrubpii[ocr])")
    ap.add_argument("--report", help="write a JSON report of what was found (no values) here")
    ap.add_argument("--key", help='with --mode token: write the token key here (keep it secret)')
    a = ap.parse_args(argv)
    many = len(a.files) > 1
    reports, failed, keys = [], 0, {}
    for f in a.files:
        if a.output and (many or Path(a.output).is_dir()):
            dst = Path(a.output) / default_output(f).name
        else:
            dst = a.output
        try:
            rep = redact_file(f, dst, a.mode, a.min_score, fast=a.fast, dpi=a.dpi, ocr=not a.no_ocr)
        except (UnsupportedFile, ValueError, OSError) as e:
            print(f"{f}: not redacted: {e}", file=sys.stderr)
            reports.append({"source": str(f), "output": None, "error": str(e)})
            failed += 1
            continue
        found = ", ".join(f"{v} {k}" for k, v in sorted(rep.found.items(), key=lambda kv: -kv[1])) or "nothing found"
        print(f"{f} -> {rep.output}: {found}", file=sys.stderr)
        for note in rep.notes:
            print(f"  note: {note}", file=sys.stderr)
        if rep.key:
            keys.update(rep.key)
        reports.append(rep.as_dict())
    if a.report:
        Path(a.report).write_text(json.dumps({"files": reports}, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    if a.key and keys:
        Path(a.key).write_text(json.dumps(keys, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    elif keys:
        print("note: --mode token without --key; the token key was not saved", file=sys.stderr)
    return 1 if failed else 0
