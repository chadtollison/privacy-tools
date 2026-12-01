"""Keep the installable app in step with the site.

    python scripts/build_app.py          # rewrite sw.js's file list and every page's app tags
    python scripts/build_app.py --check  # fail if either is out of date (CI)

sw.js saves the SHELL list on install, so every page and every file the tools
load from this site opens with no connection. Every page links the manifest and
loads app.js (which registers sw.js) between <!-- app:start --> and <!-- app:end -->.
"""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from build_nav import PAGES  # noqa: E402

TOOL_DIRS = ["ai-chat", "data-map", "de-identify", "fake-data", "fake-data/related", "image-redact", "leak-scanner",
             "log-scrubber", "paste-guard", "prompt-shield"]
APP_VERSION = "1"


def shell() -> list[str]:
    files = {"./" if p == "index.html" else p[: -len("index.html")] for p in PAGES}
    files |= {f.name for f in ROOT.glob("*.js") if f.name != "sw.js"} | {f.name for f in ROOT.glob("*.css")}
    for d in TOOL_DIRS:
        for f in (ROOT / d).iterdir():
            if f.suffix in {".js", ".css", ".json"}:
                files.add(f"{d}/{f.name}")
        if (ROOT / d / "samples").is_dir() and d != "fake-data":
            files |= {f"{d}/samples/{f.name}" for f in (ROOT / d / "samples").iterdir() if f.is_file()}
    files |= {f"images/app/{f.name}" for f in (ROOT / "images/app").glob("*.png")}
    # Loaded by a page from outside its folder: Paste Guard's demo runs the
    # extension's own code, and Redact me reads the benchmark numbers.
    files |= {"images/favicon.svg", "manifest.webmanifest", "extension/content.js", "extension/detector.js", "benchmarks/compare.json"}
    return sorted(files, key=lambda f: (f != "./", f))


def head(page: str) -> str:
    up = "../" * page.count("/")
    return ("<!-- app:start -->\n"
            f'  <link rel="manifest" href="{up}manifest.webmanifest">\n'
            f'  <link rel="apple-touch-icon" href="{up}images/app/apple-touch-icon.png">\n'
            '  <meta name="apple-mobile-web-app-title" content="Privacy tools">\n'
            f'  <script src="{up}app.js?v={APP_VERSION}" defer></script>\n'
            "  <!-- app:end -->")


def main(check: bool) -> int:
    stale = []
    sw = ROOT / "sw.js"
    text = sw.read_text()
    listed = "\n".join(f"  '{f}'," for f in shell())
    new = re.sub(r"(// app:shell:start\nconst SHELL = \[\n).*?(\n\];\n// app:shell:end)", lambda m: m[1] + listed + m[2], text, flags=re.S)
    if new != text:
        stale.append("sw.js")
        if not check:
            sw.write_text(new)
    for page in PAGES:
        f = ROOT / page
        html = f.read_text()
        if "<!-- app:start -->" in html:
            new = re.sub(r"<!-- app:start -->.*?<!-- app:end -->", lambda _: head(page), html, count=1, flags=re.S)
        else:
            new = html.replace("</head>", f"  {head(page)}\n</head>", 1)
        if new != html:
            stale.append(page)
            if not check:
                f.write_text(new)
    if check and stale:
        print("Out of date (run python scripts/build_app.py):", ", ".join(stale))
        return 1
    for s in stale:
        print("updated", s)
    return 0


if __name__ == "__main__":
    sys.exit(main("--check" in sys.argv))
