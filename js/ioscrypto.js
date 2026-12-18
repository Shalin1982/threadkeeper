/*
 * ThreadKeeper – decrypting encrypted iPhone backups (iOS 10.2 and later), done entirely with the
 * browser's built-in Web Crypto. The backup password never leaves this page and is not stored.
 *
 * How Apple's scheme works:
 *  1. Manifest.plist holds a "keybag": a list of class keys, each wrapped (RFC 3394 AES key wrap)
 *     with a key derived from the password (PBKDF2-SHA256 then PBKDF2-SHA1).
 *  2. Manifest.db is AES-256-CBC encrypted with ManifestKey, itself wrapped by one of the class keys.
 *  3. Every file has its own key, stored (wrapped) in its Manifest.db record.
 */
(function () {
  'use strict';
  const subtle = () => {
    if (!(window.crypto && crypto.subtle)) throw new Error('This browser cannot decrypt backups here. Open ThreadKeeper in a current Chrome, Edge, Firefox or Safari.');
    return crypto.subtle;
  };
  const WRAP_PASSCODE = 2;
  const CLASS_KEY_TAGS = new Set(['CLAS', 'WRAP', 'WPKY', 'KTYP', 'PBKY']);

  function parseKeybag(blob) {
    const dv = new DataView(blob.buffer, blob.byteOffset, blob.byteLength);
    const td = new TextDecoder('latin1');
    const attrs = {};
    const classKeys = {};
    let uuid = null, wrap = null, current = null;
    for (let p = 0; p + 8 <= blob.length;) {
      const tag = td.decode(blob.subarray(p, p + 4));
      const len = dv.getUint32(p + 4);
      let data = blob.slice(p + 8, p + 8 + len);
      p += 8 + len;
      if (len === 4) data = new DataView(data.buffer).getUint32(0);
      if (tag === 'UUID' && uuid === null) uuid = data;
      else if (tag === 'WRAP' && wrap === null) wrap = data;
      else if (tag === 'UUID') {
        if (current && current.CLAS !== undefined) classKeys[current.CLAS] = current;
        current = { UUID: data };
      } else if (current && CLASS_KEY_TAGS.has(tag)) current[tag] = data;
      else attrs[tag] = data;
    }
    if (current && current.CLAS !== undefined) classKeys[current.CLAS] = current;
    return { attrs, classKeys };
  }

  async function pbkdf2(hash, password, salt, iterations) {
    const base = await subtle().importKey('raw', password, 'PBKDF2', false, ['deriveBits']);
    return new Uint8Array(await subtle().deriveBits({ name: 'PBKDF2', hash, salt, iterations }, base, 256));
  }

  async function aesUnwrap(kek, wrapped) {
    const k = await subtle().importKey('raw', kek, 'AES-KW', false, ['unwrapKey']);
    const key = await subtle().unwrapKey('raw', wrapped, k, 'AES-KW', { name: 'AES-CBC' }, true, ['decrypt']);
    return new Uint8Array(await subtle().exportKey('raw', key));
  }

  /**
   * AES-256-CBC with a zero IV. Web Crypto insists on PKCS#7 padding, so to cope with data that
   * may or may not be padded we append one extra block that decrypts to a full padding block,
   * then remove padding ourselves.
   */
  async function aesCbcDecrypt(keyBytes, data) {
    if (data.length % 16) data = data.subarray(0, data.length - (data.length % 16));
    if (!data.length) return new Uint8Array(0);
    const key = await subtle().importKey('raw', keyBytes, 'AES-CBC', false, ['encrypt', 'decrypt']);
    const lastBlock = data.subarray(data.length - 16);
    const enc = new Uint8Array(await subtle().encrypt({ name: 'AES-CBC', iv: lastBlock }, key, new Uint8Array(16).fill(16)));
    const joined = new Uint8Array(data.length + 16);
    joined.set(data); joined.set(enc.subarray(0, 16), data.length);
    return new Uint8Array(await subtle().decrypt({ name: 'AES-CBC', iv: new Uint8Array(16) }, key, joined));
  }

  function stripPkcs7(bytes) {
    const n = bytes[bytes.length - 1];
    if (n < 1 || n > 16 || n > bytes.length) return bytes;
    for (let i = bytes.length - n; i < bytes.length; i++) if (bytes[i] !== n) return bytes;
    return bytes.subarray(0, bytes.length - n);
  }

  class Keychain {
    constructor(keybag) { this.kb = keybag; this.keys = {}; }

    static async unlock(manifestPlist, password, progress) {
      const kb = parseKeybag(manifestPlist.BackupKeyBag);
      const a = kb.attrs;
      const pw = new TextEncoder().encode(password);
      progress && progress('Checking the backup password…');
      let key = pw;
      if (a.DPSL && a.DPIC) key = await pbkdf2('SHA-256', pw, a.DPSL, a.DPIC);
      key = await pbkdf2('SHA-1', key, a.SALT, a.ITER);
      const kc = new Keychain(kb);
      for (const [cls, ck] of Object.entries(kb.classKeys)) {
        if (!ck.WPKY || !(ck.WRAP & WRAP_PASSCODE)) continue;
        try { kc.keys[cls] = await aesUnwrap(key, ck.WPKY); }
        catch (e) { return null; } // wrong password
      }
      if (!Object.keys(kc.keys).length) return null;
      return kc;
    }

    /** wrapped = 4-byte little-endian protection class + 40-byte wrapped key (ManifestKey / EncryptionKey). */
    async fileKey(wrapped, protectionClass) {
      const dv = new DataView(wrapped.buffer, wrapped.byteOffset, wrapped.byteLength);
      const cls = protectionClass != null ? protectionClass : dv.getUint32(0, true);
      const ck = this.keys[cls];
      if (!ck) throw new Error(`Missing key for protection class ${cls}`);
      return aesUnwrap(ck, wrapped.subarray(4));
    }

    async decryptManifestDb(manifestKey, bytes) {
      const key = await this.fileKey(manifestKey);
      let out = await aesCbcDecrypt(key, bytes);
      const stripped = stripPkcs7(out);
      // SQLite files are a whole number of pages, so only drop bytes that really are padding.
      if (stripped.length !== out.length && stripped.length % 512 === 0) out = stripped;
      return out;
    }

    /** record = unarchived MBFile from Manifest.db's "file" column. */
    async decryptFile(record, bytes) {
      if (!record || !record.EncryptionKey) return bytes;
      const key = await this.fileKey(record.EncryptionKey, record.ProtectionClass);
      const out = await aesCbcDecrypt(key, bytes);
      const size = Number(record.Size);
      return size >= 0 && size <= out.length ? out.subarray(0, size) : stripPkcs7(out);
    }
  }

  window.TK = window.TK || {};
  window.TK.ioscrypto = { Keychain, parseKeybag };
})();
