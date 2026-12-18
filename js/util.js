/* ThreadKeeper – shared helpers. Plain script (no modules) so the app runs from a local file. */
(function () {
  'use strict';

  const APPLE_EPOCH_SECONDS = 978307200; // 2001-01-01T00:00:00Z

  /** Apple Core Data / iMessage timestamp → JS milliseconds. Handles seconds and nanoseconds. */
  function appleToMs(v) {
    if (v == null || v === '' || v === 0) return null;
    let n = Number(v);
    if (!isFinite(n)) return null;
    if (Math.abs(n) > 1e14) n = n / 1e9; // iOS 11+ stores nanoseconds
    return Math.round((n + APPLE_EPOCH_SECONDS) * 1000);
  }

  /** A stable key for matching the same person across sources: phone digits or lower-case email. */
  function contactKey(raw) {
    if (!raw) return '';
    let s = String(raw).trim();
    s = s.replace(/^(tel:|mailto:|sms:)/i, '');
    s = s.replace(/@s\.whatsapp\.net$|@c\.us$/i, '');
    if (s.includes('@')) return s.toLowerCase();
    const digits = s.replace(/\D/g, '');
    if (digits.length >= 8) return digits.slice(-9); // last 9 digits ignore country/trunk prefixes
    return s.toLowerCase();
  }

  function prettyHandle(raw) {
    if (!raw) return '';
    return String(raw).replace(/@s\.whatsapp\.net$|@c\.us$/i, '').replace(/^(tel:|mailto:)/i, '');
  }

  const esc = (s) => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  function pad(n) { return String(n).padStart(2, '0'); }

  const fmt = {
    date(ms) {
      if (ms == null) return '';
      return new Date(ms).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    },
    shortDate(ms) {
      if (ms == null) return '';
      return new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
    },
    time(ms) {
      if (ms == null) return '';
      return new Date(ms).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
    },
    dateTime(ms) {
      if (ms == null) return '';
      const d = new Date(ms);
      return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) + ' ' +
        d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', second: '2-digit' });
    },
    iso(ms) {
      if (ms == null) return '';
      const d = new Date(ms);
      const off = -d.getTimezoneOffset();
      const sign = off >= 0 ? '+' : '-';
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())} ` +
        `UTC${sign}${pad(Math.floor(Math.abs(off) / 60))}:${pad(Math.abs(off) % 60)}`;
    },
    inputDate(ms) {
      if (ms == null) return '';
      const d = new Date(ms);
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    },
    duration(sec) {
      sec = Math.round(Number(sec) || 0);
      const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
      return h ? `${h}h ${m}m ${s}s` : m ? `${m}m ${s}s` : `${s}s`;
    },
    bytes(n) {
      if (!n) return '0 B';
      const u = ['B', 'KB', 'MB', 'GB'];
      let i = 0; while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
      return `${n.toFixed(i ? 1 : 0)} ${u[i]}`;
    },
  };

  function dayKey(ms) {
    const d = new Date(ms);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  async function sha256Hex(buf) {
    try {
      if (!(window.crypto && crypto.subtle)) return null;
      const h = await crypto.subtle.digest('SHA-256', buf);
      return Array.from(new Uint8Array(h)).map((b) => b.toString(16).padStart(2, '0')).join('');
    } catch (e) { return null; }
  }

  function guessMime(name) {
    const ext = String(name || '').split('.').pop().toLowerCase();
    return ({
      jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp',
      heic: 'image/heic', heif: 'image/heif', bmp: 'image/bmp',
      mp4: 'video/mp4', mov: 'video/quicktime', m4v: 'video/mp4', '3gp': 'video/3gpp',
      opus: 'audio/ogg', ogg: 'audio/ogg', m4a: 'audio/mp4', caf: 'audio/x-caf', amr: 'audio/amr', mp3: 'audio/mpeg', aac: 'audio/aac',
      pdf: 'application/pdf', vcf: 'text/vcard', txt: 'text/plain',
    })[ext] || 'application/octet-stream';
  }

  /** Images ThreadKeeper can show. HEIC/HEIF (iPhone photos) are converted to JPEG first. */
  function isViewableImage(mime) {
    return /^image\/(jpeg|png|gif|webp|bmp|heic|heif)$/.test(mime || '');
  }

  function isHeic(mime, name) {
    return /^image\/hei[cf]/.test(mime || '') || /\.hei[cf]$/i.test(name || '');
  }

  let heicLib = null;
  /** Convert a HEIC/HEIF blob to JPEG, loading the decoder only the first time it is needed. */
  async function heicToJpeg(blob) {
    if (!heicLib) {
      heicLib = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = 'vendor/heic2any.min.js';
        s.onload = () => resolve(window.heic2any);
        s.onerror = () => reject(new Error('The HEIC photo decoder could not be loaded.'));
        document.head.appendChild(s);
      });
    }
    const convert = await heicLib;
    const out = await convert({ blob, toType: 'image/jpeg', quality: 0.88 });
    return Array.isArray(out) ? out[0] : out;
  }

  function download(filename, blob) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  }

  function csvCell(v) {
    const s = v == null ? '' : String(v);
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function debounce(fn, ms) {
    let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
  }

  const nextFrame = () => new Promise((r) => setTimeout(r, 0));

  window.TK = window.TK || {};
  Object.assign(window.TK, {
    appleToMs, contactKey, prettyHandle, esc, fmt, dayKey, sha256Hex, guessMime, isViewableImage, isHeic, heicToJpeg,
    download, csvCell, debounce, nextFrame,
  });
})();
