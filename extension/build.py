"""Build the Paste Guard extension: bundles the site's detection rules into a
plain script (extensions can't load code from a CDN) and zips it for download.

    python extension/build.py      -> extension/detector.js, paste-guard/paste-guard.zip
"""
import re
import zipfile
from pathlib import Path

here = Path(__file__).parent
root = here.parent


def strip_module(src: str) -> str:
    src = re.sub(r"^import .*?;\n", "", src, flags=re.M)
    src = re.sub(r"^env\..*\n", "", src, flags=re.M)
    src = re.sub(r"^const TF_\w+ = .*\n", "", src, flags=re.M)
    src = re.sub(r"^export (class|function|const|async function) ", r"\1 ", src, flags=re.M)
    src = re.sub(r"^export \{[^}]*\};\n", "", src, flags=re.M)
    return src


rules = strip_module((root / "english-rules.js").read_text())
names = strip_module((root / "names.js").read_text())
engine = strip_module((root / "engine.js").read_text())
# Only the rules half of the engine is used; the model parts are never called.
bundle = f"""// Built by extension/build.py from engine.js, names.js and english-rules.js. Do not edit.
// Rules-only PII detection: names, emails, phones, street addresses, SSNs, cards (Luhn),
// IBANs (checksum), IP addresses, ID numbers, API keys and personal dates. No network access, no model.
(() => {{
{names}
{rules}
{engine}
globalThis.PasteGuard = {{ detectRules, apply, typeInfo }};
}})();
"""
(here / "detector.js").write_text(bundle)

files = ["manifest.json", "detector.js", "content.js", "popup.html", "popup.js",
         "icons/icon16.png", "icons/icon32.png", "icons/icon48.png", "icons/icon128.png"]
out = root / "paste-guard" / "paste-guard.zip"
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
    for f in files:
        z.write(here / f, f)
print("wrote", out, out.stat().st_size, "bytes")
