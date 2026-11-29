r"""Turn a plain-English rule into a pattern, offline, with no AI model.

    redact any ###-#####-##-RC as an RC code
    hide codes like AB-1234 as order number
    redact 8 digit numbers after "member" as member id
    redact anything starting with EMP- as employee id
    redact Globex, Initech and Umbrella as client
    never redact support@acme.com
    never redact emails at acme.com
    redact PO then 3 to 9 digits as po number
    redact TIG, an optional dash or space, then 2 to 5 numbers (case sensitive)
    regex: INV-\d{4,8} as invoice          (or /inv-\d+/i: your own regex, as written)

In a shape, # is a digit, @ is a letter, ? is a letter or digit and * is a run
of letters and digits. Everything else is matched as written (letters in any
case). After "like", an example stands for its shape: each digit stands for
any digit, letters and symbols stay as written.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import List, Optional

REDACT = r"(?:please\s+)?(?:redact|hide|mask|remove|scrub|block|blank out|black out|censor|flag|catch|find|treat)"
ALLOW = r"(?:never|don'?t|do not|please don'?t)\s+(?:redact|hide|mask|remove|scrub|touch|flag)|keep|allow|ignore|skip|leave"


@dataclass
class Parsed:
    action: str                    # "redact" or "allow"
    type: str
    pattern: str = ""              # regex, for shapes
    words: List[str] = field(default_factory=list)
    context: List[str] = field(default_factory=list)
    explain: str = ""
    ignore_case: bool = True
    examples: List[str] = field(default_factory=list)


_HINT = ("Try something like: redact PO then 3 to 9 digits, or: redact any ###-#####-##-RC as an RC code "
         "(# is a digit, @ a letter)")


class RuleNotUnderstood(ValueError):
    def __init__(self, why: str, hint: Optional[str] = _HINT):
        super().__init__(f"{why}. {hint}" if hint else why)


def _type_name(label: str) -> str:
    label = re.sub(r"(?i)\b(?:please|thanks?|thank you)\b", "", label)
    name = re.sub(r"[^A-Za-z]+", "_", label).strip("_").upper()
    return name or "CUSTOM"


def _split_list(s: str) -> List[str]:
    parts = re.split(r"\s*,\s*(?:and\s+|or\s+)?|\s+(?:and|or)\s+", s.strip())
    out = []
    for p in parts:
        p = p.strip().strip("\"'“”‘’`").strip()
        if p:
            out.append(p)
    return out


def _n(k: int, one: str, many: str) -> str:
    return f"{k} {one if k == 1 else many}"


def _shape(template: str, example: bool = False):
    """Return (regex, explanation) for a shape like ###-#####-##-RC."""
    rx, said = [], []
    i = 0
    while i < len(template):
        c = template[i]
        j = i
        while j < len(template) and template[j] == c:
            j += 1
        k = j - i
        if c == "#" or (example and c.isdigit()):
            if example:                       # 1234 -> any 4 digits (a run of different digits)
                j = i
                while j < len(template) and template[j].isdigit():
                    j += 1
                k = j - i
            rx.append(r"\d" if k == 1 else rf"\d{{{k}}}")
            said.append(_n(k, "digit", "digits"))
        elif c == "@" and not example:
            rx.append(r"[A-Za-z]" if k == 1 else rf"[A-Za-z]{{{k}}}")
            said.append(_n(k, "letter", "letters"))
        elif c == "?" and not example:
            rx.append(r"[A-Za-z0-9]" if k == 1 else rf"[A-Za-z0-9]{{{k}}}")
            said.append(_n(k, "letter or digit", "letters or digits"))
        elif c == "*" and not example:
            rx.append(r"[A-Za-z0-9]+")
            said.append("any letters or digits")
            j = i + 1
        elif c.isspace():
            while j < len(template) and template[j].isspace():
                j += 1
            rx.append(r"\s+")
            said.append("a space")
        else:                                  # literal text, up to the next special character
            j = i
            special = "#@?* \t" if not example else " \t0123456789"
            while j < len(template) and template[j] not in special:
                j += 1
            lit = template[i:j]
            rx.append(re.escape(lit))
            said.append(f'"{lit}"')
        i = j
    regex = r"(?<![A-Za-z0-9])" + "".join(rx) + r"(?![A-Za-z0-9])"
    return regex, ", then ".join(said)


# ---------- pieces in order: "PO then 3 to 9 digits", "TIG, optional dash, 2-5 numbers" ----------
_NUMWORDS = {"a": 1, "an": 1, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8,
             "nine": 9, "ten": 10, "eleven": 11, "twelve": 12, "fifteen": 15, "twenty": 20}
_NUM = r"(\d+|an?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty)"
_UNIT = (r"((?:letters?|characters?|chars?)\s+or\s+(?:digits?|numbers?)|(?:digits?|numbers?)\s+or\s+letters?"
         r"|alphanumerics?(?:\s+characters?)?|(?:capital|upper[- ]?case|lower[- ]?case|small)\s+letters?"
         r"|letters?|characters?|chars?|digits?|numbers?|numerals?|nums?)(?:\s+(?:long|numbers?|codes?))?")
_END = r"(?=$|[\s,;)])"
_INF = float("inf")


def _num(w: str) -> int:
    return int(w) if w.isdigit() else _NUMWORDS[w.lower()]


_COUNTS = [(re.compile(rf"^(?:an?\s+)?{src}{_END}", re.I), f) for src, f in [
    (rf"(?:between\s+|from\s+)?{_NUM}\s*(?:-|–|to|through|or|and)\s*{_NUM}[\s-]*{_UNIT}", lambda m: (_num(m[1]), _num(m[2]), m[3])),
    (rf"(?:up\s+to|at\s+most|no\s+more\s+than|max(?:imum)?(?:\s+of)?)\s+{_NUM}[\s-]*{_UNIT}", lambda m: (1, _num(m[1]), m[2])),
    (rf"(?:at\s+least|min(?:imum)?(?:\s+of)?)\s+{_NUM}[\s-]*{_UNIT}", lambda m: (_num(m[1]), _INF, m[2])),
    (rf"{_NUM}\s*(?:\+|or\s+more)[\s-]*{_UNIT}", lambda m: (_num(m[1]), _INF, m[2])),
    (rf"(?:exactly\s+)?{_NUM}[\s-]*{_UNIT}", lambda m: (_num(m[1]), _num(m[1]), m[2])),
    (rf"(?:some|any(?:\s+number\s+of)?|one\s+or\s+more|several|a\s+few)\s+{_UNIT}", lambda m: (1, _INF, m[1])),
    (_UNIT, lambda m: (1, _INF, m[1]) if m[1].lower().endswith("s") else (1, 1, m[1])),
]]
_SEPS = {"dash": "-", "hyphen": "-", "minus": "-", "space": " ", "blank": " ", "dot": ".", "period": ".", "full stop": ".",
         "slash": "/", "backslash": "\\", "underscore": "_", "colon": ":", "plus sign": "+", "hash": "#",
         "pound sign": "#", "number sign": "#"}
_SEPNAME = r"(full stop|plus sign|pound sign|number sign|dash|hyphen|minus|space|blank|dot|period|slash|backslash|underscore|colon|hash|separator)s?"
_SEP_RE = re.compile(rf"^(?:an?\s+)?{_SEPNAME}((?:\s*(?:,|/|\bor\b)\s*(?:an?\s+)?{_SEPNAME})*){_END}", re.I)
_OPT_PRE = re.compile(r"^(?:an?\s+)?(?:optional(?:ly)?|maybe|possibly|perhaps)\s+", re.I)
_OPT_POST = re.compile(r"^(?:\s*\(optional\)|\s+(?:is\s+)?optional|\s+if\s+any|\s+or\s+nothing)(?=$|[\s,;])", re.I)
_JOIN = re.compile(r"^(?:\s+|,|;|\band\s+then\b|\bthen\b|\bfollowed\s+by\b|\bplus\b|\band\b|\bwith\b|\bnext\b)+", re.I)
_SEP_ANY = ["-", " ", ".", "_", "/"]
_SEP_WORD = {"-": "a dash", " ": "a space", ".": "a dot", "/": "a slash", "\\": "a backslash", "_": "an underscore",
             ":": "a colon", "+": "a plus sign", "#": "a # sign"}


def _unit(word: str):
    w = word.lower()
    if re.search(r"or|alphanumeric|^char", w):
        return "[A-Za-z0-9]", "letter or digit", "letters or digits", "A1B2C3D4E5F6G7H8"
    if "letter" in w:
        if re.search(r"capital|upper", w):
            return "[A-Z]", "capital letter", "capital letters", "ABCDEFGHIJKLMNOP"
        if re.search(r"lower|small", w):
            return "[a-z]", "lowercase letter", "lowercase letters", "abcdefghijklmnop"
        return "[A-Za-z]", "letter", "letters", "ABCDEFGHIJKLMNOP"
    return r"\d", "digit", "digits", "1234567890123456"


def _quant(a, b) -> str:
    if a == b:
        return "" if a == 1 else f"{{{a}}}"
    if b == _INF:
        return "*" if a == 0 else "+" if a == 1 else f"{{{a},}}"
    return f"{{{a},{b}}}"


def _sep_class(chars) -> str:
    seen = list(dict.fromkeys(chars))
    esc = lambda c: r"\s" if c == " " else "\\-" if c == "-" else re.escape(c)
    return esc(seen[0]) if len(seen) == 1 else "[" + "".join(esc(c) for c in seen) + "]"


def _read_pieces(text: str):
    """Pieces of a rule like "PO then 3 to 9 digits", or None if there is no count in it."""
    pieces, r, saw_then, gap = [], text.strip(), False, None
    while r:
        m = _JOIN.match(r)
        if m:
            saw_then = saw_then or bool(re.search(r"then|followed", m[0], re.I))
            gap = (gap or "") + m[0]
            r = r[m.end():]
            continue
        optional = False
        m = _OPT_PRE.match(r)
        if m:
            optional, r = True, r[m.end():]
        piece = None
        m = re.match(r"^[\"“”‘’`']([^\"“”‘’`']+)[\"“”‘’`']", r)
        if m:
            piece = {"kind": "lit", "text": m[1], "len": m.end()}
        if not piece:
            for rx, f in _COUNTS:
                m = rx.match(r)
                if m:
                    a, b, u = f(m)
                    a, b = min(a, b), max(a, b)
                    piece = {"kind": "count", "a": a, "b": b, "unit": u, "len": m.end()}
                    break
        if not piece:
            m = _SEP_RE.match(r)
            if m:
                names = [m[1]] + [x[1] for x in re.finditer(_SEPNAME, m[2] or "", re.I)]
                chars = [c for x in names for c in (_SEP_ANY if x.lower() == "separator" else [_SEPS[x.lower()]])]
                piece = {"kind": "sep", "chars": chars, "len": m.end()}
        if not piece:
            m = re.match(r"[^\s,;]+", r)
            piece = {"kind": "lit", "text": m[0], "len": m.end(), "bare": True}
        r = r[piece["len"]:]
        m = _OPT_POST.match(r)
        if m:
            optional, r = True, r[m.end():]
        piece["optional"] = optional
        last = pieces[-1] if pieces else None
        if (piece.get("bare") and not optional and last and last.get("bare") and not last["optional"]
                and gap and not gap.strip()):
            last["text"] += " " + piece["text"]        # "Order No" stays one phrase
        else:
            pieces.append(piece)
        gap = ""
    if not any(p["kind"] == "count" for p in pieces):
        if saw_then:
            raise RuleNotUnderstood('I couldn\'t tell how many digits or letters come after "then"',
                                    "Say it like: PO then 3 to 9 digits, or TIG then 2 letters")
        return None
    return pieces


def _build_pieces(pieces, ci: bool):
    """-> (regex, explanation, examples, needs a case-sensitive regex)."""
    cased = any(p["kind"] == "count" and re.search(r"capital|upper|lower|small", p["unit"], re.I) for p in pieces)

    def lit(s):
        if ci and cased:
            return "".join(f"[{c.upper()}{c.lower()}]" if c.isalpha() else re.escape(c) for c in s)
        return re.escape(s)

    rx, said, ex = [], [], ["", ""]
    for p in pieces:
        if p["kind"] == "lit":
            part = r"\s+".join(lit(w) for w in p["text"].split(" "))
            words, sample = f'"{p["text"]}"', p["text"]
        elif p["kind"] == "count":
            cls, one, many, pool = _unit(p["unit"])
            if p["b"] != _INF and p["b"] > 200:
                raise RuleNotUnderstood(f"{p['b']} is more {many} than a rule can look for (200 at most)", None)
            if p["b"] == 0:
                raise RuleNotUnderstood("a count of 0 matches nothing", None)
            a, b = p["a"], p["b"]
            part = cls + _quant(a, b)
            words = _n(a, one, many) if a == b else f"{a} or more {many}" if b == _INF else f"{a} to {b} {many}"
            k = max(a, 1)
            sample = (pool * (k // len(pool) + 2))[:k]
        else:
            part = _sep_class(p["chars"])
            ws = [_SEP_WORD[c] for c in dict.fromkeys(p["chars"])]
            words = "a separator (dash, space, dot, underscore or slash)" if len(ws) > 3 else " or ".join(ws)
            sample = p["chars"][0]
        if p["optional"]:
            part, words = f"(?:{part})?", "optionally " + words
        rx.append(part)
        said.append(words)
        ex[0] += "" if p["optional"] else sample
        ex[1] += sample
    body = "".join(rx)
    if re.fullmatch(body, ""):
        raise RuleNotUnderstood("every piece of that rule is optional, so it would match empty text",
                                "Make at least one piece required")
    left = "" if pieces[0]["kind"] == "sep" else r"(?<![A-Za-z0-9])"
    right = "" if pieces[-1]["kind"] == "sep" else r"(?![A-Za-z0-9])"
    examples = list(dict.fromkeys(ex))
    has_words = any(p["kind"] == "lit" for p in pieces)
    return left + body + right, ", then ".join(said) + ", with nothing else in between", examples, cased, has_words


def _what(rest: str, ci: bool = True):
    """The thing to redact -> (regex or None, words, explanation, examples, cased, has_words)."""
    r = rest.strip().strip("\"'“”`")
    m0 = re.match(r"(?i)(?:any|all|every|each|the)\s+", r)
    any_word = bool(m0)
    if m0:
        r = r[m0.end():]

    m = re.match(r"(?:\w+\s+){0,3}?(?:that\s+)?(?:look(?:s|ing)?\s+like|shaped\s+like|formatted\s+like|like|such\s+as|in\s+the\s+form(?:at)?\s+(?:of\s+)?)\s*(.+)$", r, re.I)
    if m and not re.search(r"[#@?*]", m.group(1)):
        ex = m.group(1).strip().strip("\"'“”`")
        rx, said = _shape(ex, example=True)
        return rx, [], f"anything shaped like {ex}: {said}", [], False, False
    if m:
        r = m.group(1).strip().strip("\"'“”`")

    m = re.match(r"(\d+)\s*(?:-|to|or)\s*(\d+)[\s-]*digits?(?:\s+\w+)?$", r, re.I) \
        or re.match(r"(?:\w+\s+)?(?:with|of)\s+(\d+)\s*(?:-|to|or)\s*(\d+)\s+digits$", r, re.I)
    if m:
        a, b = sorted((int(m.group(1)), int(m.group(2))))
        return rf"(?<!\d)\d{{{a},{b}}}(?!\d)", [], f"any number with {a} to {b} digits", [], False, False
    m = re.match(r"(\d+)[\s-]*digits?(?:\s+\w+)?$", r, re.I) or re.match(r"(?:\w+\s+)?(?:with|of)\s+(\d+)\s+digits$", r, re.I)
    if m:
        k = int(m.group(1))
        return rf"(?<!\d)\d{{{k}}}(?!\d)", [], f"any {k}-digit number", [], False, False
    if re.fullmatch(r"(?:numbers?|digits)", r, re.I):
        return r"(?<!\d)\d+(?!\d)", [], "any number", [], False, False

    m = re.match(r"(?:e-?mails?|e-?mail addresses)\s+(?:at|from|ending\s+(?:in|with)|on|@)\s+@?(\S+)$", r, re.I)
    if m:
        dom = m.group(1).strip("\"'“”`").lstrip("@")
        return rf"[\w.%+-]+@(?:[\w-]+\.)*{re.escape(dom)}(?![\w.-]*\w)", [], f"any email address at {dom}", [], False, False
    m = re.match(r"(?:\w+\s+)?(?:that\s+)?(?:starts?|starting|begins?|beginning)\s+with\s+(\S+)$", r, re.I)
    if m:
        pre = m.group(1).strip("\"'“”`")
        return rf"(?<![A-Za-z0-9]){re.escape(pre)}[A-Za-z0-9_-]+", [], f"anything starting with {pre}", [], False, False
    m = re.match(r"(?:\w+\s+)?(?:that\s+)?(?:ends?|ending)\s+(?:with|in)\s+(\S+)$", r, re.I)
    if m:
        suf = m.group(1).strip("\"'“”`")
        return rf"[A-Za-z0-9_-]+{re.escape(suf)}(?![A-Za-z0-9])", [], f"anything ending with {suf}", [], False, False

    pieces = _read_pieces(r)
    if pieces:
        prx, psaid, pex, pcased, pwords = _build_pieces(pieces, ci)
        return prx, [], psaid, pex, pcased, pwords
    if re.fullmatch(r"[\w.%+-]+@[\w-]+(?:\.[\w-]+)+|https?://\S+|www\.\S+", r):   # an email or web address
        return None, [r], f'"{r}"', [], False, False
    if re.search(r"[#@?*]", r) and " " not in r.strip():
        rx, said = _shape(r)
        return rx, [], said, [], False, False
    if re.search(r"[#]", r):
        rx, said = _shape(r)
        return rx, [], said, [], False, False
    if any_word and re.search(r"\d", r) and " " not in r:      # "any AB-1234" = that shape
        rx, said = _shape(r, example=True)
        return rx, [], f"anything shaped like {r}: {said}", [], False, False
    words = _split_list(r)
    if not words:
        raise RuleNotUnderstood("I couldn't find what to redact")
    return None, words, "the exact words " + ", ".join(f'"{w}"' for w in words), words[:2], False, False


_CASE_ON = re.compile(r"\s*\(?\b(?:case[- ]sensitive|match(?:ing)?\s+case|exact\s+case|same\s+case|exactly\s+as\s+written)\b\)?", re.I)
_CASE_OFF = re.compile(r"\s*\(?\b(?:case[- ]insensitive|any\s+case|ignore\s+case|ignoring\s+case|upper\s+or\s+lower\s*case)\b\)?", re.I)
_RAW = re.compile(r"^(?:(?:a\s+)?(?:regex|regexp|regular\s+expression|pattern)\s*:?\s+)(.+?)$"
                  r"|^/(.+)/([a-z]*)(?:\s+(?:as|labeled|called)\s+(?:an?\s+|the\s+)?(.+?))?$", re.I)


def _raw(m, action: str) -> Parsed:
    """Your own regex, used as written. /x/i flags are honored; "regex: x" is case-sensitive."""
    flags, label = "", None
    if m[2] is not None:
        src, flags, label = m[2], m[3], m[4]
    else:
        src = m[1].strip()
        lm = re.search(r"(?i)\s+(?:as|labeled|called)\s+(?:an?\s+|the\s+)?([A-Za-z][A-Za-z _-]*)$", src)
        if lm:
            label, src = lm[1], src[:lm.start()]
        cm = _CASE_OFF.search(src)
        if cm and not re.search(r"[\\\[(]", cm[0]):
            flags, src = "i", src[:cm.start()] + src[cm.end():]
    if re.search(r"[^gimsuy]", flags):
        raise RuleNotUnderstood(f'"{flags}" isn\'t a regex flag I can use (only i, m, s and u)', None)
    ci = "i" in flags
    try:
        rx = re.compile(src, (re.I if ci else 0) | (re.M if "m" in flags else 0) | (re.S if "s" in flags else 0))
    except re.error as e:
        raise RuleNotUnderstood(f"that regex doesn't work: {e}",
                                "Check the brackets and backslashes, or describe it in words instead, like: PO then 3 to 9 digits")
    if rx.search(""):
        raise RuleNotUnderstood("that regex matches empty text, so it would match everywhere",
                                r"Make sure something in it is required, like \d+ instead of \d*")
    typ = _type_name(label) if label else "CUSTOM"
    case = "any case" if ci else "exact case"
    explain = (f"Never redact text matching your regex /{src}/ ({case})" if action == "allow"
               else f"Redact text matching your regex /{src}/ ({case}), labeled [{typ}]")
    return Parsed(action, typ, src, [], [], explain, ci, [])


def parse(sentence: str) -> Parsed:
    s = sentence.strip().rstrip(".!")
    if not s:
        raise RuleNotUnderstood("the rule is empty")
    action = "redact"
    m = re.match(rf"(?i)(?:{ALLOW})(?:\s+|$)", s)
    if m:
        action, s = "allow", s[m.end():]
    else:
        m = re.match(rf"(?i){REDACT}(?:\s+|$)", s)
        if m:
            s = s[m.end():]
    m = _RAW.match(s.strip())
    if m:
        return _raw(m, action)
    if re.fullmatch(r"/.*/[a-z]*|/[^/]+", s.strip(), re.I):
        raise RuleNotUnderstood("that looks like a regex but it isn't closed with a /", r"Write it like /PO\d{3,9}/ or regex: PO\d{3,9}")
    case_sensitive = False
    m = _CASE_ON.search(s)
    if m:
        case_sensitive, s = True, (s[:m.start()] + s[m.end():]).strip()
    else:
        m = _CASE_OFF.search(s)
        if m:
            s = (s[:m.start()] + s[m.end():]).strip()
    s = s.rstrip(" ,")
    label = None
    m = re.search(r"(?i)\s+(?:as|label(?:l)?ed(?:\s+as)?|called|named|with the label)\s+(?:an?\s+|the\s+)?([^\"]+?)\s*$", s)
    if m and action == "redact":
        label, s = m.group(1), s[:m.start()]
    context: List[str] = []
    m = re.search(r"(?i)\s+(?:that\s+comes?\s+|when\s+(?:it\s+)?(?:comes?\s+)?|if\s+(?:it\s+)?(?:comes?\s+)?)?(?:right\s+|just\s+)?"
                  r"(?:after|following|next\s+to|near|preceded\s+by|behind)\s+(?:the\s+)?(?:words?\s+|phrases?\s+|labels?\s+)?(.+)$", s)
    if m:
        context = [c.lower() for c in _split_list(m.group(1))]
        s = s[:m.start()]
    rx, words, said, examples, cased, has_words = _what(s, not case_sensitive)
    typ = _type_name(label) if label else "CUSTOM"
    case = " (exact case)" if case_sensitive else "" if cased and not has_words else " (any case)"
    if action == "allow":
        explain = f"Never redact {said}{case}"
    else:
        explain = f"Redact {said}" + (f" when it comes right after {' or '.join(repr(c) for c in context)}" if context else "") \
                  + f"{case}, labeled [{typ}]"
    return Parsed(action, typ, rx or "", words, context, explain, not (case_sensitive or cased), examples)
