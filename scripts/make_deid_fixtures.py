"""Writes tests/fixtures/deid/from-python.*: a file de-identified by scrubpii and its key,
which tests/deid.test.mjs opens with the web page's code.   python scripts/make_deid_fixtures.py"""
from pathlib import Path

from scrubpii import deid

DIR = Path(__file__).resolve().parents[1] / "tests" / "fixtures" / "deid"
out, payload, _ = deid.deidentify_bytes("from-python.txt", (DIR / "original.txt").read_bytes(), fast=True)
(DIR / "from-python.deidentified.txt").write_bytes(out)
(DIR / "from-python.key.json").write_text(deid.lock_key(payload, "fixture passphrase"), encoding="utf-8")
print(f"from-python: {len(payload['entries'])} values")

# A batch in health mode, the other way round: from-python-batch/ (checked by tests/deid-next.test.mjs).
import re  # noqa: E402

import scrubpii as cp  # noqa: E402

NAMES = ["Maria Lopez", "Tom Baker"]


class _Names:
    def __call__(self, x, batch_size=None):
        one = lambda t: [{"entity_group": "PERSON", "start": m.start(), "end": m.end(), "score": 0.99}
                         for n in NAMES for m in re.finditer(re.escape(n), t)]
        return [one(t) for t in x] if isinstance(x, list) else one(x)


cp._get_pipeline = lambda model: _Names()
files = [(n, (DIR / n).read_bytes()) for n in ("health.csv", "letter.txt")]
outs, payload, _, _ = deid.deidentify_batch(files, health={"dates": "shift"}, now=2026)
(DIR / "from-python-batch").mkdir(exist_ok=True)
for name, data in outs:
    (DIR / "from-python-batch" / name).write_bytes(data)
(DIR / "from-python-batch.key.json").write_text(deid.lock_key(payload, "fixture passphrase"), encoding="utf-8")
print(f"from-python-batch: {len(outs)} files, {len(payload['entries'])} values")
