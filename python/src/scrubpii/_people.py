"""Names, street addresses, personal dates, more SSN forms and labeled IDs,
found by rules. They run in every mode, so fast=True (and every rules-only
tool on the site) finds the same kinds of personal data the model does.

engine.js carries the same patterns; tests/fixtures/rules.json runs in both
test suites so the two can't drift apart. The name lists come from names.txt,
built with names.js by scripts/make_names.py.
"""
from __future__ import annotations

import re
from pathlib import Path

_lines = (Path(__file__).parent / "names.txt").read_text(encoding="utf-8").splitlines()
FIRST_NAMES, LAST_NAMES, COMMON_WORDS = (frozenset(line.split()) for line in _lines[:3])

UPC, LOC, LETTER = "A-ZÀ-ÖØ-Þ", "a-zß-öø-ÿ", "A-Za-zÀ-ÖØ-öø-ÿ"
NW = "[" + UPC + "](?:['’][" + UPC + "])?[" + LOC + "]+(?:[" + UPC + "][" + LOC + "]+)?(?:['’-](?!s(?![" + LETTER + "]))[" + UPC + "]?[" + LOC + "]+)*"
PARTICLE = r"(?:(?:van|von|de|del|della|di|da|du|der|den|la|le|bin|ibn|al)\s+)"
FULL = NW + r"(?:[ \t]+" + PARTICLE + "?" + NW + "){0,2}"
_PARTICLES = re.compile(r"(?:van|von|de|del|della|di|da|du|der|den|la|le|bin|ibn|al)")


def ci(s: str) -> str:
    return "".join(f"[{c}{c.upper()}]" if c.upper() != c else c for c in s)


def cues(words) -> str:
    return "|".join(ci(w) for w in words)


STRONG_CUES = ["my name is", "my name's", "name is", "dear", "attn", "attention", "patient", "customer", "client", "applicant",
               "employee", "tenant", "cardholder", "card holder", "account holder", "policyholder", "policy holder", "beneficiary", "insured",
               "guarantor", "spouse", "emergency contact", "next of kin", "signed", "signature", "prepared by", "submitted by", "reported by",
               "requested by", "approved by", "authorized by", "referred by", "witness", "me llamo", "mi nombre es", "je m'appelle", "mon nom est",
               "ich heiße", "ich heisse", "mein name ist", "mi chiamo", "il mio nome è", "estimado", "estimada", "cher", "chère", "sehr geehrte",
               "sehr geehrter", "gentile", "paciente", "patiente", r"patient\(in\)", "paziente"]
GREETINGS = ["hi", "hello", "hey", "dear", "thanks", "thank you", "regards", "best", "cheers", "sincerely", "love", "hola", "bonjour",
             "salut", "hallo", "ciao", "gracias", "merci", "danke", "grazie", "i am", "i'm", "this is", "soy", "sono", "je suis", "ich bin",
             "ask", "call", "tell", "cc", "from", "with", "contact"]
CUE_NAME_RE = re.compile("(?<![" + LETTER + "])(?:" + cues(STRONG_CUES) + r")(?:[ \t]*[:,-])?[ \t]+(?:(?:Mr|Mrs|Ms|Miss|Mx|Dr|Prof)\.?[ \t]+)?(?P<v>" + FULL + ")")
GREET_NAME_RE = re.compile("(?<![" + LETTER + "])(?:" + cues(GREETINGS) + r")[ \t]*,?[ \t]+(?P<v>" + NW + ")(?![" + LETTER + "])")
TITLE_NAME_RE = re.compile("(?<![" + LETTER + r".])(?:Mr|Mrs|Ms|Miss|Mx|Dr|Prof|Sr|Sra|Srta|Mme|Mlle|M\.|Herr|Frau|Sig\.ra|Sig|Dott\.ssa|Dott)\.?[ \t]+(?P<v>" + FULL + ")")
NAME_LABEL_RE = re.compile("(?<![" + LETTER + "])(?P<pre>[" + LETTER + "]+[ _])?(?:" + ci("name") + "|" + ci("nombre") + "|" + ci("nom") + "|" + ci("nome")
                           + r")[ \t]*[:=][ \t]*[\"']?(?P<v>" + FULL + ")")
FIRST_LAST_RE = re.compile("(?<![" + LETTER + "0-9'’-])(?=(?P<v>" + NW + r"(?:[ \t]+" + PARTICLE + "?" + NW + "){1,2}))")
LAST_FIRST_RE = re.compile("(?<![" + LETTER + "0-9'’-])(?=(?P<v>" + NW + r",[ \t]+" + NW + "))")
NOT_SURNAME = frozenset("street st avenue ave road rd lane ln drive dr court ct way place boulevard blvd inc llc ltd corp co company group "
                        "university college hospital clinic bank foundation institute school center centre church county city state park river "
                        "lake mountain airport station hotel monday tuesday wednesday thursday friday saturday sunday january february march "
                        "april may june july august september october november december".split())


# "my name is" names any capitalized words; a role word ("Patient", "Dear", "Name:")
# also starts headings ("Patient Intake Form"), so after one a listed name must appear.
SELF_CUE_RE = re.compile(r"(?i)my name(?: is|'s)|name is|me llamo|mi nombre es|je m'appelle|mon nom est|ich hei(?:ß|ss)e|mein name ist|mi chiamo|il mio nome è")


def has_known_name(v: str) -> bool:
    return any(w in FIRST_NAMES or w in LAST_NAMES for w in re.split(r"[\s,]+", v))


def _role_name(v: str, m, label: bool = False):
    if label and m.group("pre") and NOT_NAME_PRE.fullmatch(m.group("pre")):
        return False
    r = name_value(v)
    return r and ((not label and SELF_CUE_RE.match(m.group(0))) or has_known_name(r)) and r


def is_common(w: str) -> bool:
    return w.lower() in COMMON_WORDS or w.lower() in NOT_SURNAME


def name_value(v: str, need_first: bool = False, min_words: int = 1):
    """The found name up to its last real name word ("Sarah Johnson Said" -> "Sarah Johnson"), or False."""
    words = list(re.finditer(r"\S+", v))
    if need_first and words[0].group() not in FIRST_NAMES:
        return False
    keep = 0
    for i, m in enumerate(words):
        w = m.group()
        if _PARTICLES.fullmatch(w):
            continue
        if i == 0:
            if w not in FIRST_NAMES and w not in LAST_NAMES and is_common(w):
                break
        elif is_common(w) and not (w in LAST_NAMES and w.lower() not in NOT_SURNAME):
            break
        keep = i + 1
    if keep < min_words:
        return False
    return v[:words[keep - 1].end()]


NOT_NAME_PRE = re.compile(r"(?i)(?:file|company|business|product|host|domain|server|display|user|screen|brand|project|app|table|column|field|team|group"
                          r"|org|organization|event|device|bucket|key|class|function|variable|model|street|city|place|store|shop|site|page|item|plan"
                          r"|package|account|bank|school|hospital|medication|drug|pet|dog|cat|ship|vessel|course|room|building)[ _]")

MONTHS = ("jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?"
          "|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre"
          "|janvier|février|fevrier|mars|avril|mai|juin|juillet|août|aout|septembre|octobre|novembre|décembre|decembre"
          "|januar|jänner|februar|märz|maerz|juni|juli|oktober|dezember|gennaio|febbraio|aprile|maggio|giugno|luglio|settembre|ottobre|dicembre")
DATE = (r"(?:\d{1,2}[/.-]\d{1,2}[/.-](?:\d{4}|\d{2})(?!\d)|\d{4}[/.-]\d{1,2}[/.-]\d{1,2}(?!\d)|(?:" + MONTHS + r")\.?[ \t]+\d{1,2}(?:st|nd|rd|th)?,?[ \t]+\d{4}"
        r"|\d{1,2}(?:st|nd|rd|th|er|º|°)?\.?[ \t]+(?:of[ \t]+|de[ \t]+)?(?:" + MONTHS + r")\.?,?[ \t]+(?:de[ \t]+)?\d{4})")
DOB_CUES = (r"born(?: on| in)?|d\.?o\.?b\.?|date[ _-]of[ _-]birth|birth[ _-]?date|birthday|bday|b-day|fecha de nacimiento|nacid[oa] el|née? le"
            r"|date de naissance|geboren(?: am)?|geburtsdatum|geb\.|data di nascita|nat[oa] il")
DATE_CUES = ("admitted(?: on)?|admission(?: date)?|date of admission|discharged(?: on)?|discharge(?: date)?|date of discharge|date of service"
             "|visit(?:ed)?(?: on| date)?|seen on|appointment(?: on| date)?|date of death|died(?: on)?|deceased(?: on)?|passed away(?: on)?"
             "|date of injury|injured on|surgery(?: on| date)?|procedure(?: on| date)?|operated on|treated on|diagnosed on|diagnosis date"
             "|fecha de ingreso|fecha de alta|fallecid[oa] el|décédée? le|aufgenommen am|entlassen am|gestorben am|ricoverat[oa] il"
             "|dimess[oa] il|decedut[oa] il")
DOB_RE = re.compile(r"(?i)\b(?:" + DOB_CUES + r")(?:[ \t]+(?:is|was|of))?\W{0,4}(?P<v>" + DATE + ")")
PERSONAL_DATE_RE = re.compile(r"(?i)\b(?:" + DATE_CUES + r")(?:[ \t]+(?:is|was|of))?\W{0,4}(?P<v>" + DATE + ")")

MASKED_SSN_RE = re.compile(r"(?<![\w*•#-])(?:[Xx*•#]{3}[-. ]?[Xx*•#]{2}[-. ]?\d{4}|\d{3}[-. ]?[Xx*•#]{2}[-. ]?[Xx*•#]{4})(?![\w*•#])")
SSN_LAST4_RE = re.compile(r"(?i)\b(?:ssn|social security(?: number)?|social)(?:[ \t]+(?:number|no\.?|#))?[ \t]+(?:ending(?: in| with)?|ends in"
                          r"|last (?:4|four)(?: digits)?(?: (?:are|is))?)\W{0,3}(?P<v>\d{4})\b"
                          r"|\blast (?:4|four)(?: digits)? of (?:my |your |the |his |her |their )?(?:ssn|social(?: security(?: number)?)?)\W{0,6}(?:is[ \t]+)?(?P<v2>\d{4})\b")


def itin_ok(v: str) -> bool:
    return bool(re.fullmatch(r"9\d{2}[-. ]?(?:5\d|6[0-5]|7\d|8[0-8]|9[0-24-9])[-. ]?\d{4}", v))


ID_VALUE = r"(?P<v>(?=[A-Za-z0-9-]*\d)[A-Za-z0-9](?:[A-Za-z0-9-]{2,22}[A-Za-z0-9]))(?![A-Za-z0-9-])"
_ID_SUFFIX = r"(?:[ \t]?(?:number|num|no\.?|nr\.?|n[º°o]\.?|#|id|code|número|numéro|nummer|numero))"
ABBR_ID_RE = re.compile(r"\b(?P<k>MRN|EIN|ITIN|TIN|VIN|NHS(?: [Nn]umber| [Nn]o\.?)?|NINO|DLN?|SIN|NIF|NIE|DNI|CURP|RFC|PPSN|BSN|AHV|SVNR|PESEL)\b\W{0,6}(?:is[ \t]+)?" + ID_VALUE)
WORD_ID_RE = re.compile(r"(?i)\b(?P<k>(?:passport|account|acct\.?|a/c|routing|aba|driver'?s?[ -]licen[cs]e|driving licen[cs]e|codice fiscale|steuer-?id)"
                        + _ID_SUFFIX + r"?|(?:medical record|patient|chart|bank account|checking|savings|policy|member|subscriber|beneficiary|insurance"
                        r"|health plan|medicaid|medicare|loan|mortgage|employee|staff|student|badge|licen[cs]e|permit|tax|taxpayer"
                        r"|national insurance|national id|citizen|voter|vehicle|license plate|serial|pasaporte|passeport|reisepass|passaporto|cuenta"
                        r"|compte|konto|conto)" + _ID_SUFFIX + r")\W{0,6}(?:is[ \t]+)?" + ID_VALUE)


def id_type(k: str) -> str:
    if re.search(r"(?i)pass|reisepass", k):
        return "PASSPORT"
    if re.search(r"(?i)licen|^DLN?$", k):
        return "DRIVER_LICENSE"
    if re.search(r"(?i)acc|acct|a/c|routing|aba|checking|savings|cuenta|compte|konto|conto", k):
        return "ACCOUNT"
    return "ID_NUMBER"


def id_ok(v: str) -> bool:
    return not re.fullmatch(r"(?:19|20)\d{2}|\d{1,3}", v)


VIN_RE = re.compile(r"\b(?=[A-HJ-NPR-Z0-9]*\d)(?=[A-HJ-NPR-Z0-9]*[A-HJ-NPR-Z])[A-HJ-NPR-Z0-9]{17}\b")
_VIN_LETTERS = "ABCDEFGHJKLMNPRSTUVWXYZ"
_VIN_VALUES = [1, 2, 3, 4, 5, 6, 7, 8, 1, 2, 3, 4, 5, 7, 9, 2, 3, 4, 5, 6, 7, 8, 9]
_VIN_WEIGHTS = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2]


def vin_ok(v: str) -> bool:
    total = sum((int(c) if c.isdigit() else _VIN_VALUES[_VIN_LETTERS.index(c)]) * w for c, w in zip(v, _VIN_WEIGHTS)) % 11
    return ("X" if total == 10 else str(total)) == v[8]


NINO_RE = re.compile(r"\b(?!BG|GB|NK|KN|TN|NT|ZZ)[A-CEGHJ-PR-TW-Z][A-CEGHJ-NPR-TW-Z] ?\d{2} ?\d{2} ?\d{2} ?[A-D]\b")

STATES = "AL|AK|AZ|AR|CA|CO|CT|DE|DC|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|PR|GU|VI"
CAPW = "[" + UPC + "][" + LETTER + "'’-]*"
CITY = CAPW + r"(?:[ \t]" + CAPW + "){0,2}"
SUFFIXES = ("Street|St|Avenue|Ave|Av|Road|Rd|Boulevard|Blvd|Lane|Ln|Drive|Dr|Court|Ct|Way|Place|Pl|Terrace|Ter|Circle|Cir|Highway|Hwy|Parkway|Pkwy"
            "|Square|Sq|Trail|Trl|Loop|Alley|Plaza|Pike|Crescent|Cres|Expressway|Expy|Freeway|Fwy|Turnpike|Tpke|Causeway")
ADDR_UNIT = r"(?:,?[ \t]+(?:Apt|Apartment|Suite|Ste|Unit|Fl|Floor|Rm|Room|Bldg|Building|#)\.?[ \t]*#?[ \t]*[A-Za-z0-9-]{1,6}\b)?"
US_TAIL = r"(?:,?[ \t]+" + CITY + r"(?:,[ \t]*|[ \t]+)(?:" + STATES + r")\b(?:[ \t]+\d{5}(?:-\d{4})?)?)?"
STREET_RE = re.compile(r"\b(?!(?:19|20)\d\d\b)\d{1,6}[A-Za-z]?(?:-\d{1,5})?,?[ \t]+(?:(?:N|S|E|W|NE|NW|SE|SW|North|South|East|West)\.?[ \t]+)?"
                       r"(?:(?:\d{1,3}(?:st|nd|rd|th)|" + CAPW + r")[ \t]+){1,4}?(?:" + SUFFIXES + r")\.?(?![" + LETTER + r"])(?:[ \t]+(?:N|S|E|W|NE|NW|SE|SW)\b\.?)?"
                       + ADDR_UNIT + US_TAIL)
EU_TAIL = r"(?:,?[ \t]+\d{4,5}[ \t]+" + CAPW + r"(?:[ \t]" + CAPW + ")?)?"
EU_LINK = r"(?:(?:de|del|de la|des|du|di|della|dei|degli|delle|le|la|les|el|los|las|d['’])[ \t]*)"
EU_STREET_RE = re.compile("(?<![" + LETTER + r"])(?:Calle|C/|Avenida|Avda\.|Paseo|Plaza|Camino|Carrera|Rue|Boulevard|Chemin|Impasse|Allée|Quai|Via|Viale|Piazza"
                          r"|Corso|Largo|Vicolo|calle|avenida|paseo|rue|chemin|impasse|allée|quai|viale|piazza|corso|vicolo)[ \t]+" + EU_LINK + "{0,2}"
                          + CAPW + r"(?:[ \t]+" + EU_LINK + "?" + CAPW + r"){0,3},?[ \t]*(?:n[º°o.]?[ \t]*)?\d{1,5}[A-Za-z]?\b" + EU_TAIL)
FR_STREET_RE = re.compile(r"\b\d{1,5}(?:[ \t]?(?:bis|ter))?,?[ \t]+(?:rue|avenue|boulevard|bd|place|chemin|impasse|allée|quai|cours|route)[ \t]+" + EU_LINK
                          + "?" + CAPW + r"(?:[ \t]+" + EU_LINK + "?" + CAPW + "){0,3}" + EU_TAIL)
DE_STREET_RE = re.compile("(?<![" + LETTER + r"])[A-ZÄÖÜ][a-zäöüß]+(?:-[A-ZÄÖÜ][a-zäöüß]+)*(?:straße|strasse|str\.|weg|gasse|platz|allee|damm|ufer)[ \t]+\d{1,4}[a-z]?\b" + EU_TAIL)
PO_BOX_RE = re.compile(r"(?i)\b(?:P\.?[ \t]?O\.?|Post Office)[ \t]*Box[ \t]+\d{1,6}\b")
CITY_STATE_ZIP_RE = re.compile("(?<![" + LETTER + "])" + CITY + r",[ \t]*(?:" + STATES + r")[ \t]+\d{5}(?:-\d{4})?\b")
ADDRESS_KV_RE = re.compile("(?<![" + LETTER + r"])(?P<pre>(?:email|e-mail|ip|mac|web|url|wallet|bitcoin|btc|eth|server|host|memory)[ _-]?)?(?:"
                           + ci("address") + "|" + ci("addr") + "|" + ci("dirección") + "|" + ci("direccion") + "|" + ci("adresse") + "|"
                           + ci("indirizzo") + "|" + ci("anschrift") + r")[\"']?[ \t]*[:=][ \t]*[\"']?(?P<v>(?=[^\n\"']*\d)[A-Za-z0-9À-ÿ#][^\n\"';|*(]{5,100}?)"
                           r"(?=[ \t]*[\"';|\n]|[ \t]*\Z)")

_true = lambda v, m: True   # noqa: E731
# (type or type(match), pattern, check(value, match) -> bool or trimmed value, why, mode)
# mode: "" overrides a weaker find, "soft" never does, "same" only grows an address the model found in part.
CHECKS = [
    ("DATE", PERSONAL_DATE_RE, _true, "a date right after 'admitted', 'discharged', 'died' or 'visit'", ""),
    ("SSN", MASKED_SSN_RE, _true, "a partly masked SSN", ""),
    ("SSN", SSN_LAST4_RE, _true, "the last four digits of an SSN", ""),
    ("ID_NUMBER", re.compile(r"(?<![\w.])\d{3}([-. ])\d{2}\1\d{4}(?!\w|\.\d)"), lambda v, m: itin_ok(v), "ITIN (taxpayer number) format", ""),
    (lambda m: id_type(m.group("k")), ABBR_ID_RE, lambda v, m: id_ok(v), "an ID number after its label (MRN, EIN, VIN ...)", ""),
    (lambda m: id_type(m.group("k")), WORD_ID_RE, lambda v, m: id_ok(v), "an ID number after its label ('account no.', 'passport', 'member ID' ...)", ""),
    ("ID_NUMBER", VIN_RE, lambda v, m: vin_ok(v), "vehicle identification number with a valid check digit", ""),
    ("ID_NUMBER", NINO_RE, _true, "UK National Insurance number format", ""),
    ("ADDRESS", STREET_RE, _true, "a street address (number, street name, street type)", "same"),
    ("ADDRESS", FR_STREET_RE, _true, "a street address (number, street type, name)", "same"),
    ("ADDRESS", EU_STREET_RE, _true, "a street address (street type, name, number)", "same"),
    ("ADDRESS", DE_STREET_RE, _true, "a street address (street name, number)", "same"),
    ("ADDRESS", PO_BOX_RE, _true, "a PO box", "same"),
    ("ADDRESS", CITY_STATE_ZIP_RE, _true, "a city, state and ZIP code", "same"),
    ("ADDRESS", ADDRESS_KV_RE, lambda v, m: not m.group("pre"), "a value after 'address:'", "same"),
]
NAME_CHECKS = [
    ("PERSON", NAME_LABEL_RE, lambda v, m: _role_name(v, m, label=True), "a value after 'Name:'", "soft"),
    ("PERSON", TITLE_NAME_RE, lambda v, m: name_value(v), "a name after 'Mr', 'Ms' or 'Dr'", "soft"),
    ("PERSON", CUE_NAME_RE, lambda v, m: _role_name(v, m), "a name after 'my name is', 'Dear' or 'patient'", "soft"),
    ("PERSON", GREET_NAME_RE, lambda v, m: v in FIRST_NAMES and v, "a first name after 'Hi' or 'Thanks'", "soft"),
    ("PERSON", FIRST_LAST_RE, lambda v, m: name_value(v, need_first=True, min_words=2), "a known first name and a surname", "soft"),
    ("PERSON", LAST_FIRST_RE, lambda v, m: (lambda l, f: l in LAST_NAMES and f in FIRST_NAMES and not is_common(l) and v)(*re.split(r",\s+", v)),
     "a surname, then a known first name ('Johnson, Sarah')", "soft"),
]

NEXT_WORD_RE = re.compile(r"[ \t]+(" + PARTICLE + "?" + NW + ")(?![" + LETTER + r"0-9]|[ \t]*:)")
PREV_WORD_RE = re.compile("(?<![" + LETTER + "0-9'’-])(" + NW + r")[ \t]+\Z")


def grow_names(text: str, ents, index) -> None:
    """A name the model found in part keeps its surname and first name: "Sarah" in
    "Sarah Johnson\\nEmail: ..." grows to "Sarah Johnson"; "Johnson" grows back to "Sarah Johnson"."""
    for e in ents:
        if e.type != "PERSON" or e.source == "custom":
            continue
        grew = False
        for _ in range(2):
            m = NEXT_WORD_RE.match(text[e.end:e.end + 60])
            if not m:
                break
            w = m.group(1)
            first, _, rest = w.partition(" ")
            if rest and _PARTICLES.fullmatch(first):
                w = rest.strip()
            if (is_common(w) and w not in LAST_NAMES) or w.lower() in NOT_SURNAME:
                break
            if any(o is not e and o.start < e.end + m.end() and o.end > e.end for o in ents):
                break
            e.end += m.end()
            grew = True
        lo = max(0, e.start - 40)
        p = PREV_WORD_RE.search(text[lo:e.start])
        if p and p.group(1) in FIRST_NAMES and not any(o is not e and o.end > lo + p.start() and o.start < e.start for o in ents):
            e.start = lo + p.start()
            grew = True
        if grew:
            e.text = text[e.start:e.end]
            index(e)
