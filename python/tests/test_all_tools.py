"""Every scrubpii entry point, one detector: the same document the browser tools
run (tests/fixtures/all-pii.json, one of every type in ENTITY_TYPES) goes through
each of them with fast=True, and none may leave a value showing."""
import json
import logging
from pathlib import Path

import pytest

import scrubpii
from scrubpii.deid import deidentify_bytes
from scrubpii.proxy import Scrubber
from scrubpii.recipe import apply_recipe
from scrubpii.scan import scan

F = json.loads((Path(__file__).resolve().parents[2] / "tests" / "fixtures" / "all-pii.json").read_text(encoding="utf-8"))
VALUES = list(F["values"].items())


def leaks(out: str):
    return [f'{t} "{v}"' for t, v in VALUES if v in out]


def test_one_of_every_type():
    assert sorted(F["values"]) == sorted(scrubpii.ENTITY_TYPES)


def test_find_gives_every_value_its_type():
    ents = scrubpii.find(F["text"], fast=True)
    for t, v in VALUES:
        i = F["text"].index(v)
        hit = [e for e in ents if e.start <= i and e.end >= i + len(v)]
        assert hit and hit[0].type == t, (t, v)


@pytest.mark.parametrize("mode", scrubpii.MODES)
def test_redact_every_mode(mode):
    assert leaks(scrubpii.redact(F["text"], mode=mode, fast=True)) == []


def test_every_way_of_writing_an_ssn():
    for line in F["more_ssn_forms"]:
        assert any(e.type == "SSN" for e in scrubpii.find(line, fast=True)), line


def test_log_filter():
    assert leaks(scrubpii.ScrubFilter().scrub(F["text"])) == []


def test_ai_proxy():
    assert leaks(Scrubber(fast=True).scrub_text(F["text"])) == []


def test_recipe_scrub_column():
    recipe = {"scrubpii_recipe": 1, "tables": {"notes": {"columns": {"note": {"action": "scrub"}}}}}
    out = apply_recipe(recipe, ["note"], [[line] for line in F["lines"]], table="notes", fast=True)
    rows = out["rows"] if isinstance(out, dict) else out[1] if isinstance(out, tuple) else out
    assert leaks("\n".join(str(r[0]) for r in rows)) == []


def test_deidentify():
    data, _, _ = deidentify_bytes("note.txt", F["text"].encode(), fast=True)
    assert leaks(data.decode()) == []


def test_whole_file(tmp_path):
    src = tmp_path / "note.txt"
    src.write_text(F["text"], encoding="utf-8")
    scrubpii.files.redact_file(src, tmp_path / "out.txt", fast=True)
    assert leaks((tmp_path / "out.txt").read_text(encoding="utf-8")) == []


def test_scan_reports_every_type(tmp_path):
    (tmp_path / "note.txt").write_text(F["text"], encoding="utf-8")
    rep = scan([str(tmp_path)], fast=True)
    found = set(json.dumps(rep).split('"'))
    for t in scrubpii.ENTITY_TYPES:
        assert t in found, t


def test_name_lists_match_the_browser():
    import re
    from scrubpii import _people
    js = (Path(__file__).resolve().parents[2] / "names.js").read_text(encoding="utf-8")
    for name, got in (("FIRST_NAMES", _people.FIRST_NAMES), ("LAST_NAMES", _people.LAST_NAMES), ("COMMON_WORDS", _people.COMMON_WORDS)):
        assert set(re.search(name + r" = new Set\('(.*?)'", js).group(1).split()) == got, f"{name}: run python scripts/make_names.py"


def test_recall_mode_keeps_what_the_default_drops():
    ents = [scrubpii.Entity("PERSON", "Jo", 5, 7, 0.3, None, "model"), scrubpii.Entity("CREDIT_CARD", "4111 1111 1111 1112", 11, 30, 0.6, None, "model")]
    text = "Call Jo or 4111 1111 1111 1112 now"
    fix = lambda es: [scrubpii.Entity(e.type, text[e.start:e.end], e.start, e.end, e.score, None, "model") for e in es]   # noqa: E731
    default = {e.type for e in scrubpii._finish(text, fix(ents), 0.5)}
    recall = {e.type for e in scrubpii._finish(text, fix(ents), 0.25, sure=0.5)}
    assert "PERSON" not in default and "CREDIT_CARD" not in default
    assert {"PERSON", "CREDIT_CARD"} <= recall
    assert scrubpii.find("SSN 123-45-6789", fast=True, recall=True)[0].type == "SSN"
