"""Whole-file redaction: Word, Excel, PowerPoint, PDF and text, with a fake model."""
import io
import json
import re
import zipfile

import pytest

import scrubpii as cp
from scrubpii import files
from scrubpii.cli import main as cli_main

NAMES = ["Sarah Johnson", "Raj Patel"]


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


def all_xml(path):
    z = zipfile.ZipFile(path)
    return "\n".join(z.read(n).decode("utf-8", "replace") for n in z.namelist() if n.endswith(".xml") or n.endswith(".rels"))


# ---------------------------------------------------------------- Word
def make_docx(path):
    docx = pytest.importorskip("docx")
    d = docx.Document()
    d.core_properties.author = "Sarah Johnson"
    d.sections[0].header.paragraphs[0].text = "Prepared for Raj Patel"
    p = d.add_paragraph("Customer: ")
    p.add_run("Sar").bold = True                  # a name split over two runs
    p.add_run("ah Johnson, email sarah.j@example.com & phone (415) 555-0198.")
    t = d.add_table(rows=1, cols=2)
    t.cell(0, 0).text = "SSN"
    t.cell(0, 1).text = "SSN 123-45-6789"
    d.add_paragraph("Nothing personal here.")
    d.save(path)
    # A tracked deletion still holds text inside the file.
    z = zipfile.ZipFile(path)
    items = {n: z.read(n) for n in z.namelist()}
    z.close()
    doc = items["word/document.xml"].decode()
    doc = doc.replace("<w:p><w:r><w:t>Nothing personal here.</w:t></w:r></w:p>",
                      '<w:p><w:del w:id="9" w:author="x" w:date="2026-01-01T00:00:00Z"><w:r><w:delText>Raj Patel'
                      '</w:delText></w:r></w:del><w:r><w:t>Nothing personal here.</w:t></w:r></w:p>')
    assert "delText" in doc
    items["word/document.xml"] = doc.encode()
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
        for n, b in items.items():
            z.writestr(n, b)


def test_docx(tmp_path):
    src = tmp_path / "letter.docx"
    make_docx(src)
    rep = files.redact_file(src)
    out = tmp_path / "letter.redacted.docx"
    assert rep.output == str(out) and out.exists()
    xml = all_xml(out)
    for secret in ("Johnson", "Raj Patel", "sarah.j@example.com", "555-0198", "123-45-6789"):
        assert secret not in xml, secret
    assert "Nothing personal here." in xml and "&amp;" in xml
    assert rep.found["PERSON"] == 3 and rep.found["EMAIL"] == 1 and rep.found["SSN"] == 1
    import docx
    d = docx.Document(str(out))                     # still opens
    text = "\n".join(p.text for p in d.paragraphs)
    assert "Customer: [PERSON], email [EMAIL] & phone [PHONE]." in text
    assert d.paragraphs[0].runs[1].bold              # formatting kept
    assert d.sections[0].header.paragraphs[0].text == "Prepared for [PERSON]"
    assert d.core_properties.author in ("", None)
    assert src.read_bytes() != out.read_bytes()      # original untouched, copy written


def test_docx_mask_and_token(tmp_path):
    src = tmp_path / "a.docx"
    make_docx(src)
    rep = files.redact_file(src, tmp_path / "m.docx", mode="mask")
    import docx
    assert "Customer: █████████████, email" in docx.Document(str(tmp_path / "m.docx")).paragraphs[0].text
    rep = files.redact_file(src, tmp_path / "t.docx", mode="token")
    assert rep.key and "Sarah Johnson" in rep.key.values()
    assert "Sarah Johnson" not in json.dumps(rep.as_dict())   # reports never hold values


# ---------------------------------------------------------------- Excel
def test_xlsx(tmp_path):
    openpyxl = pytest.importorskip("openpyxl")
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.append(["name", "email", "balance"])
    ws.append(["Sarah Johnson", "sarah@example.com", 1200])
    ws.append(["Raj Patel", "raj@example.org", 50])
    src = tmp_path / "people.xlsx"
    wb.save(src)
    rep = files.redact_file(src)
    wb2 = openpyxl.load_workbook(rep.output)
    rows = list(wb2.active.values)
    assert rows[0] == ("name", "email", "balance")
    assert rows[1] == ("[PERSON]", "[EMAIL]", 1200)
    assert rows[2][0] == "[PERSON]"
    assert "sarah@example.com" not in all_xml(rep.output)


def test_xlsx_numbers(tmp_path):
    openpyxl = pytest.importorskip("openpyxl")
    import datetime
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.append(["name", "Phone", "SSN", "Date of birth", "Order total", "Account number", "Amount"])
    ws.append(["Sarah Johnson", 4155550198, 78051120, datetime.date(1985, 3, 14), 2024010112, 12345678, 1200])
    ws.append(["Raj Patel", 2125550199, 219099999, datetime.date(1990, 7, 2), 1500, 87654321, 50])
    ws["C2"].number_format = "000-00-0000"
    ws["B3"].number_format = "[<=9999999]###-####;(###) ###-####"
    ws["E3"] = "=E2*2"
    side = wb.create_sheet("Contact")
    side["A1"], side["B1"] = "Mobile", 4155550123
    src = tmp_path / "people.xlsx"
    wb.save(src)
    rep = files.redact_file(src)
    rows = list(openpyxl.load_workbook(rep.output)["Sheet"].values)
    assert rows[1] == ("[PERSON]", "[PHONE]", "[SSN]", "[DATE_OF_BIRTH]", 2024010112, "[ACCOUNT]", 1200)
    assert rows[2] == ("[PERSON]", "[PHONE]", "[SSN]", "[DATE_OF_BIRTH]", "=E2*2", "[ACCOUNT]", 50)
    assert list(openpyxl.load_workbook(rep.output)["Contact"].values) == [("Mobile", "[PHONE]")]
    assert rep.found == {"PERSON": 2, "PHONE": 3, "SSN": 2, "DATE_OF_BIRTH": 2, "ACCOUNT": 2}
    assert any("number cells" in n for n in rep.notes)
    xml = all_xml(rep.output)
    assert "4155550198" not in xml and "78051120" not in xml and ">31120<" not in xml   # 1985-03-14 is serial 31120
    # The shown form is what a fake keeps: the SSN's dashes and leading zero came back.
    rep2 = files.redact_file(src, tmp_path / "fake.xlsx", mode="fake")
    fake = list(openpyxl.load_workbook(rep2.output)["Sheet"].values)
    assert re.fullmatch(r"\d{3}-\d{2}-\d{4}", fake[1][2]) and fake[1][2] != "078-05-1120"
    assert re.fullmatch(r"\(\d{3}\) \d{3}-\d{4}", fake[2][1])


# ---------------------------------------------------------------- PowerPoint
def test_pptx(tmp_path):
    pptx = pytest.importorskip("pptx")
    prs = pptx.Presentation()
    s = prs.slides.add_slide(prs.slide_layouts[1])
    s.shapes.title.text = "Account review: Raj Patel"
    s.shapes.placeholders[1].text = "Contact sarah@example.com"
    s.notes_slide.notes_text_frame.text = "Sarah Johnson asked for a refund"
    src = tmp_path / "deck.pptx"
    prs.save(src)
    rep = files.redact_file(src)
    xml = all_xml(rep.output)
    assert "Raj Patel" not in xml and "sarah@example.com" not in xml and "Sarah Johnson" not in xml
    p2 = pptx.Presentation(rep.output)
    assert p2.slides[0].shapes.title.text == "Account review: [PERSON]"
    assert p2.slides[0].notes_slide.notes_text_frame.text == "[PERSON] asked for a refund"


# ---------------------------------------------------------------- PDF
def make_pdf(path):
    canvas = pytest.importorskip("reportlab.pdfgen.canvas")
    c = canvas.Canvas(str(path))
    c.drawString(72, 720, "Patient: Sarah Johnson")
    c.drawString(72, 700, "Email: sarah@example.com  SSN 123-45-6789")
    c.drawString(72, 680, "Visit notes are fine to share.")
    c.showPage()
    c.drawString(72, 720, "Page two mentions Raj Patel.")
    c.save()


def test_pdf(tmp_path):
    pytest.importorskip("pypdfium2")
    pypdf = pytest.importorskip("pypdf")
    src = tmp_path / "chart.pdf"
    make_pdf(src)
    rep = files.redact_file(src)
    assert rep.pages == 2 and rep.pages_without_text == 0
    assert rep.found == {"PERSON": 2, "EMAIL": 1, "SSN": 1}
    reader = pypdf.PdfReader(rep.output)
    assert len(reader.pages) == 2
    text = "".join(p.extract_text() or "" for p in reader.pages)
    assert "Sarah" not in text and "sarah@" not in text and "6789" not in text   # no hidden text left
    # The boxes land on the words: the name's spot is black, the clean line is not.
    import pypdfium2 as pdfium
    img = pdfium.PdfDocument(rep.output)[0].render(scale=1).to_pil().convert("L")
    h = img.size[1]
    def dark(x0, x1, y_pdf):
        y = int(h - y_pdf - 3)
        return sum(1 for x in range(x0, x1) if img.getpixel((x, y)) < 60) / (x1 - x0)
    assert dark(120, 180, 720) > 0.9               # "Sarah Johnson" blacked out
    assert dark(72, 200, 680) < 0.3                # "Visit notes ..." still readable


def test_pdf_form_fields_are_checked(tmp_path):
    pytest.importorskip("pypdfium2")
    pypdf = pytest.importorskip("pypdf")
    canvas = pytest.importorskip("reportlab.pdfgen.canvas")
    src = tmp_path / "form.pdf"
    c = canvas.Canvas(str(src))
    c.drawString(72, 720, "Name:")
    c.acroForm.textfield(name="name", value="Raj Patel", x=120, y=712, width=200, height=20, borderWidth=0)
    c.save()
    rep = files.redact_file(src)
    assert rep.found.get("PERSON") == 1
    assert any("form fields" in n for n in rep.notes)
    reader = pypdf.PdfReader(rep.output)
    assert "Raj" not in (reader.pages[0].extract_text() or "") and not reader.get_fields()


def test_pdf_without_text_is_reported(tmp_path):
    PIL = pytest.importorskip("PIL.Image")
    pytest.importorskip("pypdfium2")
    src = tmp_path / "scan.pdf"
    PIL.new("RGB", (200, 200), "white").save(src, "PDF")
    rep = files.redact_file(src, ocr=False)
    assert rep.pages == 1 and rep.pages_without_text == 1 and rep.pages_ocr == 0
    assert any("no text layer" in n and "not checked" in n for n in rep.notes)


def make_scan(path, lines):
    """A scanned page: one picture of text, no text layer."""
    from PIL import Image, ImageDraw, ImageFont
    img = Image.new("RGB", (1275, 1650), "white")
    d = ImageDraw.Draw(img)
    try:
        font = ImageFont.truetype("DejaVuSans.ttf", 30)
    except OSError:
        font = ImageFont.load_default(size=30)
    for i, line in enumerate(lines):
        d.text((90, 150 + i * 90), line, font=font, fill="black")
    img.save(path, "PDF", resolution=150)


def test_scanned_pdf_is_read_with_ocr(tmp_path):
    pytest.importorskip("pypdfium2")
    pytest.importorskip("rapidocr")
    import pypdfium2 as pdfium
    src = tmp_path / "scan.pdf"
    make_scan(src, ["Patient: Sarah Johnson", "Email: sarah@example.com", "SSN 219-09-9999",
                    "Visit notes are fine to share."])
    rep = files.redact_file(src)
    assert rep.pages_ocr == 1 and rep.pages_without_text == 0
    assert rep.found.get("EMAIL") == 1 and rep.found.get("SSN") == 1 and rep.found.get("PERSON") == 1
    assert any("OCR" in n for n in rep.notes)
    img = pdfium.PdfDocument(rep.output)[0].render(scale=150 / 72).to_pil().convert("L")

    def dark(x0, x1, y):
        return sum(1 for x in range(x0, x1) if img.getpixel((x, y)) < 60) / (x1 - x0)
    assert dark(250, 420, 170) > 0.9      # "Sarah Johnson"
    assert dark(220, 420, 260) > 0.9      # the email
    assert dark(160, 330, 350) > 0.9      # the SSN
    assert dark(90, 400, 440) < 0.3       # the clean line stays readable
    # OCR off: the page is reported, not passed as clean.
    rep2 = files.redact_file(src, tmp_path / "off.pdf", ocr=False)
    assert rep2.pages_without_text == 1 and rep2.total == 0


# ---------------------------------------------------------------- text and the command line
def test_text_and_cli(tmp_path, capsys):
    src = tmp_path / "notes.txt"
    src.write_text("Ask Raj Patel, SSN 123-45-6789.\n", encoding="utf-8")
    make_docx(tmp_path / "b.docx")
    outdir = tmp_path / "safe"
    with pytest.raises(SystemExit) as e:
        cli_main(["redact", str(src), str(tmp_path / "b.docx"), "-o", str(outdir), "--report", str(tmp_path / "r.json")])
    assert e.value.code == 0
    assert (outdir / "notes.redacted.txt").read_text(encoding="utf-8") == "Ask [PERSON], SSN [SSN].\n"
    assert (outdir / "b.redacted.docx").exists()
    rep = json.loads((tmp_path / "r.json").read_text())
    assert [f["total"] for f in rep["files"]] == [2, 6]
    assert "Raj" not in (tmp_path / "r.json").read_text()


def test_refuses_unknown_and_same_path(tmp_path):
    p = tmp_path / "x.exe"
    p.write_bytes(b"MZ")
    with pytest.raises(files.UnsupportedFile):
        files.redact_file(p)
    t = tmp_path / "a.txt"
    t.write_text("hi")
    with pytest.raises(ValueError):
        files.redact_file(t, t)
