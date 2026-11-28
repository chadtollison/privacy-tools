# Privacy tools

Free, open-source tools that find and hide personal data. Live at **https://chadtollison.github.io/privacy-tools/**.

| Tool | What it is |
| --- | --- |
| [Redact me](https://chadtollison.github.io/privacy-tools/pii/) (`pii/`) | Live demo. Paste text, a PDF or a CSV and the model hides the personal data, entirely in your browser. |
| [scrubpii](https://chadtollison.github.io/privacy-tools/scrubpii/) (`scrubpii/`) | Docs for the `scrubpii` Python package (`pip install scrubpii`). |

## How it's hosted
Plain static files served free by GitHub Pages from the `main` branch root. No build step and no server.
The demo runs the model in the visitor's browser with [transformers.js](https://huggingface.co/docs/transformers.js).
`models/pii-distilbert-v5/` is an 8-bit ONNX copy of [ChadTollison/pii-distilbert-v5](https://huggingface.co/ChadTollison/pii-distilbert-v5).

## Layout
- `index.html` home page listing the tools
- `pii/`, `redact.js`, `redact.css`, `english-rules.js` the live demo
- `scrubpii/` package docs; the package source lives in [chadtollison.github.io/scrubpii](https://github.com/chadtollison/chadtollison.github.io/tree/main/scrubpii)
- `benchmarks/` benchmark results on public datasets (strict coverage scores, with Presidio and spaCy run on the same texts)
- `styles.css` shared styles

To add a tool, give it its own folder and a card on `index.html`.
