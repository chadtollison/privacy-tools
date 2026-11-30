"""Tests for the log filter, the scanner and the LLM privacy proxy."""
import io
import json
import logging
import sys
import threading
import types
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import pytest

import scrubpii
from scrubpii import ScrubFilter, find, redact, scrub_logs
from scrubpii.proxy import Scrubber, StreamRestorer, serve
from scrubpii.scan import report_html, report_markdown, scan
from scrubpii.scan import main as scan_main

SECRET = "Email jo@acme.com, card 4111 1111 1111 1111, SSN 123-45-6789, key sk_live_abcdefghijklmnop1234"


# ---------------------------------------------------------------- fast mode
def test_fast_finds_hard_identifiers_without_model():
    types_ = [e.type for e in find(SECRET, fast=True)]
    assert types_ == ["EMAIL", "CREDIT_CARD", "SSN", "API_KEY"]
    assert redact("call 662-634-1142", fast=True) == "call [PHONE]"


# ---------------------------------------------------------------- logs
def _logger(name):
    lg = logging.getLogger(name)
    lg.handlers.clear()
    lg.propagate = False
    buf = io.StringIO()
    h = logging.StreamHandler(buf)
    h.setFormatter(logging.Formatter("%(levelname)s %(message)s"))
    lg.addHandler(h)
    lg.setLevel(logging.INFO)
    return lg, buf


def test_log_filter_scrubs_message_and_args():
    lg, buf = _logger("t.args")
    scrub_logs(lg)
    lg.info("signup %s card %s", "jo@acme.com", "4111 1111 1111 1111")
    assert buf.getvalue().strip() == "INFO signup [EMAIL] card [CREDIT_CARD]"


def test_log_filter_scrubs_tracebacks_and_child_loggers():
    lg, buf = _logger("t.tb")
    scrub_logs(lg, mode="mask")
    child = logging.getLogger("t.tb.child")
    child.propagate = True
    try:
        raise ValueError("bad SSN 123-45-6789")
    except ValueError:
        child.exception("failed for jo@acme.com")
    out = buf.getvalue()
    assert "123-45-6789" not in out and "jo@acme.com" not in out
    assert "Traceback" in out and "█" in out


def test_log_filter_added_once():
    lg, _ = _logger("t.once")
    scrub_logs(lg)
    scrub_logs(lg)
    assert sum(isinstance(f, ScrubFilter) for f in lg.handlers[0].filters) == 1


def test_log_filter_model_mode_hides_names():
    lg, buf = _logger("t.model")
    scrub_logs(lg, fast=False)
    lg.info("Refund approved for Sarah Johnson")
    assert "Sarah Johnson" not in buf.getvalue()


# ---------------------------------------------------------------- scan
def _tree(tmp_path):
    (tmp_path / "exports").mkdir()
    (tmp_path / "exports" / "customers.csv").write_text("name,email\nAnn,ann@example.org\nBo,bo@example.org\n")
    (tmp_path / "app.log").write_text("ok\nok\npayment card 4111 1111 1111 1111 declined\n")
    (tmp_path / "clean.txt").write_text("nothing to see here\n")
    (tmp_path / "image.png").write_bytes(b"\x89PNG\x00\x00")
    (tmp_path / "blob.dat").write_bytes(b"\x00\x01binary jo@acme.com")
    (tmp_path / ".git").mkdir()
    (tmp_path / ".git" / "config").write_text("email = dev@acme.com")
    return tmp_path


def test_scan_folder(tmp_path):
    rep = scan([str(_tree(tmp_path))], fast=True)
    by = {f["path"].split("/")[-1]: f for f in rep["files"]}
    assert set(by) == {"customers.csv", "app.log", "clean.txt"}        # no binaries, no .git
    assert by["customers.csv"]["counts"] == {"EMAIL": 2} and by["customers.csv"]["risk"] == "low"
    assert by["app.log"]["risk"] == "high" and by["app.log"]["samples"][0]["line"] == 3
    assert rep["total"] == 3 and rep["files_with_pii"] == 2
    assert rep["files"][0]["path"].endswith("app.log")                 # riskiest first
    dumped = json.dumps(rep) + report_html(rep) + report_markdown(rep)
    assert "ann@example.org" not in dumped and "4111 1111 1111 1111" not in dumped


def test_scan_include_exclude_and_cli_fail(tmp_path, capsys):
    root = str(_tree(tmp_path))
    rep = scan([root], fast=True, include=["*.csv"])
    assert [f["path"].split("/")[-1] for f in rep["files"]] == ["customers.csv"]
    report = tmp_path / "r.html"
    assert scan_main([root, "--fast", "--fail", "--report", str(report)]) == 1
    assert "PII scan report" in report.read_text()
    assert scan_main([root, "--fast", "--fail-on", "SSN"]) == 0
    assert scan_main([root, "--fast", "--fail-on", "CREDIT_CARD"]) == 1
    assert "item(s) of personal data" in capsys.readouterr().out


def test_scan_says_when_it_could_not_check(tmp_path, capsys):
    # "Checked and nothing found" must never look like "couldn't check".
    missing = str(tmp_path / "nope")
    rep = scan([missing], fast=True)
    assert rep["errors"] and rep["errors"][0]["target"] == missing and rep["complete"] is False
    assert scan_main([missing, "--fast", "--fail"]) == 2
    assert scan_main([missing, "--fast"]) == 2
    assert "couldn't scan" in capsys.readouterr().err

    big = tmp_path / "big"
    big.mkdir()
    (big / "a.txt").write_text("nothing personal here " * 100)
    rep = scan([str(big)], fast=True, max_bytes=10)
    assert rep["files_scanned"] == 0 and rep["files_skipped"] == 1 and rep["complete"] is False
    assert "incomplete" in report_markdown(rep) and "incomplete" in report_html(rep)
    assert scan_main([str(big), "--fast", "--fail", "--max-bytes", "10"]) == 2
    assert scan_main([str(big), "--fast", "--fail", "--max-bytes", "10", "--allow-skipped"]) == 2   # still nothing checked
    (big / "b.txt").write_text("all clear")
    assert scan_main([str(big), "--fast", "--fail", "--max-bytes", "100"]) == 2                     # one file not checked
    assert scan_main([str(big), "--fast", "--fail", "--max-bytes", "100", "--allow-skipped"]) == 0
    assert scan_main([str(big), "--fast", "--fail"]) == 0                                           # everything checked, clean

    empty = tmp_path / "empty"
    empty.mkdir()
    assert scan_main([str(empty), "--fast", "--fail"]) == 2
    assert "no text files were checked" in capsys.readouterr().err


def test_scan_s3_and_gcs(monkeypatch):
    objects = {"logs/a.txt": b"reach me at jo@acme.com", "logs/b.bin": b"\x00\x00", "logs/": b""}

    class Body:
        def __init__(self, b): self.b = b
        def read(self): return self.b

    class S3:
        def get_paginator(self, _):
            return types.SimpleNamespace(paginate=lambda **kw: [{"Contents": [{"Key": k, "Size": len(v)} for k, v in objects.items()]}])
        def get_object(self, Bucket, Key): return {"Body": Body(objects[Key])}

    monkeypatch.setitem(sys.modules, "boto3", types.SimpleNamespace(client=lambda name: S3()))

    class Blob:
        def __init__(self, name, data): self.name, self.size, self.data = name, len(data), data
        def download_as_bytes(self): return self.data

    storage = types.SimpleNamespace(Client=lambda: types.SimpleNamespace(
        list_blobs=lambda bucket, prefix=None: [Blob("x/ssn.txt", b"SSN 123-45-6789")]))
    google = types.ModuleType("google"); cloud = types.ModuleType("google.cloud"); cloud.storage = storage
    google.cloud = cloud
    monkeypatch.setitem(sys.modules, "google", google)
    monkeypatch.setitem(sys.modules, "google.cloud", cloud)
    monkeypatch.setitem(sys.modules, "google.cloud.storage", storage)

    rep = scan(["s3://bkt/logs/", "gs://g/x"], fast=True)
    paths = {f["path"]: f for f in rep["files"]}
    assert paths["s3://bkt/logs/a.txt"]["counts"] == {"EMAIL": 1}
    assert paths["gs://g/x/ssn.txt"]["counts"] == {"SSN": 1}
    assert "s3://bkt/logs/b.bin" not in paths


# ---------------------------------------------------------------- proxy
def test_scrubber_walks_openai_and_anthropic_shapes():
    s = Scrubber(fast=True)
    body = {"model": "gpt-x", "messages": [{"role": "user", "content": "mail jo@acme.com"},
                                           {"role": "user", "content": [{"type": "text", "text": "again jo@acme.com"}]}],
            "system": "card 4111 1111 1111 1111"}
    out = s.scrub(body)
    assert out["model"] == "gpt-x" and out["messages"][0]["role"] == "user"
    assert out["messages"][0]["content"] == "mail <EMAIL_1>"
    assert out["messages"][1]["content"][0]["text"] == "again <EMAIL_1>"   # same value, same token
    assert out["system"] == "card <CREDIT_CARD_1>"
    assert s.restore({"x": ["Dear <EMAIL_1>"]}) == {"x": ["Dear jo@acme.com"]}


def test_stream_restorer_handles_split_tokens():
    s = Scrubber(fast=True)
    s.scrub_text("write to jo@acme.com")
    sr = StreamRestorer(s)
    chunks = ["Hi <EM", "AIL_", "1>, thanks", " <"]
    lines = []
    for c in chunks:
        lines += sr.event(json.dumps({"choices": [{"index": 0, "delta": {"content": c}, "finish_reason": None}]}))
    lines += sr.event(json.dumps({"choices": [{"index": 0, "delta": {}, "finish_reason": "stop"}]}))
    lines += sr.event("[DONE]")
    text = "".join(json.loads(l[6:])["choices"][0]["delta"].get("content", "") for l in lines if l != "data: [DONE]")
    assert text == "Hi jo@acme.com, thanks <"
    assert lines[-1] == "data: [DONE]"


class _Upstream(BaseHTTPRequestHandler):
    seen = []

    def log_message(self, *a): pass

    raw = []

    def do_POST(self):
        data = self.rfile.read(int(self.headers.get("Content-Length") or 0))
        _Upstream.raw.append(data)                     # the exact bytes the provider got
        body = json.loads(data)
        _Upstream.seen.append((self.path, self.headers.get("Authorization"), body))
        prompt = body["messages"][-1]["content"]
        tok = prompt[prompt.index("<"):prompt.index(">") + 1] if isinstance(prompt, str) and "<" in prompt else "ok"
        if body.get("stream"):
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream")
            self.end_headers()
            for piece in ["Sure, ", tok[:4], tok[4:], " is noted."]:
                ev = {"type": "content_block_delta", "index": 0, "delta": {"type": "text_delta", "text": piece}}
                self.wfile.write(f"event: content_block_delta\ndata: {json.dumps(ev)}\n\n".encode())
            self.wfile.write(b'event: message_stop\ndata: {"type": "message_stop"}\n\n')
            return
        out = json.dumps({"choices": [{"message": {"role": "assistant", "content": f"I will email {tok}."}}]}).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(out)))
        self.end_headers()
        self.wfile.write(out)


@pytest.fixture
def proxy():
    up = ThreadingHTTPServer(("127.0.0.1", 0), _Upstream)
    threading.Thread(target=up.serve_forever, daemon=True).start()
    logs = []
    px = serve(f"http://127.0.0.1:{up.server_port}", port=0, fast=True, log=logs.append)
    threading.Thread(target=px.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{px.server_port}", logs
    px.shutdown(); up.shutdown()


def _post(url, body):
    req = urllib.request.Request(url, data=json.dumps(body).encode(), method="POST",
                                 headers={"Content-Type": "application/json", "Authorization": "Bearer sk-test"})
    return urllib.request.urlopen(req, timeout=10)


def test_proxy_round_trip(proxy):
    base, logs = proxy
    _Upstream.seen.clear()
    r = _post(base + "/v1/chat/completions", {"model": "m", "messages": [{"role": "user", "content": "Email jo@acme.com"}]})
    answer = json.loads(r.read())["choices"][0]["message"]["content"]
    path, auth, sent = _Upstream.seen[-1]
    assert path == "/v1/chat/completions" and auth == "Bearer sk-test"
    assert sent["messages"][0]["content"] == "Email <EMAIL_1>"           # the provider never sees it
    assert answer == "I will email jo@acme.com."                         # the app gets it back
    assert "jo@acme.com" not in " ".join(logs) and "EMAIL 1" in logs[-1]


def test_proxy_streaming(proxy):
    base, _ = proxy
    r = _post(base + "/v1/messages", {"model": "m", "stream": True, "messages": [{"role": "user", "content": "card 4111 1111 1111 1111"}]})
    raw = r.read().decode()
    text = "".join(json.loads(l[6:])["delta"]["text"] for l in raw.splitlines()
                   if l.startswith("data: ") and '"content_block_delta"' in l)
    assert text == "Sure, 4111 1111 1111 1111 is noted."
    assert "message_stop" in raw


# The tool-use request from the November 2026 review: the email and name sat
# inside a structured "input" whose own keys aren't prompt keys, and went out as is.
REVIEW_TOOL_USE = {"model": "m", "messages": [{"role": "assistant", "content": [{
    "type": "tool_use", "id": "toolu_test", "name": "lookup_customer",
    "input": {"email": "alice@example.org", "name": "Eleanor Whitcombe"}}]}]}


def _fake_find(names):
    """A stand-in detector that finds emails (rules) plus the given names, so tests
    of the walking don't need the model download."""
    import scrubpii as cp
    from scrubpii import proxy as px

    def find(text, *a, **k):
        ents = [e for e in cp.find(text, fast=True)]
        for n in names:
            i = text.find(n)
            if i >= 0 and not any(e.start < i + len(n) and e.end > i for e in ents):   # the rules may find it already
                ents.append(cp.Entity("PERSON", n, i, i + len(n), 1.0))
        return sorted(ents, key=lambda e: e.start)
    return px, find


def test_scrubber_scrubs_every_field_of_a_tool_input(monkeypatch):
    px, find = _fake_find(["Eleanor Whitcombe"])
    monkeypatch.setattr(px, "find", find)
    s = Scrubber(fast=True)
    out = s.scrub(REVIEW_TOOL_USE)
    sent = json.dumps(out)
    assert "alice@example.org" not in sent and "Eleanor Whitcombe" not in sent
    block = out["messages"][0]["content"][0]
    assert block["type"] == "tool_use" and block["id"] == "toolu_test" and block["name"] == "lookup_customer"
    assert block["input"] == {"email": "<EMAIL_1>", "name": "<PERSON_1>"}
    assert s.key == {"<EMAIL_1>": "alice@example.org", "<PERSON_1>": "Eleanor Whitcombe"}
    # OpenAI tool calls carry arguments as a JSON string: still valid JSON afterwards.
    call = {"tool_calls": [{"id": "call_1", "type": "function", "function": {
        "name": "lookup", "arguments": json.dumps({"customer": {"email": "bo@acme.com", "tags": ["vip"]}})}}]}
    args = json.loads(s.scrub(call)["tool_calls"][0]["function"]["arguments"])
    assert args == {"customer": {"email": "<EMAIL_2>", "tags": ["vip"]}}
    # Tool results going back in (Anthropic tool_result, Responses function_call_output).
    res = s.scrub({"messages": [{"role": "user", "content": [{"type": "tool_result", "tool_use_id": "toolu_test",
                                                              "content": [{"type": "text", "text": "alice@example.org"}]}]}],
                   "input": [{"type": "function_call_output", "call_id": "call_1", "output": "bo@acme.com"}]})
    assert "alice@example.org" not in json.dumps(res) and "bo@acme.com" not in json.dumps(res)
    assert res["messages"][0]["content"][0]["tool_use_id"] == "toolu_test" and res["input"][0]["call_id"] == "call_1"


def test_proxy_sends_no_tool_input_values(proxy):
    base, _ = proxy
    _Upstream.raw.clear()
    _post(base + "/v1/messages", REVIEW_TOOL_USE).read()
    assert len(_Upstream.raw) == 1
    out = _Upstream.raw[0]
    assert b"alice@example.org" not in out
    assert json.loads(out)["messages"][0]["content"][0]["input"]["email"] == "<EMAIL_1>"
    assert b'"id": "toolu_test"' in out and b'"name": "lookup_customer"' in out


def _raw_post(url, data, ctype="application/json", **headers):
    req = urllib.request.Request(url, data=data, method="POST", headers={"Content-Type": ctype, **headers})
    try:
        return urllib.request.urlopen(req, timeout=10)
    except urllib.error.HTTPError as e:
        return e


def test_proxy_refuses_what_it_cannot_scrub(proxy):
    base, logs = proxy
    _Upstream.raw.clear()
    bad = b'{"messages": [{"role": "user", "content": "mail alice@example.org"}'      # malformed JSON
    r = _raw_post(base + "/v1/messages", bad)
    assert r.status == 400 and "not sent" in json.loads(r.read())["error"]["message"]
    r = _raw_post(base + "/v1/messages", b"alice@example.org", ctype="text/plain")
    assert r.status == 415
    r = _raw_post(base + "/v1/messages", b"\x1f\x8b...", **{"Content-Encoding": "gzip"})
    assert r.status == 415
    assert _Upstream.raw == []                                   # zero upstream calls
    assert not any("alice@example.org" in line for line in logs)


def test_literal_placeholders_survive_a_round_trip():
    import scrubpii as cp
    s = Scrubber(fast=True)
    text = "Discuss <EMAIL_1> with alice@example.org."
    masked = s.scrub_text(text)
    assert "alice@example.org" not in masked and masked.count("<EMAIL_1>") == 1
    assert s.restore_text(masked) == text
    # A later message that types a token this conversation already gave out.
    later = "Is <EMAIL_2> the same as alice@example.org?"
    assert s.restore_text(s.scrub_text(later)) == later
    # Same for the package's own token mode and restore().
    m, key = cp._apply(text, cp.find(text, fast=True), "token")
    assert cp.restore(m, key) == text


def test_fakes_keep_format_stay_unique_and_follow_the_person():
    import scrubpii as cp
    f = cp._Fakes()
    E = lambda t, x: cp.Entity(t, x, 0, len(x), 1.0)
    person = f.get(E("PERSON", "Maria Lopez"))
    assert f.get(E("PERSON", "Maria")) == person.split()[0]
    first, last = person.lower().split()
    assert f.get(E("EMAIL", "mlopez@acme.com")) == f"{first[0]}{last}@example.com"
    card = f.get(E("CREDIT_CARD", "4111-1111-1111-1111"))
    assert len(card) == 19 and card.count("-") == 3 and card != "4111-1111-1111-1111"
    assert f.get(E("PHONE", "(415) 555-0198")).startswith("(")
    assert f.get(E("SSN", "123.45.6789")).count(".") == 2
    names = {f.get(E("PERSON", f"Person{i} Name{i}")) for i in range(300)}
    assert len(names) == 300


def test_scan_reads_office_documents(tmp_path):
    import zipfile
    from scrubpii import scan as sc
    with zipfile.ZipFile(tmp_path / "hr.docx", "w") as z:
        z.writestr("word/document.xml", "<w:document><w:body><w:p><w:r><w:t>SSN 123-45-6789</w:t></w:r></w:p>"
                   "<w:p><w:r><w:t>mail jo&amp;co@acme.io</w:t></w:r></w:p></w:body></w:document>")
    with zipfile.ZipFile(tmp_path / "c.xlsx", "w") as z:
        z.writestr("xl/sharedStrings.xml", "<sst><si><t>card 4111 1111 1111 1111</t></si></sst>")
        z.writestr("xl/worksheets/sheet1.xml", '<worksheet><sheetData><row><c t="s"><v>0</v></c></row></sheetData></worksheet>')
    (tmp_path / "locked.docx").write_bytes(b"\xd0\xcf\x11\xe0" + b"\0" * 100)
    rep = sc.scan([str(tmp_path)], fast=True)
    by = {f["path"].split("/")[-1]: f for f in rep["files"]}
    assert by["hr.docx"]["counts"].get("SSN") == 1
    assert by["c.xlsx"]["counts"].get("CREDIT_CARD") == 1
    assert "password-protected" in by["locked.docx"]["skipped"]
    assert rep["complete"] is False


def test_scan_reads_utf16_text(tmp_path):
    from scrubpii import scan as sc
    (tmp_path / "export.csv").write_bytes("name,ssn\nAnn,123-45-6789\n".encode("utf-16"))
    rep = sc.scan([str(tmp_path)], fast=True)
    assert rep["files"][0]["counts"].get("SSN") == 1
