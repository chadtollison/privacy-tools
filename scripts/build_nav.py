"""Write the same tool list into the header of every page.

    python scripts/build_nav.py

Edit TOOLS to add or rename a tool, run this, and commit the pages.
tests/nav.test.mjs fails if a page's header is out of date.
"""
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TOOLS = [  # (folder, name)
    ("pii", "Redact me"),
    ("prompt-shield", "Prompt Shield"),
    ("log-scrubber", "Log Scrubber"),
    ("leak-scanner", "Leak Scanner"),
    ("data-map", "Data Map"),
    ("fake-data", "Fake Data"),
    ("paste-guard", "Paste Guard"),
    ("ai-chat", "AI Chat"),
    ("image-redact", "Image Redactor"),
    ("de-identify", "De-Identifier"),
]
PAGES = ["index.html", "scrubpii/index.html", "how-it-works/index.html"] + [f"{t}/index.html" for t, _ in TOOLS] + ["fake-data/related/index.html"]


def header(page: str) -> str:
    depth = page.count("/")
    up = "../" * depth
    here = page.split("/")[0] if depth else ""
    current = ' aria-current="page"'
    links = "".join(f'<a href="{up}{t}/"{current if t == here else ""}>{name}</a>' for t, name in TOOLS)
    end = ('<a class="pt-end" href="https://chadtollison.github.io/">Portfolio ↗</a>' if not depth
           else f'<a class="pt-end" href="{up}">All tools</a>')
    home = up or "./"
    return (f'<header>\n    <a class="logo name-logo" href="{home}" aria-label="Privacy tools home">Privacy tools<span>.</span></a>\n'
            f'    <div class="pt-nav" aria-label="Tools">{links}</div>\n    {end}\n  </header>')


def main() -> None:
    for page in PAGES:
        f = ROOT / page
        html = f.read_text()
        new, n = re.subn(r"<header>.*?</header>", lambda _: header(page), html, count=1, flags=re.S)
        assert n == 1, page
        if new != html:
            f.write_text(new)
            print("updated", page)


if __name__ == "__main__":
    main()
