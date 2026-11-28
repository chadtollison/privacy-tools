// A tiny PDF writer: one JPEG per page, nothing else. The redacted download is
// built with it, so the new PDF has no text layer left to copy hidden words out of.
// pages: [{ jpeg: Uint8Array, width, height (pixels), wPt, hPt (page size in points) }]
export function imagePdf(pages, title = 'Redacted') {
  const enc = new TextEncoder();
  const chunks = [], offsets = [];
  let size = 0;
  const push = (x) => { const b = typeof x === 'string' ? enc.encode(x) : x; chunks.push(b); size += b.length; };
  const obj = (n, body) => { offsets[n] = size; push(`${n} 0 obj\n`); for (const part of [].concat(body)) push(part); push('\nendobj\n'); };
  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  const n = pages.length;
  // 1 catalog, 2 pages, 3 info, then per page: page, image, content
  const kids = pages.map((_, i) => `${4 + i * 3} 0 R`).join(' ');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, `<< /Type /Pages /Count ${n} /Kids [${kids}] >>`);
  obj(3, `<< /Title (${title.replace(/[()\\]/g, '')}) /Producer (privacy-tools Image Redactor) >>`);
  pages.forEach((p, i) => {
    const pg = 4 + i * 3, im = pg + 1, ct = pg + 2;
    const w = +(p.wPt || p.width * 0.75).toFixed(2), h = +(p.hPt || p.height * 0.75).toFixed(2);
    obj(pg, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Im0 ${im} 0 R >> >> /Contents ${ct} 0 R >>`);
    obj(im, [`<< /Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`, p.jpeg, '\nendstream']);
    const draw = `q ${w} 0 0 ${h} 0 0 cm /Im0 Do Q`;
    obj(ct, `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`);
  });
  const xref = size, count = 4 + n * 3;
  push(`xref\n0 ${count}\n0000000000 65535 f \n`);
  for (let i = 1; i < count; i++) push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  push(`trailer\n<< /Size ${count} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  const out = new Uint8Array(size);
  let o = 0; for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}
