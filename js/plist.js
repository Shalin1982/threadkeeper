/* ThreadKeeper – Apple property list reader (binary "bplist00" and XML), plus NSKeyedArchiver unpacking. */
(function () {
  'use strict';

  class UID { constructor(n) { this.UID = n; } }

  function parseBinary(buf) {
    const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    const t = buf.length - 32;
    const offSize = buf[t + 6];
    const refSize = buf[t + 7];
    const numObjects = Number(dv.getBigUint64(t + 8));
    const top = Number(dv.getBigUint64(t + 16));
    const tableOff = Number(dv.getBigUint64(t + 24));

    const uint = (pos, size) => {
      let v = 0;
      for (let i = 0; i < size; i++) v = v * 256 + buf[pos + i];
      return v;
    };
    const offsetOf = (i) => uint(tableOff + i * offSize, offSize);
    const cache = new Map();

    function lengthAt(pos, info) {
      if (info !== 0xf) return [info, pos + 1];
      const m = buf[pos + 1];
      const size = 1 << (m & 0xf);
      return [uint(pos + 2, size), pos + 2 + size];
    }

    function read(i) {
      if (cache.has(i)) return cache.get(i);
      if (i >= numObjects) throw new Error('Damaged property list');
      const pos = offsetOf(i);
      const marker = buf[pos];
      const type = marker >> 4, info = marker & 0xf;
      let v;
      switch (type) {
        case 0x0: v = info === 0x8 ? false : info === 0x9 ? true : null; break;
        case 0x1: {
          const size = 1 << info;
          if (size === 8) v = Number(dv.getBigInt64(pos + 1));
          else if (size === 16) v = Number(dv.getBigInt64(pos + 9));
          else v = uint(pos + 1, size);
          break;
        }
        case 0x2: v = info === 2 ? dv.getFloat32(pos + 1) : dv.getFloat64(pos + 1); break;
        case 0x3: v = new Date((dv.getFloat64(pos + 1) + 978307200) * 1000); break;
        case 0x4: { const [len, s] = lengthAt(pos, info); v = buf.slice(s, s + len); break; }
        case 0x5: { const [len, s] = lengthAt(pos, info); v = new TextDecoder('latin1').decode(buf.subarray(s, s + len)); break; }
        case 0x6: {
          const [len, s] = lengthAt(pos, info);
          let str = '';
          for (let k = 0; k < len; k++) str += String.fromCharCode(dv.getUint16(s + k * 2));
          v = str; break;
        }
        case 0x8: v = new UID(uint(pos + 1, info + 1)); break;
        case 0xa: case 0xc: {
          const [len, s] = lengthAt(pos, info);
          v = [];
          cache.set(i, v);
          for (let k = 0; k < len; k++) v.push(read(uint(s + k * refSize, refSize)));
          break;
        }
        case 0xd: {
          const [len, s] = lengthAt(pos, info);
          v = {};
          cache.set(i, v);
          for (let k = 0; k < len; k++) {
            const key = read(uint(s + k * refSize, refSize));
            v[key] = read(uint(s + (len + k) * refSize, refSize));
          }
          break;
        }
        default: throw new Error(`Unsupported property list object type ${type}`);
      }
      cache.set(i, v);
      return v;
    }
    return read(top);
  }

  function parseXml(text) {
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    const root = doc.querySelector('plist > *');
    const conv = (el) => {
      switch (el.tagName) {
        case 'dict': {
          const o = {};
          const kids = [...el.children];
          for (let i = 0; i < kids.length; i += 2) o[kids[i].textContent] = conv(kids[i + 1]);
          return o;
        }
        case 'array': return [...el.children].map(conv);
        case 'string': return el.textContent;
        case 'integer': return parseInt(el.textContent, 10);
        case 'real': return parseFloat(el.textContent);
        case 'true': return true;
        case 'false': return false;
        case 'date': return new Date(el.textContent);
        case 'data': {
          const bin = atob(el.textContent.replace(/\s+/g, ''));
          const out = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
          return out;
        }
        default: return null;
      }
    };
    return root ? conv(root) : null;
  }

  function parse(bytes) {
    if (!(bytes instanceof Uint8Array)) bytes = new Uint8Array(bytes);
    const head = new TextDecoder('latin1').decode(bytes.subarray(0, 8));
    if (head === 'bplist00') return parseBinary(bytes);
    return parseXml(new TextDecoder().decode(bytes));
  }

  /** Turn an NSKeyedArchiver plist into plain objects (enough for the backup's per-file records). */
  function unarchive(p) {
    if (!p || !p.$objects) return p;
    const objs = p.$objects;
    const seen = new Map();
    const resolve = (v, depth) => {
      if (depth > 40) return null;
      if (v instanceof UID) {
        if (seen.has(v.UID)) return seen.get(v.UID);
        const o = objs[v.UID];
        const r = resolve(o, depth + 1);
        seen.set(v.UID, r);
        return r;
      }
      if (v === '$null') return null;
      if (Array.isArray(v)) return v.map((x) => resolve(x, depth + 1));
      if (v && typeof v === 'object' && !(v instanceof Uint8Array) && !(v instanceof Date)) {
        if ('NS.data' in v) return resolve(v['NS.data'], depth + 1);
        if ('NS.string' in v) return resolve(v['NS.string'], depth + 1);
        if ('NS.keys' in v && 'NS.objects' in v) {
          const o = {};
          v['NS.keys'].forEach((k, i) => { o[resolve(k, depth + 1)] = resolve(v['NS.objects'][i], depth + 1); });
          return o;
        }
        const o = {};
        for (const k of Object.keys(v)) if (k !== '$class') o[k] = resolve(v[k], depth + 1);
        return o;
      }
      return v;
    };
    const top = p.$top && (p.$top.root || Object.values(p.$top)[0]);
    return resolve(top, 0);
  }

  window.TK = window.TK || {};
  window.TK.plist = { parse, unarchive, UID };
})();
