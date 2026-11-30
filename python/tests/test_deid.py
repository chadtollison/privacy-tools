"""De-identify / re-identify with an encrypted key, with a fake model.

The key format is shared with the De-Identifier web page: tests/fixtures/deid holds a
key made by the page's code (from-js.*), and from-python.* is checked by the page's tests.
"""
import io
import json
import re
import zipfile
from pathlib import Path

import pytest

import scrubpii as cp
from scrubpii import deid
from scrubpii.cli import main as cli_main

pytest.importorskip("cryptography")
NAMES = ["Maria Lopez", "Tom Baker", "Priya Raman"]
FIX = Path(__file__).resolve().parents[2] / "tests" / "fixtures" / "deid"
NOTE = ("Patient: Maria Lopez, email maria.lopez@gmail.com, phone 312-555-0147.\n"
        "Seen by Tom Baker. Maria called back on 312-555-0147.\n"
        "Follow-up: Lopez prefers email. Maria Lopez SSN 123-45-6789.\n"
        "Unrelated: PERSON_001 is literal text in the original.\n")


class FakePipeline:
    def _one(self, text):
        out = []
        for n in NAMES:
            for m in re.finditer(re.escape(n), text):
                out.append({"entity_group": "PERSON", "start": m.start(), "end": m.end(), "score": 0.99})
        return sorted(out, key=lambda i: i["start"])

    def __call__(self, x, batch_size=None):
        return [self._one(t) for t in x] if isinstance(x, list) else self._one(x)


@pytest.fixture(autouse=True)
def fake(monkeypatch):
    monkeypatch.setattr(cp, "_get_pipeline", lambda model: FakePipeline())
    monkeypatch.setattr(deid, "ITERATIONS", 1000)


def test_tokens_consistent_and_never_merged():
    out, payload, found = deid.deidentify_bytes("note.txt", NOTE.encode())
    text = out.decode()
    for real in ("Maria Lopez", "maria.lopez@gmail.com", "312-555-0147", "123-45-6789", "Tom Baker"):
        assert real not in text
    e = {x["real"]: x["standIn"] for x in payload["entries"]}
    assert re.fullmatch(r"PERSON_\d{3}", e["Maria Lopez"])
    assert text.count(e["Maria Lopez"]) == 2 and text.count(e["312-555-0147"]) == 2
    assert "Lopez" in e and e["Lopez"] != e["Maria Lopez"]
    assert "PERSON_001" not in e.values() and "PERSON_001 is literal" in text
    assert len(set(e.values())) == len(e)


def test_realistic_style_keeps_format_and_varies_per_file():
    _, a, _ = deid.deidentify_bytes("note.txt", NOTE.encode(), style="realistic", seed="one")
    _, b, _ = deid.deidentify_bytes("note.txt", NOTE.encode(), style="realistic", seed="two")
    pa = {x["real"]: x["standIn"] for x in a["entries"]}
    pb = {x["real"]: x["standIn"] for x in b["entries"]}
    assert re.fullmatch(r"\d{3}-\d{3}-\d{4}", pa["312-555-0147"])
    assert pa["Maria Lopez"] != pb["Maria Lopez"]
    assert all(s not in NOTE for s in pa.values())
    assert cp._FAKE_SEED == ""


@pytest.mark.parametrize("style", deid.STYLES)
def test_round_trip_is_byte_for_byte(tmp_path, style):
    src = tmp_path / "note.txt"
    src.write_bytes(b"\xef\xbb\xbf" + NOTE.replace("\n", "\r\n").encode())
    rep = deid.deidentify_file(src, passphrase="correct horse battery", style=style)
    assert rep.output.endswith("note.deidentified.txt") and rep.key_path.endswith("note.key.json")
    key = Path(rep.key_path).read_text()
    assert "Maria" not in key and "312-555" not in key
    back = deid.reidentify_file(rep.output, rep.key_path, "correct horse battery")
    assert Path(back.output).read_bytes() == src.read_bytes()
    assert back.matches and back.original and back.missing == 0
    with pytest.raises(ValueError, match="wrong passphrase"):
        deid.reidentify_file(rep.output, rep.key_path, "not the passphrase")


def test_word_split_runs_footer_and_properties(tmp_path):
    src = tmp_path / "letter.docx"
    with zipfile.ZipFile(src, "w") as z:
        z.writestr("[Content_Types].xml", "<Types/>")
        z.writestr("docProps/core.xml", "<cp:coreProperties><dc:creator>Maria Lopez</dc:creator><cp:lastModifiedBy>Tom Baker</cp:lastModifiedBy></cp:coreProperties>")
        z.writestr("word/document.xml", '<w:document><w:body><w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Mar</w:t></w:r><w:r><w:t xml:space="preserve">ia Lopez &amp; co</w:t></w:r></w:p></w:body></w:document>')
        z.writestr("word/footer1.xml", "<w:ftr><w:p><w:r><w:t>Prepared for Maria Lopez</w:t></w:r></w:p></w:ftr>")
    rep = deid.deidentify_file(src, passphrase="correct horse battery")
    z = zipfile.ZipFile(rep.output)
    doc, core = z.read("word/document.xml").decode(), z.read("docProps/core.xml").decode()
    assert re.search(r"<w:b/></w:rPr><w:t>PERSON_\d{3}</w:t></w:r><w:r><w:t xml:space=\"preserve\"> &amp; co</w:t>", doc)
    assert "Maria" not in core and "Tom" not in core
    back = deid.reidentify_file(rep.output, rep.key_path, "correct horse battery")
    z2 = zipfile.ZipFile(back.output)
    assert "<w:t>Maria Lopez</w:t></w:r><w:r><w:t xml:space=\"preserve\"> &amp; co" in z2.read("word/document.xml").decode()
    assert "<dc:creator>Maria Lopez</dc:creator>" in z2.read("docProps/core.xml").decode()
    assert back.output.endswith("letter.reidentified.docx")


def test_restore_is_one_pass():
    entries = [{"standIn": "Jordan Brooks", "real": "Alex Rivera"}, {"standIn": "Alex", "real": "Sam"}]
    assert deid.restore_text("Jordan Brooks met Alex.", entries) == "Alex Rivera met Sam."


def test_key_made_by_the_web_page_opens_here():
    payload = deid.unlock_key((FIX / "from-js.key.json").read_text(), "fixture passphrase")
    out, restored, missing, matches, original = deid.reidentify_bytes("from-js.deidentified.txt", (FIX / "from-js.deidentified.txt").read_bytes(), payload)
    assert matches and original and missing == 0
    assert out == (FIX / "original.txt").read_bytes()


def test_key_rules():
    with pytest.raises(ValueError, match="at least 8"):
        deid.lock_key({"format": deid.PAYLOAD_FORMAT}, "short")
    with pytest.raises(ValueError, match="isn't a De-Identifier key"):
        deid.unlock_key('{"a": 1}', "whatever123")
    assert re.fullmatch(r"([a-z2-9]{4}-){5}[a-z2-9]{4}", deid.make_passphrase())


def test_cli(tmp_path, monkeypatch, capsys):
    src = tmp_path / "visits.csv"
    src.write_text("name,phone\nMaria Lopez,312-555-0147\nTom Baker,312-555-0199\n")
    monkeypatch.setenv("PW", "correct horse battery")
    with pytest.raises(SystemExit) as e:
        cli_main(["deidentify", str(src), "--passphrase-env", "PW", "--fast"])
    assert e.value.code == 0
    out = tmp_path / "visits.deidentified.csv"
    assert "312-555-0147" not in out.read_text() and (tmp_path / "visits.key.json").exists()
    with pytest.raises(SystemExit) as e:
        cli_main(["reidentify", str(out), "--key", str(tmp_path / "visits.key.json"), "--passphrase-env", "PW"])
    assert e.value.code == 0
    assert (tmp_path / "visits.reidentified.csv").read_text() == src.read_text()
    assert "byte for byte" in capsys.readouterr().err


def test_csv_columns_hidden_whole(monkeypatch):
    class Weak(FakePipeline):
        def _one(self, text):
            return [{"entity_group": "PERSON", "start": m.start(), "end": m.end(), "score": 0.99}
                    for m in re.finditer(r"\b(Maria|Tom|Priya)\b", text)]
    monkeypatch.setattr(cp, "_get_pipeline", lambda model: Weak())
    csv = ('id,patient,doctor,notes,amount\n1,Maria Lopez,"Dr. Ann Lee",Maria Lopez says hi,10\n'
           '2,Tom Baker,Dr. Ann Lee,"note, with comma",20\n3,"Priya Raman",Dr. Bo Wu,,30\n')
    out, payload, _ = deid.deidentify_bytes("v.csv", csv.encode())
    text = out.decode()
    assert not re.search(r"Lopez|Baker|Raman|Ann Lee|Bo Wu", text), text
    assert re.match(r'id,patient,doctor,notes,amount\n1,PERSON_\d{3},"PERSON_\d{3}",PERSON_\d{3} says hi,10\n', text), text
    assert deid.reidentify_bytes("v.deidentified.csv", out, payload)[0].decode() == csv
