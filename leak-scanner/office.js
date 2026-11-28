// Text out of documents people actually share: Word, Excel and PowerPoint files
// (and their OpenDocument cousins) are zips of XML, and PDFs go through pdf.js.
// Everything stays in the browser; pdf.js is loaded from cdnjs only when a PDF shows up.
import { readZip } from './zip.js?v=pt2';

export const DOC_RE = /\.(docx|docm|xlsx|xlsm|pptx|pptm|odt|ods|odp|pdf)$/i;

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unxml = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e] ?? m));

// XML to plain text: one line per paragraph, row or shared string, cells split by tabs.
function xmlText(xml) {
  return unxml(xml
    .replace(/<(w:tab|w:br|a:br|text:tab|text:line-break)\b[^>]*\/>/g, (m) => (/tab/.test(m) ? '\t' : '\n'))
    .replace(/<\/(w:p|a:p|text:p|text:h|si|row|table:table-row)>/g, '\n')
    .replace(/<\/(c|table:table-cell)>/g, '\t')
    .replace(/<[^>]+>/g, ''))
    .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n');
}

// Which parts of each format hold the words.
const PARTS = [
  /^word\/(document|header\d*|footer\d*|footnotes|endnotes|comments)\.xml$/,
  /^xl\/(sharedStrings|comments\d*)\.xml$|^xl\/worksheets\/sheet\d+\.xml$/,
  /^ppt\/(slides\/slide|notesSlides\/notesSlide|comments\/comment)\d*\.xml$/,
  /^(content|styles)\.xml$/,   // OpenDocument
];

async function officeText(bytes) {
  const entries = await readZip(new Blob([bytes]));
  const out = [];
  const num = (n) => +(n.match(/(\d+)\.xml$/)?.[1] ?? 0);
  const parts = entries.filter((e) => PARTS.some((re) => re.test(e.name))).sort((a, b) => a.name.localeCompare(b.name) || num(a.name) - num(b.name));
  if (!parts.length) throw new Error('no text parts found');
  for (const e of parts) {
    let xml = new TextDecoder().decode(await e.bytes());
    // Sheet cells that point at shared strings are already in sharedStrings.xml; keep the rest (numbers, inline text).
    if (/^xl\/worksheets\//.test(e.name)) xml = xml.replace(/<c\b[^>]*\bt="s"[^>]*>.*?<\/c>/g, '<c></c>');
    out.push(xmlText(xml));
  }
  return out.join('\n');
}

const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
let pdfReady;
function loadPdfJs() {
  pdfReady ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = PDFJS + 'pdf.min.js';
    s.onload = () => { window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js'; resolve(window.pdfjsLib); };
    s.onerror = () => { pdfReady = null; reject(new Error("the PDF reader couldn't load (offline?)")); };
    document.head.append(s);
  });
  return pdfReady;
}

async function pdfText(bytes) {
  const lib = await loadPdfJs();
  const pdf = await lib.getDocument({ data: bytes }).promise;
  const pages = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const { items } = await (await pdf.getPage(n)).getTextContent();
    pages.push(items.map((it) => it.str + (it.hasEOL ? '\n' : ' ')).join('').replace(/ +\n/g, '\n'));
  }
  const text = pages.join('\n\f\n');
  if (!text.replace(/\s/g, '')) throw new Error('no text layer (a scanned image?)');
  return text;
}

// Plain text from a document's bytes. Throws with a short reason when it can't.
export function docText(name, bytes) {
  return /\.pdf$/i.test(name) ? pdfText(bytes) : officeText(bytes);
}
