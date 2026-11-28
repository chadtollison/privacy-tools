// A small .zip reader for the browser: lists the entries and inflates them with
// the built-in DecompressionStream. Handles stored and deflated entries, which
// is what almost every zip tool writes. Encrypted or zip64 entries are reported
// as unreadable rather than skipped silently.
const u16 = (v, o) => v.getUint16(o, true), u32 = (v, o) => v.getUint32(o, true);

export async function readZip(blob) {
  const buf = new Uint8Array(await blob.arrayBuffer());
  const view = new DataView(buf.buffer);
  // End of central directory: the last 22+ bytes, found by its signature.
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (u32(view, i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('not a zip file');
  const count = u16(view, eocd + 10), cdOffset = u32(view, eocd + 16);
  if (cdOffset === 0xffffffff || count === 0xffff) throw new Error('zip64 archives are not supported here');
  const entries = [];
  let p = cdOffset;
  const dec = new TextDecoder();
  for (let n = 0; n < count && u32(view, p) === 0x02014b50; n++) {
    const flags = u16(view, p + 8), method = u16(view, p + 10);
    const csize = u32(view, p + 20), size = u32(view, p + 24);
    const nameLen = u16(view, p + 28), extraLen = u16(view, p + 30), commentLen = u16(view, p + 32);
    const local = u32(view, p + 42);
    const name = dec.decode(buf.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    if (name.endsWith('/')) continue;
    entries.push({
      name, size,
      async bytes() {
        if (flags & 1) throw new Error('encrypted');
        const start = local + 30 + u16(view, local + 26) + u16(view, local + 28);
        const raw = buf.subarray(start, start + csize);
        if (method === 0) return raw;
        if (method !== 8) throw new Error(`compression method ${method}`);
        const stream = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
        return new Uint8Array(await new Response(stream).arrayBuffer());
      },
    });
  }
  return entries;
}
