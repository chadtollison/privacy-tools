"""Build the first-name and surname lists the rules use to find names without
the AI model (rules-only mode in every tool, Paste Guard, scrubpii fast=True).

    pip install faker==30.8.2 wordfreq==3.1.1
    python scripts/make_names.py   -> names.js, python/src/scrubpii/names.txt

Names come from the person-name lists Faker ships for English, Spanish, French,
German, Italian, Portuguese and Dutch (MIT licence). First names that are also
everyday English words ("Will", "May", "Grant", "Hope") are left out, so a
sentence like "Will Smith call?" still needs the model; the rules only take a
listed first name followed by a capitalized word that isn't a common word.
"""
import importlib
from pathlib import Path

import wordfreq

root = Path(__file__).resolve().parent.parent
LOCALES = ["en_US", "en_GB", "en_IN", "es_ES", "es_MX", "fr_FR", "de_DE", "it_IT", "pt_BR", "nl_NL"]
first, last = set(), set()
for loc in LOCALES:
    P = importlib.import_module(f"faker.providers.person.{loc}").Provider
    for attr in ("first_names", "first_names_male", "first_names_female"):
        v = getattr(P, attr, ())
        first.update(v.keys() if isinstance(v, dict) else v)
    v = getattr(P, "last_names", ())
    last.update(v.keys() if isinstance(v, dict) else v)

# First names that are everyday words, or that start ordinary sentences and phrases.
WORDS = set("""will may mark grant bill rose hope faith joy art june april august summer autumn winter dawn sky
chase hunter page rich frank earl guy ray sunny holly ivy iris lily daisy violet ruby amber crystal pearl jade honey
angel star rocky buck carol bob sue pat don gene ken jack max ben lee kim van le ma de la del al ed jo bo mo
miles price sterling major king prince duke baron noble sage river storm rain cash gay hazel olive ginger
destiny harmony melody charity mercy grace patience prudence constance trinity genesis christian
doll pierce reed wade dale glen heath forest cliff rod lane drew penny bunny candy sandy misty stormy
jan sol luz paz pilar mar sole marina leon lion fox wolf bear hart hawk crane robin wren jay finch
young long short little small black white brown green gray grey golden silver early best love
carmen dolores mercedes victoria florence georgia virginia carolina madison dallas austin houston denver
phoenix lincoln washington jackson charlotte orlando aurora savannah brooklyn chelsea sydney paris london
china india asia africa kenya jordan israel lebanon america christmas easter
else floor german job kick lot marine till urban lucky ante apollo baptist brit cas che coral cord corona diamond
dev edit eta forum gala grit harm harsh hella indy isa isis jet lore mare mart mats meta ole pastor peer
philippine pier puck raf sep ties theres trinidad valentine nova raven sierra ebony aura liv lex""".split())
ok = lambda n: n.isalpha() and n[:1].isupper() and len(n) >= 3 and " " not in n
first = sorted(n for n in first if ok(n) and n.lower() not in WORDS)
last = sorted(n for n in last if ok(n))
# Everyday English words, so "Sarah Called" or "Maria Thanks" isn't taken as a name.
# A surname that is also a word (Brown, Hill, Wood) still counts unless it is one
# of the 800 most common words (White, Young, Long, Company).
lower_first, lower_last = {n.lower() for n in first}, {n.lower() for n in last}
top = [w for w in wordfreq.top_n_list("en", 3000) if w.isalpha()]
common = sorted({w for i, w in enumerate(top) if w not in lower_first and not (w in lower_last and i >= 800)})
(root / "names.js").write_text(
    "// Built by scripts/make_names.py (names from Faker's person lists, MIT licence). Do not edit.\n"
    "// First names that are also everyday English words are left out.\n"
    f"export const FIRST_NAMES = new Set('{' '.join(first)}'.split(' '));\n"
    f"export const LAST_NAMES = new Set('{' '.join(last)}'.split(' '));\n"
    f"export const COMMON_WORDS = new Set('{' '.join(common)}'.split(' '));\n", encoding="utf-8")
(root / "python/src/scrubpii/names.txt").write_text(" ".join(first) + "\n" + " ".join(last) + "\n" + " ".join(common) + "\n", encoding="utf-8")
print(len(first), "first names,", len(last), "surnames,", len(common), "common words")
