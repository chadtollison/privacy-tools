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


# ---------------------------------------------------------------- SSNs, health mode, batches, review
def test_ssn_fixture_matches_the_web_page():
    cases = json.loads((FIX / "ssn.json").read_text())["cases"]
    for c in cases:
        assert [s["text"] for s in deid.ssn_spans(c["text"])] == c["ssn"], c["text"]


def test_every_ssn_is_replaced_even_with_no_detector(monkeypatch):
    monkeypatch.setattr(cp, "_get_pipeline", lambda model: type("N", (), {"__call__": lambda self, x, batch_size=None: [[] for _ in x] if isinstance(x, list) else []})())
    cases = json.loads((FIX / "ssn.json").read_text())["cases"]
    text = "\n".join(c["text"] for c in cases)
    out, payload, _ = deid.deidentify_bytes("s.txt", text.encode())
    for c in cases:
        for v in c["ssn"]:
            assert v not in out.decode(), v
    assert deid.reidentify_bytes("s.deidentified.txt", out, payload)[0].decode() == text
    out2, _, _ = deid.deidentify_bytes("t.txt", b"SSN ending in 2468.\nRoom 2468 is free.", fast=True)
    assert out2 == b"SSN ending in SSN_001.\nRoom 2468 is free."


def test_dates_shift_and_move_back_exactly():
    from scrubpii._deidrules import find_dates, one_way_edits, shift_date
    t = ("On 2024-03-05, 03/12/1984, 3/9/24, 12.03.1984, March 12, 1984, Mar. 3rd 2020, 12 March 1984 and 1st Sept 2020. "
         "Not 2024-13-01 or 1.2.3.")
    assert [d["text"] for d in find_dates(t)] == ["2024-03-05", "03/12/1984", "3/9/24", "12.03.1984", "March 12, 1984",
                                                  "Mar. 3rd 2020", "12 March 1984", "1st Sept 2020"]
    assert [shift_date(d, 30) for d in find_dates(t)] == ["2024-04-04", "04/11/1984", "04/08/2024", "11.04.1984", "April 11, 1984",
                                                         "April 2nd 2020", "11 April 1984", "1st October 2020"]
    t2 = t
    for a, b, to in reversed(one_way_edits(t, "shift", 2026)):
        t2 = t2[:a] + to + t2[b:]
    for d in range(-365, 366, 7):
        s = t2
        for x in reversed(find_dates(t2)):
            s = s[:x["start"]] + shift_date(x, d) + s[x["end"]:]
        back = s
        for x in reversed(find_dates(s)):
            back = back[:x["start"]] + shift_date(x, -d) + back[x["end"]:]
        assert back == t2, d


def test_one_way_rules_match_the_web_page():
    from scrubpii._deidrules import one_way_edits, zip3
    t = ("Cambridge, MA 02139-1234; zip 03601; ZIP: 90210. A 92-year-old, aged 95, age 45, 101 yrs. Since March 2020. "
         "Born 1930-01-02. Seen 2024-03-05.")
    counts = {}
    out = t
    for a, b, to in reversed(one_way_edits(t, "year", 2026, counts=counts)):
        out = out[:a] + to + out[b:]
    assert out == ("Cambridge, MA 021**; zip 000**; ZIP: 902**. A 90+-year-old, aged 90+, age 45, 90+ yrs. Since 2020. "
                   "Born 1936 or earlier. Seen 2024.")
    assert counts == {"birth90": 1, "year": 1, "monthYear": 1, "age": 3, "zip": 3}
    assert zip3("05901") == "000**"


VISITS = ("patient,dob,zip,age,visit_date,notes\n"
          'Maria Lopez,1984-03-12,02139,40,2024-01-05,"SSN 536-22-8170; seen 01/05/2024"\n'
          "Maria Lopez,1984-03-12,02139,40,2024-02-04,follow-up\n"
          'Tom Baker,1931-07-01,03601,93,2024-01-20,"ZIP 03601, aged 93"\n')


def test_health_shift_keeps_intervals_and_the_key_moves_dates_back():
    from datetime import date
    from scrubpii._deidrules import offset_for
    out, payload, _ = deid.deidentify_bytes("visits.csv", VISITS.encode(), health={"dates": "shift"}, now=2026)
    rows = [r.split(",") for r in out.decode().splitlines()[1:]]
    a, b = date.fromisoformat(rows[0][4]), date.fromisoformat(rows[1][4])
    assert (b - a).days == 30
    assert (a - date(2024, 1, 5)).days == offset_for(payload["health"]["secret"], "Maria Lopez")
    assert rows[2][1:4] == ["1936 or earlier", "000**", "90+"] and rows[0][2] == "021**"
    assert payload["version"] == 2 and payload["shift"]["personColumn"] == "patient"
    assert json.loads(deid.lock_key(payload, "correct horse battery"))["version"] == 2
    back = deid.reidentify_bytes("visits.deidentified.csv", out, payload)[0].decode()
    assert back == VISITS.replace("02139", "021**").replace("1931-07-01,03601,93", "1936 or earlier,000**,90+").replace("ZIP 03601, aged 93", "ZIP 000**, aged 90+")


def test_health_year_only():
    out, payload, _ = deid.deidentify_bytes("visits.csv", VISITS.encode(), health={"dates": "year"}, now=2026)
    assert [r.split(",")[4] for r in out.decode().splitlines()[1:]] == ["2024", "2024", "2024"]
    assert payload["version"] == 1 and "secret" not in payload["health"]


def test_folder_one_key_same_stand_in_everywhere(tmp_path):
    src = tmp_path / "clinic"
    (src / "notes").mkdir(parents=True)
    (src / "visits.csv").write_text("patient,phone\nMaria Lopez,312-555-0147\nTom Baker,312-555-0199\n")
    (src / "notes" / "letter.txt").write_text("Dear Tom Baker, Maria Lopez (312-555-0147) is better.\n")
    (src / "broken.docx").write_bytes(b"\0" * 10)
    (src / ".hidden.txt").write_text("Maria Lopez")
    rep = deid.deidentify_file(src, passphrase="correct horse battery")
    out = tmp_path / "clinic.deidentified"
    assert rep.files == 2 and rep.key_path.endswith("clinic.key.json")
    assert any("skipped broken.docx" in n for n in rep.notes)
    a, b = (out / "visits.deidentified.csv").read_text(), (out / "notes" / "letter.deidentified.txt").read_text()
    tok = re.search(r"PERSON_\d{3}", a.splitlines()[1]).group(0)
    assert tok in b and "Maria" not in a + b
    back = deid.reidentify_file(out, rep.key_path, "correct horse battery")
    assert back.files == 2 and back.matches
    assert (tmp_path / "clinic.reidentified" / "visits.reidentified.csv").read_text() == (src / "visits.csv").read_text()
    assert (tmp_path / "clinic.reidentified" / "notes" / "letter.reidentified.txt").read_text() == (src / "notes" / "letter.txt").read_text()


def test_review_keep_and_add():
    text = "Maria Lopez met Tom Baker at Northside Clinic. Northside Clinic called Maria Lopez."
    out, payload, _ = deid.deidentify_bytes("n.txt", text.encode(), keep=["Tom Baker"], add=[("Northside Clinic", "ORGANIZATION")])
    assert out.decode() == "PERSON_001 met Tom Baker at ORGANIZATION_001. ORGANIZATION_001 called PERSON_001."


def test_batch_key_made_by_the_web_page_moves_dates_back():
    payload = deid.unlock_key((FIX / "from-js-batch.key.json").read_text(), "fixture passphrase")
    for name in ("health.csv", "letter.txt"):
        o = name.replace(".", ".deidentified.")
        out, _, _, matches, _ = deid.reidentify_bytes(o, (FIX / "from-js-batch" / o).read_bytes(), payload)
        assert matches and out == (FIX / f"expected.{name}").read_bytes(), name


def test_cli_folder_health_and_risk(tmp_path, monkeypatch, capsys):
    src = tmp_path / "labs.csv"
    rows = ["patient,age,sex,zip,collected"] + [f"P{i},{30 + i},{'FM'[i % 2]},0213{i},2024-01-0{1 + i % 9}" for i in range(8)]
    src.write_text("\n".join(rows) + "\n")
    monkeypatch.setenv("PW", "correct horse battery")
    with pytest.raises(SystemExit) as e:
        cli_main(["deidentify", str(src), "--passphrase-env", "PW", "--fast", "--health", "--add", "P1=PERSON"])
    assert e.value.code == 0
    err = capsys.readouterr().err
    assert "re-identification risk" in err and "--generalize" in err
    with pytest.raises(SystemExit) as e:
        cli_main(["deidentify", str(src), "-o", str(tmp_path / "g.csv"), "--no-key", "--fast", "--generalize", "age=band10", "--generalize", "zip=drop"])
    assert e.value.code == 0
    assert "*" in (tmp_path / "g.csv").read_text()


def test_excel_numbers_round_trip(tmp_path):
    openpyxl = pytest.importorskip("openpyxl")
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.append(["Name", "SSN", "Phone", "Visits"])
    ws.append(["Maria Lopez", 219099999, 3125550147, 4])
    ws["B2"].number_format = "000-00-0000"
    src = tmp_path / "patients.xlsx"
    wb.save(src)
    rep = deid.deidentify_file(src, passphrase="correct horse battery")
    rows = list(openpyxl.load_workbook(rep.output).active.values)
    assert rows[1][0].startswith("PERSON_") and rows[1][1].startswith("SSN_") and rows[1][2].startswith("PHONE_")
    assert rows[1][3] == 4
    assert any("stored as numbers" in n for n in rep.notes)
    back = deid.reidentify_file(rep.output, rep.key_path, "correct horse battery")
    rows = list(openpyxl.load_workbook(back.output).active.values)
    assert rows[1] == ("Maria Lopez", "219-09-9999", "3125550147", 4)     # numbers come back as text, as shown


def test_scanned_pdf_is_read_with_ocr(tmp_path):
    pytest.importorskip("pypdfium2")
    pytest.importorskip("rapidocr")
    from PIL import Image, ImageDraw, ImageFont
    img = Image.new("RGB", (1275, 1650), "white")
    d = ImageDraw.Draw(img)
    try:
        font = ImageFont.truetype("DejaVuSans.ttf", 30)
    except OSError:
        font = ImageFont.load_default(size=30)
    d.text((90, 150), "Email maria.lopez@example.com or call 312-555-0147", font=font, fill="black")
    src = tmp_path / "scan.pdf"
    img.save(src, "PDF", resolution=150)
    rep = deid.deidentify_file(src, passphrase="correct horse battery")
    text = Path(rep.output).read_text()
    assert "maria.lopez@" not in text and "312-555-0147" not in text and "EMAIL_001" in text


def test_excel_number_cells_match_the_browser_fixture():
    from scrubpii._xlsx import number_cells, sheet_parts
    fx = Path(__file__).resolve().parents[2] / "tests" / "fixtures" / "deid"
    got = [{"part": c.part, "display": c.display, "type": c.entity.type}
           for c in number_cells(sheet_parts(zipfile.ZipFile(fx / "numbers.xlsx")))]
    assert got == json.loads((fx / "numbers.expected.json").read_text())
