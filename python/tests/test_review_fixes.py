"""Regression tests for the outside product review of 30 November 2026 (pinned to commit 89881c0),
the Python side. The browser side is tests/review-fixes.test.mjs; hashing is in test_recipe.py."""
import base64
import io
import json
import re
import zipfile

import pytest

import scrubpii as cp
from scrubpii import deid

pytest.importorskip("cryptography")
NAMES = ["Maria Lopez", "Tom Baker", "Priya Raman"]
SECRET = base64.b64encode(b"s" * 32).decode()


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


# ---------- 3. JSON stays valid JSON ----------
@pytest.mark.parametrize("name,text", [
    ("a.json", '{"ssn":536228170,"name":"Maria Lopez","amount":27.5}'),
    ("b.json", json.dumps({"people": [{"ssn": 536228170, "note": 'said "call Maria Lopez"', "phone": None, "tags": ["a", 536228170]}], "total": 2}, indent=2)),
    ("c.json", '{"a":"536-22-8170","ssn":536228170,"b":{"ssn":"536228170"}}'),
    ("d.jsonl", '{"ssn":536228170,"name":"Maria Lopez"}\n{"ssn":219099999,"ok":true}\n'),
])
def test_json_copy_parses_and_comes_back(name, text):
    out, payload, _ = deid.deidentify_bytes(name, text.encode())
    o = out.decode()
    assert "536228170" not in o and "Maria Lopez" not in o
    rows = [json.loads(line) for line in o.strip().split("\n")] if name.endswith(".jsonl") else [json.loads(o)]
    if name == "a.json":
        assert rows[0]["amount"] == 27.5 and isinstance(rows[0]["ssn"], str)
    back, *_ = deid.reidentify_bytes(payload["output"]["name"], out, payload)
    assert back.decode() == text


def test_js_and_python_quote_the_same_way():
    assert deid.outside_json_string('{"a":"x\\"y", "b":12}', 17) is True
    assert deid.outside_json_string('{"a":"x\\"y", "b":12}', 9) is False


# ---------- 4. Office properties, links and file names ----------
def _docx(title="Maria Lopez intake") -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("[Content_Types].xml", '<?xml version="1.0"?><Types/>')
        z.writestr("_rels/.rels", '<?xml version="1.0"?><Relationships><Relationship Id="rId1" Type="x/officeDocument" Target="word/document.xml"/></Relationships>')
        z.writestr("docProps/core.xml", f'<?xml version="1.0"?><cp:coreProperties xmlns:cp="c" xmlns:dc="d"><dc:title>{title}</dc:title>'
                   "<dc:subject>Case of Maria Lopez</dc:subject><dc:description>Contact maria.lopez@example.com &amp; 312-555-0147</dc:description>"
                   "<cp:keywords>Maria Lopez</cp:keywords><dc:creator>Tom Baker</dc:creator><cp:lastModifiedBy>Tom Baker</cp:lastModifiedBy></cp:coreProperties>")
        z.writestr("docProps/app.xml", '<?xml version="1.0"?><Properties><Company>Maria Lopez LLC</Company><Manager>Tom Baker</Manager></Properties>')
        z.writestr("docProps/custom.xml", '<?xml version="1.0"?><Properties><property name="Client"><vt:lpwstr>Priya Raman</vt:lpwstr></property></Properties>')
        z.writestr("word/_rels/document.xml.rels", '<?xml version="1.0"?><Relationships><Relationship Id="rId5" Type="x/hyperlink" '
                   'Target="mailto:maria.lopez@example.com?subject=Maria%20Lopez" TargetMode="External"/><Relationship Id="rId6" Type="x/styles" Target="styles.xml"/></Relationships>')
        z.writestr("word/document.xml", '<?xml version="1.0"?><w:document xmlns:w="w"><w:body><w:p><w:r><w:t>Patient Maria Lopez, email maria.lopez@example.com.</w:t></w:r></w:p></w:body></w:document>')
        z.writestr("word/styles.xml", '<?xml version="1.0"?><w:styles xmlns:w="w"/>')
        z.writestr("word/media/image1.png", b"\x89PNG")
        z.writestr("word/embeddings/oleObject1.bin", b"\x01\x02")
    return buf.getvalue()


SEEDED = re.compile(r"Maria|Lopez|maria\.lopez|312-555-0147|Priya Raman|Tom Baker")


def test_office_properties_links_and_name():
    out, payload, _ = deid.deidentify_bytes("cases/Maria_Lopez_case.docx", _docx())
    assert payload["output"]["name"] == "cases/PERSON_001_case.deidentified.docx"
    z = zipfile.ZipFile(io.BytesIO(out))
    for n in z.namelist():
        if n.endswith((".xml", ".rels")):
            assert not SEEDED.search(z.read(n).decode()), n
    rels = z.read("word/_rels/document.xml.rels").decode()
    assert 'Target="mailto:EMAIL_001?subject=PERSON_001"' in rels and 'Target="styles.xml"' in rels
    assert payload["unchecked"]["images"] == ["word/media/image1.png"]
    assert payload["unchecked"]["embedded"] == ["word/embeddings/oleObject1.bin"]
    back, *_ = deid.reidentify_bytes(payload["output"]["name"], out, payload)
    zo, zb = zipfile.ZipFile(io.BytesIO(_docx())), zipfile.ZipFile(io.BytesIO(back))
    for n in zo.namelist():
        if n.endswith((".xml", ".rels")):
            assert zb.read(n) == zo.read(n), n


def test_names_out_of_paths_and_files_on_disk(tmp_path):
    entries = [{"real": "Maria Lopez", "standIn": "PERSON_001"}, {"real": "Ana", "standIn": "PERSON_009"}]
    assert deid.scrub_name("maria-lopez/MARIA LOPEZ notes.deidentified.txt", entries) == "PERSON_001/PERSON_001 notes.deidentified.txt"
    assert deid.scrub_name("Banana.deidentified.txt", entries) == "Banana.deidentified.txt"
    src = tmp_path / "Maria Lopez.txt"
    src.write_text("Maria Lopez was seen.")
    rep = deid.deidentify_file(src, passphrase="correct horse battery")
    assert "Maria" not in rep.output and "Maria" not in rep.key_path
    r = deid.reidentify_file(rep.output, rep.key_path, "correct horse battery")
    assert r.output.endswith("Maria Lopez.reidentified.txt")
    assert any("NOT CHECKED" in n for n in deid.deidentify_file(_write(tmp_path, "x.docx", _docx("t"))).notes)


def _write(d, name, data):
    p = d / name
    p.write_bytes(data)
    return p


# ---------- 6. one person, one date shift across files ----------
VISITS = "patient_id,patient,visit\nP-100,Maria Lopez,2024-01-05\nP-200,Priya Raman,2024-01-05\n"
LETTER = "Maria Lopez was seen on 2024-01-05. Maria Lopez is doing well."


@pytest.mark.parametrize("secret", [SECRET, base64.b64encode(b"t" * 32).decode()])
def test_same_person_same_shift_across_files(secret):
    outs, payload, _, _ = deid.deidentify_batch(
        [("visits.csv", VISITS.encode()), ("letter.txt", LETTER.encode()), ("names.csv", b"patient,visit\nMaria Lopez,2024-01-05\n")],
        health={"dates": "shift"}, secret=secret, now=2026)
    d = [re.findall(r"\d{4}-\d\d-\d\d", o.decode())[0] for _, o in outs]
    assert d[0] == d[1] == d[2]
    assert payload["version"] == 3 and payload["health"]["aliases"] == {"maria lopez": "P-100", "priya raman": "P-200"}
    for name, o in outs:
        back, *_ = deid.reidentify_bytes(name, o, payload)
        assert "2024-01-05" in back.decode()


def test_js_key_with_links_opens_in_python():
    # same aliases the page makes: a name with two IDs is two people
    f = deid._read("a.csv", b"mrn,patient\n1,Ann Lee\n2,Ann Lee\n3,Bo Chan\n")
    assert deid.person_aliases([f]) == {"bo chan": "3"}


# ---------- 7. a year that shows an age over 89 ----------
def test_birth_year_alone_is_grouped():
    out, _, _ = deid.deidentify_bytes("p.csv", b"patient_id,birth_year,age\nP1,1930,96\nP2,1950,76\n", health={"dates": "year"}, now=2026)
    o = out.decode()
    assert "1930" not in o and ",96" not in o and "1936 or earlier,90+" in o and "1950,76" in o
    t, _, _ = deid.deidentify_bytes("n.txt", b"Born in 1930. Birth year: 1931. DOB: March 1929. Born 1960. Visit in 1930.", health={"dates": "year"}, now=2026)
    text = t.decode()
    assert "1929" not in text and "1931" not in text and "Born in 1930" not in text
    assert "Born 1960" in text and "Visit in 1930" in text
