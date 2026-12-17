/* ThreadKeeper – minimal ZIP reader for WhatsApp "Export chat" archives (stored + deflate). */
(function () {
  'use strict';

  async function inflateRaw(bytes) {
    if (typeof DecompressionStream === 'undefined') throw new Error('This browser cannot unzip files. Please use a current version of Chrome, Edge, Firefox or Safari, or unzip the export first.');
    const ds = new DecompressionStream('deflate-raw');
    const stream = new Blob([bytes]).stream().pipeThrough(ds);
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  /** Returns [{name, size, read: () => Promise<Uint8Array>}] */
  async function readZip(file) {
    const buf = new Uint8Array(await file.arrayBuffer());
    const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    // Find End Of Central Directory record (scan backwards past any comment).
    let eocd = -1;
    for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 65535); i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('Not a valid ZIP file.');
    const count = dv.getUint16(eocd + 10, true);
    let p = dv.getUint32(eocd + 16, true);
    const td = new TextDecoder('utf-8');
    const entries = [];
    for (let n = 0; n < count; n++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      const method = dv.getUint16(p + 10, true);
      const csize = dv.getUint32(p + 20, true);
      const usize = dv.getUint32(p + 24, true);
      const nlen = dv.getUint16(p + 28, true);
      const xlen = dv.getUint16(p + 30, true);
      const clen = dv.getUint16(p + 32, true);
      const local = dv.getUint32(p + 42, true);
      const name = td.decode(buf.subarray(p + 46, p + 46 + nlen));
      p += 46 + nlen + xlen + clen;
      if (name.endsWith('/')) continue;
      entries.push({
        name,
        size: usize,
        read: async () => {
          const lnlen = dv.getUint16(local + 26, true);
          const lxlen = dv.getUint16(local + 28, true);
          const start = local + 30 + lnlen + lxlen;
          const data = buf.subarray(start, start + csize);
          if (method === 0) return data;
          if (method === 8) return inflateRaw(data);
          throw new Error(`Unsupported compression in ${name}`);
        },
      });
    }
    return entries;
  }

  window.TK = window.TK || {};
  window.TK.readZip = readZip;
})();
