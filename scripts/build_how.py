"""Write the benchmark table on how-it-works/index.html from benchmarks/compare.json.

    python scripts/build_how.py          # rewrite the table
    python scripts/build_how.py --check  # fail if the page doesn't match the results

The numbers on the page are never typed by hand: they come from the committed
benchmark run, and CI fails if the two disagree.
"""
import html
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PAGE = ROOT / "how-it-works" / "index.html"
RESULTS = ROOT / "benchmarks" / "compare.json"
SYSTEM = "scrubpii"


def table(report: dict) -> str:
    meta = report["meta"]
    rows = []
    for ds, systems in report["results"].items():
        r = systems[SYSTEM]
        fh = r["fully_hidden"]
        rows.append(
            f'<tr><td>{html.escape(ds)}</td><td class="n">{r["items"]:,}</td>'
            f'<td class="bar"><span class="meter"><i style="width:{fh * 100:.1f}%"></i></span></td>'
            f'<td class="n"><b>{fh:.1%}</b></td><td class="n">{r["char_precision"]:.1%}</td>'
            f'<td class="n">{r["exposed_chars"]:,} ({r["exposed_share"]:.1%})</td></tr>')
    return ('<div class="table-wrap bench"><table class="how-table">\n'
            '        <thead><tr><th>Test set</th><th class="n">Items</th><th>Fully hidden</th><th class="n"></th>'
            '<th class="n">Char precision</th><th class="n">Characters left showing</th></tr></thead>\n'
            '        <tbody>\n          ' + "\n          ".join(rows) + '\n        </tbody>\n      </table></div>\n'
            f'      <p class="bench-meta">The scrubpii package with pii-distilbert-v5 (8-bit ONNX), '
            f'up to {meta["rows"]:,} texts per set (half that for the four non-English sets), run on {meta["date"]} '
            f'at commit <code>{html.escape(meta["commit"])}</code>. Generated from <code>benchmarks/compare.json</code>.</p>')


def render(page: str, report: dict) -> str:
    new, n = re.subn(r"(<!-- bench:start -->).*?(\s*<!-- bench:end -->)",
                     lambda m: m.group(1) + "\n      " + table(report) + m.group(2), page, count=1, flags=re.S)
    if n != 1:
        raise SystemExit("how-it-works/index.html has no <!-- bench:start --> ... <!-- bench:end --> block")
    return new


def main(argv) -> int:
    report = json.loads(RESULTS.read_text())
    page = PAGE.read_text()
    new = render(page, report)
    if "--check" in argv:
        if new != page:
            print("how-it-works/index.html is out of date: run python scripts/build_how.py", file=sys.stderr)
            return 1
        print("how-it-works benchmark table matches benchmarks/compare.json")
        return 0
    if new != page:
        PAGE.write_text(new)
        print("updated how-it-works/index.html")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
