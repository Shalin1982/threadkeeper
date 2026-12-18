/* ThreadKeeper – importers. Every file is read inside the browser; nothing is uploaded. */
(function () {
  'use strict';
  const { appleToMs, contactKey, prettyHandle, guessMime, sha256Hex, nextFrame } = window.TK;

  let SQLp = null;
  function sql() {
    if (!SQLp) {
      const bin = atob(window.SQL_WASM_BASE64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      SQLp = window.initSqlJs({ wasmBinary: bytes });
    }
    return SQLp;
  }

  const SQLITE_MAGIC = 'SQLite format 3';
  function isSqlite(bytes) {
    if (!bytes || bytes.length < 16) return false;
    return String.fromCharCode.apply(null, bytes.subarray(0, 15)) === SQLITE_MAGIC;
  }

  async function openDb(bytes) {
    const SQL = await sql();
    return new SQL.Database(bytes);
  }

  /** Run a query and return an array of row objects. */
  function rows(db, q, params) {
    const out = [];
    const st = db.prepare(q);
    try {
      if (params) st.bind(params);
      while (st.step()) out.push(st.getAsObject());
    } finally { st.free(); }
    return out;
  }

  function tables(db) {
    return new Set(rows(db, "SELECT name FROM sqlite_master WHERE type='table'").map((r) => r.name));
  }

  function columns(db, table) {
    try { return new Set(rows(db, `PRAGMA table_info(${table})`).map((r) => r.name)); }
    catch (e) { return new Set(); }
  }

  function col(cols, name, alias) {
    return cols.has(name) ? `m.${name} AS ${alias || name}` : `NULL AS ${alias || name}`;
  }

  /** FNV-1a 32-bit hash → short id fragment for sources that lack a stable message id. */
  function hash(str) {
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return (h >>> 0).toString(36);
  }

  /**
   * iOS 16+ often stores the message text only in attributedBody, an NSAttributedString archived
   * in Apple's "typedstream" format. The plain string follows the "NSString" class marker.
   */
  function textFromAttributedBody(blob) {
    if (!blob || !blob.length) return null;
    const marker = [0x4e, 0x53, 0x53, 0x74, 0x72, 0x69, 0x6e, 0x67]; // "NSString"
    let idx = -1;
    outer: for (let i = 0; i < blob.length - marker.length; i++) {
      for (let j = 0; j < marker.length; j++) if (blob[i + j] !== marker[j]) continue outer;
      idx = i; break;
    }
    if (idx < 0) return null;
    let p = idx + marker.length;
    // Skip class version and the "+" type marker that precedes the length.
    while (p < blob.length && blob[p] !== 0x2b) p++;
    p++;
    if (p >= blob.length) return null;
    let len = blob[p++];
    if (len === 0x81) { len = blob[p] | (blob[p + 1] << 8); p += 2; }
    else if (len === 0x82) { len = blob[p] | (blob[p + 1] << 8) | (blob[p + 2] << 16) | (blob[p + 3] << 24); p += 4; }
    if (len <= 0 || p + len > blob.length) return null;
    try { return new TextDecoder('utf-8').decode(blob.subarray(p, p + len)); } catch (e) { return null; }
  }

  function blobText(v) {
    if (v == null) return '';
    if (v instanceof Uint8Array) { try { return new TextDecoder().decode(v); } catch (e) { return ''; } }
    return String(v);
  }

  /* ---------------------------------------------------------------- result builder */

  function newResult(source) {
    return {
      source: Object.assign({ importedAt: Date.now(), counts: {} }, source),
      conversations: [], messages: [], calls: [],
      names: {},            // contactKey → display name
      attachments: new Map(), // attachment id → { file|bytes, mime, name }
      warnings: [],
    };
  }

  /* ---------------------------------------------------------------- iMessage / SMS (sms.db) */

  const REACTIONS = {
    2000: 'Loved', 2001: 'Liked', 2002: 'Disliked', 2003: 'Laughed at', 2004: 'Emphasised', 2005: 'Questioned', 2006: 'Reacted to',
    3000: 'Removed love from', 3001: 'Removed like from', 3002: 'Removed dislike from', 3003: 'Removed laugh from',
    3004: 'Removed emphasis from', 3005: 'Removed question from', 3006: 'Removed reaction from',
  };

  /**
   * @param db sql.js database for sms.db
   * @param res result object
   * @param locateAttachment optional (path) => {size, read()}|null, used when importing a full backup
   */
  async function parseSmsDb(db, res, locateAttachment, progress) {
    const t = tables(db);
    if (!t.has('message') || !t.has('handle')) throw new Error('This does not look like an iPhone Messages database (sms.db).');
    const mc = columns(db, 'message');

    const handles = new Map(rows(db, 'SELECT ROWID, id FROM handle').map((h) => [h.ROWID, h.id]));

    // Conversations
    const chats = t.has('chat') ? rows(db, 'SELECT ROWID, guid, chat_identifier, display_name, service_name FROM chat') : [];
    const chatParts = new Map();
    if (t.has('chat_handle_join')) {
      for (const r of rows(db, 'SELECT chat_id, handle_id FROM chat_handle_join')) {
        if (!chatParts.has(r.chat_id)) chatParts.set(r.chat_id, []);
        const h = handles.get(r.handle_id);
        if (h) chatParts.get(r.chat_id).push(h);
      }
    }
    const convById = new Map();
    const chatRowToConv = new Map();
    for (const c of chats) {
      let parts = chatParts.get(c.ROWID) || [];
      if (!parts.length && c.chat_identifier) parts = [c.chat_identifier];
      // Merge iMessage + SMS threads with the same person into one conversation, like the Messages app does.
      const isGroup = parts.length > 1;
      const id = isGroup ? `im:${c.guid}` : `im:p:${contactKey(parts[0] || c.chat_identifier)}`;
      chatRowToConv.set(c.ROWID, id);
      if (!convById.has(id)) {
        convById.set(id, {
          id, kind: 'imessage', title: c.display_name || null, isGroup,
          participants: parts.map((p) => ({ raw: p, key: contactKey(p) })),
          sourceId: res.source.id,
        });
      } else if (c.display_name && !convById.get(id).title) convById.get(id).title = c.display_name;
    }

    const msgChat = new Map();
    if (t.has('chat_message_join')) for (const r of rows(db, 'SELECT chat_id, message_id FROM chat_message_join')) msgChat.set(r.message_id, r.chat_id);

    // Attachments
    const attByMsg = new Map();
    if (t.has('attachment') && t.has('message_attachment_join')) {
      const ac = columns(db, 'attachment');
      const sel = ['a.ROWID AS rid', 'a.filename', ac.has('mime_type') ? 'a.mime_type' : 'NULL AS mime_type',
        ac.has('transfer_name') ? 'a.transfer_name' : 'NULL AS transfer_name', ac.has('total_bytes') ? 'a.total_bytes' : 'NULL AS total_bytes',
        ac.has('guid') ? 'a.guid' : 'NULL AS guid'].join(',');
      for (const a of rows(db, `SELECT j.message_id, ${sel} FROM message_attachment_join j JOIN attachment a ON a.ROWID = j.attachment_id`)) {
        const name = a.transfer_name || (a.filename ? String(a.filename).split('/').pop() : 'attachment');
        if (/\.pluginPayloadAttachment$/i.test(name)) continue; // link-preview data, not a real attachment
        const id = `ima:${a.guid || a.rid}`;
        const att = { id, name, mime: a.mime_type || guessMime(name), size: a.total_bytes || 0, available: false };
        if (locateAttachment && a.filename) {
          const f = locateAttachment(a.filename);
          if (f) { res.attachments.set(id, { read: f.read, size: f.size, mime: att.mime, name }); att.available = true; att.size = att.size || f.size; }
        }
        if (!attByMsg.has(a.message_id)) attByMsg.set(a.message_id, []);
        attByMsg.get(a.message_id).push(att);
      }
    }

    // Messages
    const sel = [
      'm.ROWID AS rid', col(mc, 'guid'), col(mc, 'text'),
      // The archived copy of the text is only needed when the text column is empty, so it is not read for every row.
      mc.has('attributedBody') && mc.has('text') ? "CASE WHEN m.text IS NULL OR m.text = '' THEN m.attributedBody END AS attributedBody" : col(mc, 'attributedBody'),
      col(mc, 'handle_id'), col(mc, 'date'),
      col(mc, 'date_read'), col(mc, 'date_delivered'), col(mc, 'is_from_me'), col(mc, 'service'),
      col(mc, 'associated_message_type'), col(mc, 'item_type'), col(mc, 'date_edited'), col(mc, 'date_retracted'),
      col(mc, 'other_handle'), col(mc, 'is_audio_message'), col(mc, 'subject'),
    ].join(',');
    // Rows are read one at a time, not gathered into one big array first, so a database of several hundred
    // megabytes with hundreds of thousands of messages stays within what a browser tab can hold.
    const total = Number(rows(db, 'SELECT COUNT(*) AS n FROM message')[0].n) || 0;
    const st = db.prepare(`SELECT ${sel} FROM message m ORDER BY m.date`);
    let i = 0;
    try { while (st.step()) {
      const m = st.getAsObject();
      if (++i % 5000 === 0) { progress && progress(`Reading messages… ${i.toLocaleString()} of ${total.toLocaleString()}`); await nextFrame(); }
      let text = m.text;
      if ((text == null || text === '') && m.attributedBody) text = textFromAttributedBody(m.attributedBody);
      text = (text || '').replace(/\uFFFC/g, '').trim(); // object-replacement chars mark inline attachments
      if (m.subject) text = text ? `${m.subject}\n${text}` : String(m.subject);
      const atts = attByMsg.get(m.rid) || [];
      const assoc = Number(m.associated_message_type) || 0;
      const itemType = Number(m.item_type) || 0;
      const unsent = Number(m.date_retracted) > 0;
      if (!text && !atts.length && !unsent && !itemType) continue;

      let convId = chatRowToConv.get(msgChat.get(m.rid));
      const sender = m.is_from_me ? null : handles.get(m.handle_id) || null;
      if (!convId) {
        const other = sender || handles.get(m.other_handle) || 'unknown';
        convId = `im:p:${contactKey(other)}`;
        if (!convById.has(convId)) {
          convById.set(convId, { id: convId, kind: 'imessage', title: null, isGroup: false, participants: [{ raw: other, key: contactKey(other) }], sourceId: res.source.id });
        }
      }
      const flags = {};
      if (assoc >= 2000 && assoc < 4000) flags.reaction = REACTIONS[assoc] || 'Reaction';
      if (unsent) flags.unsent = true;
      if (Number(m.date_edited) > 0) flags.edited = true;
      if (itemType) flags.system = true;
      if (itemType && !text) text = itemType === 1 ? 'Group membership changed' : itemType === 2 ? 'Group renamed' : itemType === 3 ? 'Group photo changed' : 'Conversation event';
      if (unsent && !text) text = 'This message was unsent';

      res.messages.push({
        id: `im:${m.guid || m.rid}`, convId, ts: appleToMs(m.date), fromMe: !!m.is_from_me,
        senderRaw: sender, senderKey: sender ? contactKey(sender) : null, senderName: null,
        text, service: m.service || 'iMessage', atts, flags,
        read: appleToMs(m.date_read), delivered: appleToMs(m.date_delivered), sourceId: res.source.id,
      });
    } } finally { st.free(); }
    res.conversations.push(...convById.values());
  }

  /* ---------------------------------------------------------------- Contacts (AddressBook.sqlitedb) */

  function parseAddressBook(db, res) {
    const t = tables(db);
    if (!t.has('ABPerson') || !t.has('ABMultiValue')) return 0;
    const pc = columns(db, 'ABPerson');
    const nick = pc.has('Nickname') ? 'p.Nickname' : 'NULL';
    const r = rows(db, `SELECT p.First AS first, p.Last AS last, p.Organization AS org, ${nick} AS nick, v.value AS value
      FROM ABPerson p JOIN ABMultiValue v ON v.record_id = p.ROWID WHERE v.property IN (3, 4) AND v.value IS NOT NULL`);
    let n = 0;
    for (const x of r) {
      const name = [x.first, x.last].filter(Boolean).join(' ') || x.nick || x.org;
      const key = contactKey(x.value);
      if (name && key && !res.names[key]) { res.names[key] = name; n++; }
    }
    return n;
  }

  /* ---------------------------------------------------------------- Calls (CallHistory.storedata) */

  function parseCallHistory(db, res) {
    const t = tables(db);
    if (!t.has('ZCALLRECORD')) return 0;
    const c = columns(db, 'ZCALLRECORD');
    const pick = (n) => (c.has(n) ? n : `NULL AS ${n}`);
    const r = rows(db, `SELECT Z_PK, ${pick('ZUNIQUE_ID')}, ${pick('ZADDRESS')}, ${pick('ZDATE')}, ${pick('ZDURATION')}, ${pick('ZORIGINATED')},
      ${pick('ZANSWERED')}, ${pick('ZCALLTYPE')}, ${pick('ZNAME')} FROM ZCALLRECORD ORDER BY ZDATE`);
    for (const x of r) {
      const addr = blobText(x.ZADDRESS);
      const type = Number(x.ZCALLTYPE);
      res.calls.push({
        id: `call:${x.ZUNIQUE_ID || x.Z_PK + ':' + x.ZDATE}`,
        ts: appleToMs(x.ZDATE), duration: Number(x.ZDURATION) || 0,
        direction: Number(x.ZORIGINATED) ? 'outgoing' : 'incoming',
        answered: !!Number(x.ZANSWERED) || Number(x.ZORIGINATED) === 1 && Number(x.ZDURATION) > 0,
        type: type === 8 ? 'FaceTime video call' : type === 16 ? 'FaceTime audio call' : 'Phone call',
        raw: addr, key: contactKey(addr), name: x.ZNAME || null, sourceId: res.source.id,
      });
      if (x.ZNAME && addr && !res.names[contactKey(addr)]) res.names[contactKey(addr)] = x.ZNAME;
    }
    return r.length;
  }

  /* ---------------------------------------------------------------- WhatsApp (iPhone ChatStorage.sqlite) */

  const WA_TYPES = { 1: 'Photo', 2: 'Video', 3: 'Voice message', 4: 'Contact card', 5: 'Location', 8: 'Document', 11: 'GIF', 15: 'Sticker' };

  async function parseWhatsAppDb(db, res, locateMedia, progress) {
    const t = tables(db);
    if (!t.has('ZWAMESSAGE') || !t.has('ZWACHATSESSION')) throw new Error('This does not look like a WhatsApp ChatStorage database.');
    const sc = columns(db, 'ZWACHATSESSION');
    const sessions = rows(db, `SELECT Z_PK, ZCONTACTJID, ${sc.has('ZPARTNERNAME') ? 'ZPARTNERNAME' : 'NULL AS ZPARTNERNAME'} FROM ZWACHATSESSION`);
    const conv = new Map();
    for (const s of sessions) {
      const jid = s.ZCONTACTJID || `session${s.Z_PK}`;
      const isGroup = /@g\.us$/.test(jid);
      const id = `wa:${jid}`;
      conv.set(s.Z_PK, { id, kind: 'whatsapp', title: s.ZPARTNERNAME || null, isGroup, participants: isGroup ? [] : [{ raw: prettyHandle(jid), key: contactKey(jid) }], sourceId: res.source.id });
      if (!isGroup && s.ZPARTNERNAME) res.names[contactKey(jid)] = res.names[contactKey(jid)] || s.ZPARTNERNAME;
    }
    const members = new Map();
    if (t.has('ZWAGROUPMEMBER')) {
      const gc = columns(db, 'ZWAGROUPMEMBER');
      for (const g of rows(db, `SELECT Z_PK, ZMEMBERJID, ${gc.has('ZCONTACTNAME') ? 'ZCONTACTNAME' : 'NULL AS ZCONTACTNAME'}, ${gc.has('ZCHATSESSION') ? 'ZCHATSESSION' : 'NULL AS ZCHATSESSION'} FROM ZWAGROUPMEMBER`)) {
        members.set(g.Z_PK, g);
        const c = conv.get(g.ZCHATSESSION);
        if (c && c.isGroup && g.ZMEMBERJID && !c.participants.some((p) => p.key === contactKey(g.ZMEMBERJID))) {
          c.participants.push({ raw: prettyHandle(g.ZMEMBERJID), key: contactKey(g.ZMEMBERJID) });
        }
        if (g.ZCONTACTNAME && g.ZMEMBERJID) res.names[contactKey(g.ZMEMBERJID)] = res.names[contactKey(g.ZMEMBERJID)] || g.ZCONTACTNAME;
      }
    }
    if (t.has('ZWAPROFILEPUSHNAME')) {
      for (const p of rows(db, 'SELECT ZJID, ZPUSHNAME FROM ZWAPROFILEPUSHNAME')) {
        if (p.ZJID && p.ZPUSHNAME) res.names[contactKey(p.ZJID)] = res.names[contactKey(p.ZJID)] || p.ZPUSHNAME;
      }
    }
    const media = new Map();
    if (t.has('ZWAMEDIAITEM')) {
      const mc = columns(db, 'ZWAMEDIAITEM');
      for (const x of rows(db, `SELECT Z_PK, ${mc.has('ZMEDIALOCALPATH') ? 'ZMEDIALOCALPATH' : 'NULL AS ZMEDIALOCALPATH'}, ${mc.has('ZTITLE') ? 'ZTITLE' : 'NULL AS ZTITLE'}, ${mc.has('ZFILESIZE') ? 'ZFILESIZE' : 'NULL AS ZFILESIZE'} FROM ZWAMEDIAITEM`)) media.set(x.Z_PK, x);
    }
    const wc = columns(db, 'ZWAMESSAGE');
    const pick = (n) => (wc.has(n) ? n : `NULL AS ${n}`);
    const all = rows(db, `SELECT Z_PK, ${pick('ZSTANZAID')}, ZCHATSESSION, ${pick('ZISFROMME')}, ${pick('ZTEXT')}, ${pick('ZMESSAGEDATE')}, ${pick('ZFROMJID')},
      ${pick('ZGROUPMEMBER')}, ${pick('ZMEDIAITEM')}, ${pick('ZMESSAGETYPE')} FROM ZWAMESSAGE ORDER BY ZMESSAGEDATE`);
    let i = 0;
    for (const m of all) {
      if (++i % 5000 === 0) { progress && progress(`Reading WhatsApp messages… ${i.toLocaleString()}`); await nextFrame(); }
      const c = conv.get(m.ZCHATSESSION);
      if (!c) continue;
      const type = Number(m.ZMESSAGETYPE) || 0;
      let text = m.ZTEXT || '';
      const atts = [];
      const mi = m.ZMEDIAITEM ? media.get(m.ZMEDIAITEM) : null;
      if (mi && mi.ZMEDIALOCALPATH) {
        const name = String(mi.ZMEDIALOCALPATH).split('/').pop();
        const id = `waa:${m.ZSTANZAID || m.Z_PK}`;
        const att = { id, name, mime: guessMime(name), size: mi.ZFILESIZE || 0, available: false };
        const f = locateMedia ? locateMedia(mi.ZMEDIALOCALPATH) : null;
        if (f) { res.attachments.set(id, { read: f.read, size: f.size, mime: att.mime, name }); att.available = true; att.size = att.size || f.size; }
        atts.push(att);
        if (!text && mi.ZTITLE) text = mi.ZTITLE;
      } else if (!text && WA_TYPES[type]) text = `[${WA_TYPES[type]}]`;
      if (type === 6 && !text) continue; // system notices without text
      if (!text && !atts.length) continue;
      let senderJid = null, senderName = null;
      if (!m.ZISFROMME) {
        if (c.isGroup && m.ZGROUPMEMBER && members.get(m.ZGROUPMEMBER)) {
          const g = members.get(m.ZGROUPMEMBER); senderJid = g.ZMEMBERJID; senderName = g.ZCONTACTNAME || null;
        } else senderJid = m.ZFROMJID || (c.participants[0] && c.participants[0].raw);
      }
      res.messages.push({
        id: `wa:${m.ZSTANZAID || m.ZCHATSESSION + ':' + m.Z_PK}`, convId: c.id, ts: appleToMs(m.ZMESSAGEDATE), fromMe: !!m.ZISFROMME,
        senderRaw: senderJid ? prettyHandle(senderJid) : null, senderKey: senderJid ? contactKey(senderJid) : null, senderName,
        text, service: 'WhatsApp', atts, flags: type === 6 ? { system: true } : {}, sourceId: res.source.id,
      });
    }
    res.conversations.push(...conv.values());
  }

  /* ---------------------------------------------------------------- iPhone backup folder */

  const BACKUP_FILES = {
    sms: ['HomeDomain', 'Library/SMS/sms.db'],
    contacts: ['HomeDomain', 'Library/AddressBook/AddressBook.sqlitedb'],
    calls: ['HomeDomain', 'Library/CallHistoryDB/CallHistory.storedata'],
    whatsapp: ['AppDomainGroup-group.net.whatsapp.WhatsApp.shared', 'ChatStorage.sqlite'],
  };

  /** Group a folder selection (webkitdirectory FileList) into one entry per backup (a folder holding Manifest.db). */
  function findBackups(files) {
    const byPath = new Map();
    const roots = [];
    for (const f of files) {
      const p = f.webkitRelativePath || f.relativePath || f.name;
      byPath.set(p, f);
      if (/(^|\/)Manifest\.db$/.test(p)) roots.push(p.replace(/\/?Manifest\.db$/, ''));
    }
    return roots.map((root) => ({
      root,
      name: root.split('/').pop() || root,
      get: (rel) => byPath.get(root ? `${root}/${rel}` : rel) || null,
    }));
  }

  function plistDate(v) {
    if (!v) return null;
    const d = v instanceof Date ? v : new Date(v);
    return isNaN(d) ? String(v) : d.toISOString().replace('.000Z', 'Z');
  }

  async function readPlist(file) {
    if (!file) return null;
    try { return window.TK.plist.parse(new Uint8Array(await file.arrayBuffer())); } catch (e) { return null; }
  }

  /**
   * @param askPassword (attempt) => Promise<string|null>, called for encrypted backups.
   */
  async function importBackup(backup, progress, askPassword) {
    const manifestBytes = new Uint8Array(await backup.get('Manifest.db').arrayBuffer());
    const manifestPlist = await readPlist(backup.get('Manifest.plist'));
    const encrypted = !isSqlite(manifestBytes);

    const info = (await readPlist(backup.get('Info.plist'))) || {};
    const deviceName = info['Device Name'] || info['Display Name'] || backup.name;
    const backupDate = plistDate(info['Last Backup Date'] || (manifestPlist && manifestPlist.Date));
    const phone = info['Phone Number'] || null;
    const res = newResult({ id: `backup:${backup.name}`, kind: 'iphone-backup', name: `iPhone backup – ${deviceName}`,
      details: { device: deviceName, backupDate, phone, folder: backup.root, encrypted, iosVersion: info['Product Version'] || null } });

    let keychain = null;
    let manifestDbBytes = manifestBytes;
    if (encrypted) {
      if (!manifestPlist || !manifestPlist.BackupKeyBag || !manifestPlist.ManifestKey) {
        throw new Error('This backup is encrypted in an older format ThreadKeeper cannot read (from before iOS 10.2). Make a fresh backup and try again.');
      }
      for (let attempt = 1; !keychain; attempt++) {
        const pw = await askPassword(attempt, deviceName);
        if (pw == null) throw new Error('Import cancelled: this backup is encrypted and needs its backup password.');
        keychain = await window.TK.ioscrypto.Keychain.unlock(manifestPlist, pw, progress);
      }
      progress('Decrypting backup index…');
      manifestDbBytes = await keychain.decryptManifestDb(manifestPlist.ManifestKey, manifestBytes);
      if (!isSqlite(manifestDbBytes)) throw new Error('The backup index could not be decrypted. The backup may be damaged or from an unsupported iOS version.');
    }

    progress('Reading backup index…');
    const manifest = await openDb(manifestDbBytes);
    const index = new Map();
    const domains = ['HomeDomain', 'MediaDomain', 'AppDomainGroup-group.net.whatsapp.WhatsApp.shared'];
    const fileCol = encrypted ? ', file' : '';
    for (const r of rows(manifest, `SELECT fileID, domain, relativePath${fileCol} FROM Files WHERE domain IN (${domains.map(() => '?').join(',')})`, domains)) {
      index.set(`${r.domain}|${r.relativePath}`, encrypted ? { id: r.fileID, meta: r.file } : { id: r.fileID });
    }
    manifest.close();

    /** Returns { size, read() } for a file in the backup, decrypting it when the backup is encrypted. */
    const fileFor = (domain, rel) => {
      const e = index.get(`${domain}|${rel}`);
      if (!e) return null;
      const f = backup.get(`${e.id.slice(0, 2)}/${e.id}`) || backup.get(e.id);
      if (!f) return null;
      let record = null;
      if (encrypted && e.meta) {
        try { record = window.TK.plist.unarchive(window.TK.plist.parse(e.meta)); } catch (err) { record = null; }
      }
      return {
        size: record && record.Size != null ? Number(record.Size) : f.size,
        read: async () => {
          const bytes = new Uint8Array(await f.arrayBuffer());
          return keychain && record ? keychain.decryptFile(record, bytes) : bytes;
        },
      };
    };
    const readDb = async (entry, label) => {
      const bytes = await entry.read();
      if (!isSqlite(bytes)) throw new Error(`${label} in this backup could not be read${encrypted ? ' (decryption failed)' : ''}.`);
      return bytes;
    };

    // Contacts first so names are ready.
    const ab = fileFor(...BACKUP_FILES.contacts);
    if (ab) {
      progress('Reading contacts…');
      try {
        const db = await openDb(await readDb(ab, 'The contacts database'));
        res.source.counts.contacts = parseAddressBook(db, res); db.close();
      } catch (e) { res.warnings.push(e.message); }
    }

    const sms = fileFor(...BACKUP_FILES.sms);
    if (sms) {
      progress(encrypted ? 'Decrypting Messages database…' : 'Reading Messages database…');
      const bytes = await readDb(sms, 'The Messages database');
      res.source.sha256 = { [encrypted ? 'sms.db (decrypted)' : 'sms.db']: await sha256Hex(bytes) };
      const db = await openDb(bytes);
      await parseSmsDb(db, res, (path) => {
        const rel = String(path).replace(/^~\//, '').replace(/^\/var\/mobile\//, '').replace(/^\/private\/var\/mobile\//, '');
        return fileFor('MediaDomain', rel);
      }, progress);
      db.close();
    } else res.warnings.push('No Messages database was found in this backup.');

    const calls = fileFor(...BACKUP_FILES.calls);
    if (calls) {
      progress('Reading call history…');
      try {
        const bytes = await readDb(calls, 'The call history');
        res.source.sha256 = Object.assign(res.source.sha256 || {}, { [encrypted ? 'CallHistory.storedata (decrypted)' : 'CallHistory.storedata']: await sha256Hex(bytes) });
        const db = await openDb(bytes);
        res.source.counts.calls = parseCallHistory(db, res); db.close();
      } catch (e) { res.warnings.push(e.message); }
    } else if (!encrypted) {
      res.warnings.push('Call history is only included in encrypted iPhone backups. To include calls, tick "Encrypt local backup", make a new backup and import it.');
    }

    const wa = fileFor(...BACKUP_FILES.whatsapp);
    if (wa) {
      progress('Reading WhatsApp…');
      try {
        const bytes = await readDb(wa, 'The WhatsApp database');
        res.source.sha256 = Object.assign(res.source.sha256 || {}, { [encrypted ? 'ChatStorage.sqlite (decrypted)' : 'ChatStorage.sqlite']: await sha256Hex(bytes) });
        const db = await openDb(bytes);
        await parseWhatsAppDb(db, res, (p) => fileFor(BACKUP_FILES.whatsapp[0], `Message/${p}`) || fileFor(BACKUP_FILES.whatsapp[0], p), progress);
        db.close();
      } catch (e) { res.warnings.push(e.message); }
    }
    return res;
  }

  /* ---------------------------------------------------------------- Single database files */

  async function importSqliteFile(file, progress) {
    if (file.size > 1.9e9) throw new Error(`${file.name} is ${(file.size / 1e9).toFixed(1)} GB, which is more than a browser can open in memory. Import the phone backup folder instead, or a smaller copy of the database.`);
    progress && progress(`Opening ${file.name}…`);
    let bytes = new Uint8Array(await file.arrayBuffer());
    const digest = await sha256Hex(bytes); // fingerprint of the file exactly as it was chosen
    const db = await openDb(bytes);
    bytes = null; // the database engine holds its own copy now, so let the browser free this one before messages are read
    const t = tables(db);
    try {
      if (t.has('message') && t.has('handle')) {
        const res = newResult({ id: `file:${file.name}:${file.size}`, kind: 'sms-db', name: `Messages database – ${file.name}`, sha256: { [file.name]: digest } });
        await parseSmsDb(db, res, null, progress);
        res.warnings.push('Only the Messages database was imported, so pictures and contact names are not included. Import the whole backup folder to get them. A Messages database copied from a Mac (chat.db) is read the same way.');
        return res;
      }
      if (t.has('ZWAMESSAGE')) {
        const res = newResult({ id: `file:${file.name}:${file.size}`, kind: 'whatsapp-db', name: `WhatsApp database – ${file.name}`, sha256: { [file.name]: digest } });
        await parseWhatsAppDb(db, res, null, progress);
        return res;
      }
      if (t.has('ABPerson')) {
        const res = newResult({ id: `file:${file.name}:${file.size}`, kind: 'contacts', name: `Contacts – ${file.name}` });
        res.source.counts.contacts = parseAddressBook(db, res);
        return res;
      }
      if (t.has('ZCALLRECORD')) {
        const res = newResult({ id: `file:${file.name}:${file.size}`, kind: 'calls', name: `Call history – ${file.name}`, sha256: { [file.name]: digest } });
        parseCallHistory(db, res);
        return res;
      }
      throw new Error(`${file.name} is a database ThreadKeeper does not recognise.`);
    } finally { db.close(); }
  }

  /* ---------------------------------------------------------------- WhatsApp "Export chat" (.txt / .zip) */

  const WA_LINE = [
    // iPhone: [25/12/2023, 9:41:07 am] Name: text
    /^\[(\d{1,4})[\/.\-](\d{1,2})[\/.\-](\d{1,4}),?\s+(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?\s*([ap]\.?\s?m\.?)?\]\s(.*)$/i,
    // Android: 25/12/2023, 09:41 - Name: text
    /^(\d{1,4})[\/.\-](\d{1,2})[\/.\-](\d{1,4}),?\s+(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?\s*([ap]\.?\s?m\.?)?\s[-–]\s(.*)$/i,
  ];

  function parseWhatsAppText(text, title, sourceId, dateOrder) {
    const lines = text.replace(/\r\n?/g, '\n').replace(/[\u202f\u00a0]/g, ' ').split('\n');
    const entries = [];
    for (let raw of lines) {
      const line = raw.replace(/^[\u200e\u200f\ufeff]+/, '');
      let m = null;
      for (const re of WA_LINE) { m = re.exec(line); if (m) break; }
      if (m) entries.push({ parts: m.slice(1, 8), body: m[8] });
      else if (entries.length) entries[entries.length - 1].body += '\n' + raw;
    }
    // Work out whether dates are day-first or month-first.
    let order = dateOrder;
    if (!order) {
      let dayFirst = 0, monthFirst = 0;
      for (const e of entries) {
        const a = +e.parts[0], b = +e.parts[1];
        if (a > 12 && b <= 12) dayFirst++; else if (b > 12 && a <= 12) monthFirst++;
      }
      order = monthFirst > dayFirst ? 'mdy' : 'dmy';
    }
    const msgs = [];
    const senders = new Map();
    const seen = new Map();
    for (const e of entries) {
      let [a, b, c, hh, mm, ss, ap] = e.parts;
      let y, mo, d;
      if (+a > 31) { y = +a; mo = +b; d = +c; } else if (order === 'mdy') { mo = +a; d = +b; y = +c; } else { d = +a; mo = +b; y = +c; }
      if (y < 100) y += 2000;
      let h = +hh;
      if (ap) { const pm = /p/i.test(ap); if (pm && h < 12) h += 12; if (!pm && h === 12) h = 0; }
      const ts = new Date(y, mo - 1, d, h, +mm, +(ss || 0)).getTime();
      let body = e.body.replace(/^[\u200e\u200f]+/, '');
      const sm = /^(.+?):\s([\s\S]*)$/.exec(body);
      let sender = null;
      // A system line has no "Name: " prefix (e.g. "Messages and calls are end-to-end encrypted").
      if (sm && sm[1].length < 60) { sender = sm[1].replace(/^[\u200e\u200f~\s]+/, '').trim(); body = sm[2]; }
      body = body.replace(/[\u200e\u200f]/g, '');
      const atts = [];
      let am = /<attached:\s*([^>]+)>/i.exec(body);
      if (am) { atts.push(am[1].trim()); body = body.replace(am[0], '').trim(); }
      am = /^(.+?\.\w{2,5})\s\((?:file attached|archivo adjunto|fichier joint|Datei angehängt)\)/i.exec(body);
      if (am) { atts.push(am[1].trim()); body = body.replace(am[0], '').trim(); }
      if (sender) senders.set(sender, (senders.get(sender) || 0) + 1);
      const base = `wat:${hash(title)}:${ts}:${hash((sender || '') + '|' + body + '|' + atts.join())}`;
      const n = (seen.get(base) || 0) + 1; seen.set(base, n);
      msgs.push({
        id: n > 1 ? `${base}:${n}` : base, ts, sender, text: body, attNames: atts,
        flags: sender ? (/^(<Media omitted>|This message was deleted|You deleted this message)$/i.test(body) ? { omitted: true } : {}) : { system: true },
        sourceId,
      });
    }
    return { msgs, senders: [...senders.entries()].sort((x, y) => y[1] - x[1]).map((x) => x[0]), order };
  }

  /**
   * @param askWhoIsMe (senders) => Promise<string|null> – lets the user say which name is them.
   */
  async function importWhatsAppExport(file, askWhoIsMe, progress) {
    let txt = null, title = file.name.replace(/\.(zip|txt)$/i, '');
    const media = new Map();
    if (/\.zip$/i.test(file.name)) {
      progress('Unzipping WhatsApp export…');
      const entries = await window.TK.readZip(file);
      const chat = entries.find((e) => /(^|\/)(_chat|WhatsApp Chat.*|.*)\.txt$/i.test(e.name) && /chat/i.test(e.name)) || entries.find((e) => /\.txt$/i.test(e.name));
      if (!chat) throw new Error('No chat text file was found inside this zip.');
      txt = new TextDecoder().decode(await chat.read());
      for (const e of entries) if (e !== chat) media.set(e.name.split('/').pop(), e);
    } else txt = await file.text();
    title = title.replace(/^WhatsApp Chat (with|-)\s*/i, '').trim() || 'WhatsApp chat';

    const sourceId = `wat:${hash(title + file.size)}`;
    const parsed = parseWhatsAppText(txt, title, sourceId);
    if (!parsed.msgs.length) throw new Error('No messages were recognised in this file. Is it a WhatsApp "Export chat" file?');
    const me = await askWhoIsMe(parsed.senders, title);
    const others = parsed.senders.filter((s) => s !== me);
    const isGroup = others.length > 1;
    const convId = `wat:${hash(title)}`;
    const res = newResult({ id: sourceId, kind: 'whatsapp-export', name: `WhatsApp export – ${title}`, sha256: { [file.name]: await sha256Hex(new TextEncoder().encode(txt)) }, details: { dateOrder: parsed.order, me } });
    res.conversations.push({ id: convId, kind: 'whatsapp', title: isGroup ? title : (others[0] || title), isGroup, participants: others.map((o) => ({ raw: o, key: contactKey(o) || o.toLowerCase() })), sourceId });
    for (const o of others) { const k = contactKey(o) || o.toLowerCase(); if (!/^\+?[\d\s()-]+$/.test(o)) res.names[k] = o; }
    for (const m of parsed.msgs) {
      const atts = [];
      for (const n of m.attNames) {
        const id = `${m.id}:a:${hash(n)}`;
        const att = { id, name: n, mime: guessMime(n), size: 0, available: false };
        const z = media.get(n);
        if (z) {
          progress(`Extracting ${n}…`);
          const bytes = await z.read();
          res.attachments.set(id, { bytes, size: bytes.length, mime: att.mime, name: n });
          att.available = true; att.size = bytes.length;
        }
        atts.push(att);
      }
      const fromMe = !!me && m.sender === me;
      res.messages.push({
        id: m.id, convId, ts: m.ts, fromMe,
        senderRaw: fromMe ? null : m.sender, senderKey: fromMe || !m.sender ? null : (contactKey(m.sender) || m.sender.toLowerCase()), senderName: fromMe ? null : m.sender,
        text: m.text, service: 'WhatsApp', atts, flags: m.flags, sourceId,
      });
    }
    return res;
  }

  /* ---------------------------------------------------------------- Android "SMS Backup & Restore" XML */

  async function importAndroidXml(file, progress) {
    progress('Reading Android backup…');
    const text = await file.text();
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error('This XML file could not be read.');
    const sourceId = `android:${hash(file.name + file.size)}`;
    const res = newResult({ id: sourceId, kind: 'android', name: `Android backup – ${file.name}`, sha256: { [file.name]: await sha256Hex(new TextEncoder().encode(text)) } });
    const conv = new Map();
    const ensureConv = (addresses, contactName) => {
      const list = addresses.split(/[~,;]/).map((s) => s.trim()).filter(Boolean);
      const keys = list.map(contactKey).sort();
      const id = `and:${keys.join('+')}`;
      if (!conv.has(id)) conv.set(id, { id, kind: 'android', title: null, isGroup: list.length > 1, participants: list.map((a) => ({ raw: a, key: contactKey(a) })), sourceId });
      if (contactName && contactName !== '(Unknown)' && list.length === 1) res.names[keys[0]] = res.names[keys[0]] || contactName;
      return id;
    };
    for (const s of doc.getElementsByTagName('sms')) {
      const addr = s.getAttribute('address') || 'unknown';
      const convId = ensureConv(addr, s.getAttribute('contact_name'));
      const type = +s.getAttribute('type');
      const ts = +s.getAttribute('date');
      const body = s.getAttribute('body') || '';
      res.messages.push({
        id: `and:${hash(addr + ts + type + body)}`, convId, ts, fromMe: type === 2 || type === 4 || type === 5 || type === 6,
        senderRaw: addr, senderKey: contactKey(addr), senderName: null, text: body, service: 'SMS', atts: [], flags: type === 5 ? { failed: true } : {}, sourceId,
      });
    }
    let n = 0;
    for (const m of doc.getElementsByTagName('mms')) {
      if (++n % 200 === 0) { progress(`Reading MMS… ${n}`); await nextFrame(); }
      const addr = m.getAttribute('address') || 'unknown';
      const convId = ensureConv(addr, m.getAttribute('contact_name'));
      const ts = +m.getAttribute('date');
      const fromMe = m.getAttribute('msg_box') === '2';
      let from = null;
      for (const a of m.getElementsByTagName('addr')) if (a.getAttribute('type') === '137') from = a.getAttribute('address');
      let text = '';
      const atts = [];
      for (const p of m.getElementsByTagName('part')) {
        const ct = p.getAttribute('ct') || '';
        if (ct === 'application/smil') continue;
        if (ct === 'text/plain') { text += (text ? '\n' : '') + (p.getAttribute('text') || ''); continue; }
        const data = p.getAttribute('data');
        const name = p.getAttribute('cl') || p.getAttribute('name') || `attachment.${ct.split('/')[1] || 'bin'}`;
        const id = `anda:${hash(addr + ts + name + atts.length)}`;
        const att = { id, name, mime: ct || guessMime(name), size: 0, available: false };
        if (data) {
          const bin = atob(data); const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          res.attachments.set(id, { bytes, size: bytes.length, mime: att.mime, name }); att.available = true; att.size = bytes.length;
        }
        atts.push(att);
      }
      if (!text && !atts.length) continue;
      const sender = fromMe ? null : (from && from !== 'insert-address-token' ? from : addr.split('~')[0]);
      res.messages.push({
        id: `and:${hash(addr + ts + (fromMe ? 'o' : 'i') + text + atts.length)}`, convId, ts, fromMe,
        senderRaw: sender, senderKey: sender ? contactKey(sender) : null, senderName: null, text, service: 'MMS', atts, flags: {}, sourceId,
      });
    }
    for (const c of doc.getElementsByTagName('call')) {
      const num = c.getAttribute('number') || '';
      const type = +c.getAttribute('type');
      const ts = +c.getAttribute('date');
      const name = c.getAttribute('contact_name');
      if (name && name !== '(Unknown)') res.names[contactKey(num)] = res.names[contactKey(num)] || name;
      res.calls.push({
        id: `andc:${hash(num + ts + type)}`, ts, duration: +c.getAttribute('duration') || 0,
        direction: type === 2 ? 'outgoing' : 'incoming', answered: type === 1 || type === 2 && +c.getAttribute('duration') > 0,
        type: type === 5 ? 'Phone call (rejected)' : type === 6 ? 'Phone call (blocked)' : 'Phone call',
        raw: num, key: contactKey(num), name: name && name !== '(Unknown)' ? name : null, sourceId,
      });
    }
    res.conversations.push(...conv.values());
    if (!res.messages.length && !res.calls.length) throw new Error('No messages or calls were found in this XML file.');
    return res;
  }

  /* ---------------------------------------------------------------- Dispatcher for loose files */

  async function importFile(file, askWhoIsMe, progress) {
    const name = file.name.toLowerCase();
    if (name.endsWith('.zip') || name.endsWith('.txt')) return importWhatsAppExport(file, askWhoIsMe, progress);
    if (name.endsWith('.xml')) return importAndroidXml(file, progress);
    const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
    if (isSqlite(head)) return importSqliteFile(file, progress);
    throw new Error(`${file.name}: ThreadKeeper can read iPhone backup folders, sms.db / ChatStorage.sqlite / AddressBook / CallHistory databases, WhatsApp exports (.txt or .zip) and Android "SMS Backup & Restore" files (.xml).`);
  }

  window.TK = window.TK || {};
  window.TK.importers = { findBackups, importBackup, importFile, textFromAttributedBody, parseWhatsAppText };
})();
