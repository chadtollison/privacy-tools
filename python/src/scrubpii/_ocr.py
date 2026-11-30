"""Read the words on a scanned page (OCR), with where each word sits.

Uses RapidOCR (Apache-2.0; PaddleOCR's models run with ONNX Runtime, which
scrubpii already uses), installed with `pip install scrubpii[ocr]`. Its models
ship inside the package, so nothing is downloaded and pages never leave the
machine.
"""
from __future__ import annotations

import logging
from typing import List, Optional, Tuple

Box = Tuple[float, float, float, float]          # left, top, right, bottom in image pixels
_engine = None


def available() -> bool:
    try:
        import rapidocr  # noqa: F401
        return True
    except ImportError:
        return False


def _get():
    global _engine
    if _engine is None:
        from rapidocr import RapidOCR
        log = logging.getLogger("RapidOCR")
        log.setLevel(logging.WARNING)
        _engine = RapidOCR(params={"Global.log_level": "warning"})
        log.setLevel(logging.WARNING)
    return _engine


def _rect(pts) -> Box:
    xs = [float(p[0]) for p in pts]
    ys = [float(p[1]) for p in pts]
    return min(xs), min(ys), max(xs), max(ys)


def read_image(img) -> Tuple[str, List[Tuple[int, int, Box]]]:
    """(text, words) for a PIL image. text has one line per line of the page;
    each word is (start, end, box) with offsets into text."""
    import numpy as np
    arr = np.asarray(img.convert("RGB"))[:, :, ::-1]      # RapidOCR takes OpenCV's BGR order
    res = _get()(arr, return_word_box=True)
    lines = list(zip(res.boxes, res.txts, res.scores)) if res.boxes is not None else []
    word_lines: Optional[list] = getattr(res, "word_results", None)
    text_parts: List[str] = []
    words: List[Tuple[int, int, Box]] = []
    pos = 0
    for i, (box, txt, _score) in enumerate(lines):
        if i:
            text_parts.append("\n")
            pos += 1
        per = word_lines[i] if word_lines and i < len(word_lines) else None
        pieces = [(w[0], _rect(w[2])) for w in per if w and w[0]] if per else []
        if not pieces or not all(isinstance(p[0], str) for p in pieces):
            pieces = [(txt, _rect(box))]
        cjk = all(len(p[0]) == 1 for p in pieces) and len(pieces) > 1 and " " not in txt
        for j, (w, b) in enumerate(pieces):
            if j and not cjk:
                text_parts.append(" ")
                pos += 1
            text_parts.append(w)
            words.append((pos, pos + len(w), b))
            pos += len(w)
    return "".join(text_parts), words


def boxes_for(words: List[Tuple[int, int, Box]], start: int, end: int) -> List[Box]:
    """Boxes of the words a found item touches (whole words: covering a little more is safer)."""
    return [b for s, e, b in words if s < end and e > start]
