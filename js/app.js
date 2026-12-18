/* ThreadKeeper – application controller. */
(function () {
  'use strict';
  const { esc, fmt, dayKey, contactKey, prettyHandle, isViewableImage, isHeic, heicToJpeg, debounce, store, importers, exporter, nextFrame } = window.TK;
  const $ = (id) => document.getElementById(id);
  const PAGE = 300;
  const PERSIST_LIMIT = 25 * 1024 * 1024; // keep attachments up to 25 MB each so they survive a restart

  const S = {
    convs: new Map(), msgs: [], msgById: new Map(), byConv: new Map(), calls: [], callById: new Map(),
    ann: new Map(), exhibits: new Map(), sources: [], names: {}, overrides: { names: {}, titles: {} }, caseInfo: {},
    session: new Map(), urls: new Map(),
    view: 'conversations', convId: null, selected: null, threadLimit: PAGE, tlLimit: PAGE,
  };

  /* ------------------------------------------------------------ helpers */

  function busy(text) { $('busy').classList.toggle('hidden', !text); if (text) $('busyText').textContent = text; }
  let toastT;
  function toast(text) { const t = $('toast'); t.textContent = text; t.classList.remove('hidden'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.add('hidden'), 3500); }

  function nameOf(key, fallback) {
    if (!key) return fallback || 'Unknown';
    return S.overrides.names[key] || S.names[key] || prettyHandle(fallback) || key;
  }
  function me() { return S.caseInfo.myName || 'Me'; }
  function convTitle(c) {
    if (!c) return '';
    if (S.overrides.titles[c.id]) return S.overrides.titles[c.id];
    if (!c.isGroup && c.participants[0]) {
      const k = c.participants[0].key;
      if (S.overrides.names[k] || S.names[k]) return nameOf(k);
    }
    if (c.title) return c.title;
    return c.participants.map((p) => nameOf(p.key, p.raw)).join(', ') || 'Unknown';
  }
  function label(it) {
    if (it._call) return nameOf(it.key, it.name || it.raw);
    if (it.fromMe) return me();
    if (it.flags && it.flags.system && !it.senderKey && !it.senderName) return 'Notice';
    if (it.senderKey) return nameOf(it.senderKey, it.senderName || it.senderRaw);
    const c = S.convs.get(it.convId);
    return c && !c.isGroup && c.participants[0] ? nameOf(c.participants[0].key, c.participants[0].raw) : (it.senderName || 'Unknown');
  }
  function itemConvTitle(it) { return it._call ? 'Phone calls' : convTitle(S.convs.get(it.convId)); }
  function kindLabel(k) { return { imessage: 'iPhone', whatsapp: 'WhatsApp', android: 'Android' }[k] || k; }
  function getItem(id) { return S.msgById.get(id) || S.callById.get(id); }
  function annOf(id) { return S.ann.get(id); }

  /* ------------------------------------------------------------ data loading */

  async function loadAll() {
    const [convs, msgs, calls, ann, sources, names, overrides, caseInfo, incidents] = await Promise.all([
      store.getAll('conversations'), store.getAll('messages'), store.getAll('calls'), store.getAll('annotations'),
      store.getAll('sources'), store.get('settings', 'names'), store.get('settings', 'overrides'), store.get('settings', 'case'),
      store.getAll('incidents'),
    ]);
    S.incidents = new Map(incidents.map((i) => [i.id, i]));
    S.convs = new Map(convs.map((c) => [c.id, c]));
    S.msgs = msgs;
    S.calls = calls.map((c) => Object.assign(c, { _call: true }));
    S.ann = new Map(ann.map((a) => [a.id, a]));
    S.sources = sources.sort((a, b) => b.importedAt - a.importedAt);
    S.names = names || {};
    S.overrides = Object.assign({ names: {}, titles: {} }, overrides || {});
    S.caseInfo = caseInfo || {};
    reindex();
  }

  function reindex() {
    S.msgs.sort((a, b) => a.ts - b.ts);
    S.calls.sort((a, b) => a.ts - b.ts);
    S.msgById = new Map(S.msgs.map((m) => [m.id, m]));
    S.callById = new Map(S.calls.map((c) => [c.id, c]));
    S.byConv = new Map();
    S.attById = new Map();
    for (const m of S.msgs) {
      for (const a of m.atts || []) S.attById.set(a.id, a);
      if (!S.byConv.has(m.convId)) S.byConv.set(m.convId, []);
      S.byConv.get(m.convId).push(m);
    }
    renumber();
  }

  function renumber() {
    const starred = [];
    for (const [id, a] of S.ann) if (a.star) { const it = getItem(id); if (it) starred.push(it); }
    starred.sort((a, b) => a.ts - b.ts);
    S.exhibits = new Map(starred.map((it, i) => [it.id, i + 1]));
    $('starCount').textContent = starred.length;
  }

  async function applyImport(res, log) {
    const now = Date.now();
    // Merge conversations (same person across imports keeps one thread).
    const convs = res.conversations.map((c) => {
      const old = S.convs.get(c.id);
      if (!old) return c;
      const parts = old.participants.slice();
      for (const p of c.participants) if (!parts.some((q) => q.key === p.key)) parts.push(p);
      return Object.assign({}, old, { title: c.title || old.title, participants: parts });
    });
    const existing = new Set(S.msgById.keys());
    const newMsgs = res.messages.filter((m) => m.ts && !existing.has(m.id)).length;
    const newCalls = res.calls.filter((c) => c.ts && !S.callById.has(c.id)).length;
    const msgs = res.messages.filter((m) => m.ts);
    const calls = res.calls.filter((c) => c.ts);

    busy('Saving…');
    await store.putMany('conversations', convs);
    await store.putMany('messages', msgs);
    await store.putMany('calls', calls);
    Object.assign(S.names, res.names);
    await store.put('settings', S.names, 'names');
    res.source.counts = Object.assign(res.source.counts || {}, { messages: msgs.length, calls: calls.length, conversations: res.conversations.length, attachments: res.attachments.size, newMessages: newMsgs, newCalls });
    res.source.importedAt = now;
    res.source.warnings = res.warnings;
    const before = S.sources.find((s) => s.id === res.source.id);
    if (before && !before.selection) delete res.source.selection;
    else if (before && res.source.selection) {
      const held = new Set(S.msgs.filter((m) => m.sourceId === res.source.id).map((m) => m.id));
      for (const m of msgs) held.add(m.id);
      const heldConvs = new Set(S.msgs.filter((m) => m.sourceId === res.source.id).map((m) => m.convId).concat(msgs.map((m) => m.convId)));
      Object.assign(res.source.selection, { messages: held.size, conversations: heldConvs.size });
    }
    await store.put('sources', res.source);

    for (const [id, a] of res.attachments) S.session.set(id, a);
    await loadAll();
    log(`${res.source.name}: ${msgs.length.toLocaleString()} messages (${newMsgs.toLocaleString()} new), ${calls.length.toLocaleString()} calls, ${res.conversations.length} conversations, ${res.attachments.size.toLocaleString()} attachments.`, 'ok');
    for (const w of res.warnings) log(w, 'warn');
    await persistAttachments(res.attachments, log);
  }

  /** Copy attachments into the browser's storage so pictures still show (and print) after a restart. */
  async function persistAttachments(atts, log) {
    const list = [...atts.entries()].filter(([, a]) => (a.size || 0) <= PERSIST_LIMIT);
    let saved = 0;
    for (let i = 0; i < list.length; i += 40) {
      busy(`Saving attachments… ${i.toLocaleString()} of ${list.length.toLocaleString()}`);
      const pairs = [];
      for (const [id, a] of list.slice(i, i + 40)) {
        try { pairs.push([id, new Blob([await attBytes(a)], { type: a.mime })]); }
        catch (e) { console.warn('Could not read attachment', id, e); }
      }
      try { await store.putPairs('blobs', pairs); saved += pairs.length; }
      catch (e) { log('The browser ran out of storage space while saving attachments. Pictures will show until you close this page; re-import to see them again later.', 'warn'); break; }
    }
    if (list.length) log(`Saved ${saved.toLocaleString()} attachments for offline use.`, 'ok');
  }

  /** Attachment bytes from an import: in memory already, or read (and decrypted) from the backup on demand. */
  async function attBytes(a) { return a.read ? a.read() : a.bytes; }

  const pendingUrls = new Map();
  /** Object URL for an attachment. HEIC photos are converted to JPEG once, and the JPEG is kept. */
  function attUrl(att) {
    if (S.urls.has(att.id)) return Promise.resolve(S.urls.get(att.id));
    if (!pendingUrls.has(att.id)) {
      pendingUrls.set(att.id, (async () => {
        const heic = isHeic(att.mime, att.name);
        let blob = heic ? await store.get('blobs', `${att.id}#jpeg`) : null;
        if (!blob) {
          const s = S.session.get(att.id);
          if (s) { try { blob = new Blob([await attBytes(s)], { type: s.mime }); } catch (e) { blob = null; } }
          if (!blob) blob = await store.get('blobs', att.id);
          if (blob && heic) {
            try {
              blob = await heicToJpeg(blob);
              store.putPairs('blobs', [[`${att.id}#jpeg`, blob]]).catch(() => {});
            } catch (e) { console.warn('HEIC conversion failed', att.name, e); blob = null; }
          }
        }
        if (!blob) return null;
        const url = URL.createObjectURL(blob);
        S.urls.set(att.id, url);
        return url;
      })().finally(() => pendingUrls.delete(att.id)));
    }
    return pendingUrls.get(att.id);
  }

  /* ------------------------------------------------------------ rendering: items */

  function attHtml(a) {
    if (isViewableImage(a.mime)) return `<div class="att"><img data-att="${esc(a.id)}" alt="${esc(a.name)}" loading="lazy"></div>`;
    if (/^video\//.test(a.mime) && a.mime !== 'video/quicktime') return `<div class="att"><video controls preload="none" data-att="${esc(a.id)}"></video></div>`;
    if (/^audio\/(mpeg|mp4|ogg|aac)/.test(a.mime)) return `<div class="att"><audio controls preload="none" data-att="${esc(a.id)}"></audio></div>`;
    const icon = /^image/.test(a.mime) ? '🖼' : /^video/.test(a.mime) ? '🎬' : /^audio/.test(a.mime) ? '🎙' : '📎';
    return `<div class="att"><a class="file" data-att="${esc(a.id)}" data-name="${esc(a.name)}" href="#">${icon} ${esc(a.name)}${a.size ? ` · ${fmt.bytes(a.size)}` : ''}</a></div>`;
  }

  function annHtml(id) {
    const a = annOf(id);
    if (!a) return '';
    let h = '';
    if (a.tags && a.tags.length) h += `<div class="tagchips">${a.tags.map((t) => `<span class="tagchip">${esc(t)}</span>`).join('')}</div>`;
    if (a.cats && a.cats.length && window.TK.caseUI) h += `<div class="tagchips">${a.cats.map((c) => `<span class="tagchip cat">${esc(window.TK.caseUI.catLabel(c))}</span>`).join('')}</div>`;
    if (a.note) h += `<div class="notemark">${esc(a.note)}</div>`;
    return h;
  }

  function itemHtml(it, showConv) {
    const sel = S.selected === it.id ? ' selected' : '';
    const a = annOf(it.id);
    const ex = S.exhibits.get(it.id);
    const starBtn = `<div class="side"><button class="star${a && a.star ? ' on' : ''}" data-star="${esc(it.id)}" title="Star as evidence">★</button>${ex ? `<span class="exhibit">E${ex}</span>` : ''}</div>`;
    if (it._call) {
      const missed = !it.answered && !it.duration;
      return `<div class="call${sel}" data-id="${esc(it.id)}">${starBtn}<div class="bubble">📞 <b>${it.direction === 'outgoing' ? 'Outgoing' : missed ? 'Missed' : 'Incoming'} ${esc(it.type.toLowerCase())}</b> ${it.direction === 'outgoing' ? 'to' : 'from'} ${esc(label(it))}
        <div class="time">${esc(fmt.time(it.ts))}${it.duration ? ' · ' + fmt.duration(it.duration) : missed ? ' · not answered' : ''}</div>${annHtml(it.id)}</div></div>`;
    }
    const f = it.flags || {};
    const conv = S.convs.get(it.convId);
    const cls = ['msg', it.fromMe ? 'me' : '', it.service === 'WhatsApp' ? 'wa' : '', /^(SMS|MMS)$/.test(it.service) && conv && conv.kind === 'imessage' ? 'sms' : '',
      f.system ? 'system' : '', f.reaction ? 'reaction' : ''].join(' ');
    const showWho = showConv || (conv && conv.isGroup && !it.fromMe);
    const flags = [f.reaction && `${f.reaction}`, f.edited && 'edited', f.unsent && 'unsent', f.failed && 'not delivered', f.omitted && 'media not exported'].filter(Boolean).join(' · ');
    return `<div class="${cls}${sel}" data-id="${esc(it.id)}">${f.system ? '' : starBtn}<div class="bubble">
      ${showConv ? `<div class="conv-label">${esc(itemConvTitle(it))} · ${esc(it.service)}</div>` : ''}
      ${showWho && !f.system ? `<div class="who">${esc(label(it))}</div>` : ''}
      ${it.text ? `<div class="text">${esc(it.text)}</div>` : ''}
      ${(it.atts || []).map(attHtml).join('')}
      ${flags ? `<div class="flag">${esc(flags)}</div>` : ''}
      <div class="time">${esc(fmt.time(it.ts))}${showConv ? '' : ` · ${esc(it.service)}`}</div>
      ${annHtml(it.id)}
    </div></div>`;
  }

  function listHtml(items, showConv, limit, moreId) {
    if (!items.length) return '<div class="empty">Nothing matches these filters.</div>';
    const start = Math.max(0, items.length - limit);
    let h = start > 0 ? `<div class="more"><button class="btn small" id="${moreId}">Show ${Math.min(PAGE, start).toLocaleString()} earlier (${start.toLocaleString()} hidden)</button></div>` : '';
    let last = null;
    for (let i = start; i < items.length; i++) {
      const it = items[i];
      const dk = dayKey(it.ts);
      if (dk !== last) { h += `<div class="day"><span>${esc(fmt.date(it.ts))}</span></div>`; last = dk; }
      h += itemHtml(it, showConv);
    }
    return h;
  }

  const observer = 'IntersectionObserver' in window ? new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { observer.unobserve(e.target); hydrate(e.target); }
  }, { rootMargin: '400px' }) : null;

  async function hydrate(el) {
    const id = el.dataset.att;
    const it = findAtt(id);
    const url = it ? await attUrl(it) : null;
    if (!url) {
      if (el.tagName === 'A') { el.title = 'This file was not included in the import'; el.style.opacity = .6; }
      else el.replaceWith(Object.assign(document.createElement('div'), { className: 'file', textContent: `📎 ${it ? it.name : 'attachment'} (${it && isHeic(it.mime, it.name) && (S.session.has(it.id) || it.available) ? 'this photo could not be converted for display' : 'not available – re-import the backup to view'})` }));
      return;
    }
    if (el.tagName === 'A') { el.href = url; el.download = el.dataset.name; } else el.src = url;
  }

  function findAtt(id) { return S.attById.get(id) || null; }

  function hydrateAll(container) {
    container.querySelectorAll('[data-att]').forEach((el) => (observer ? observer.observe(el) : hydrate(el)));
  }

  /* ------------------------------------------------------------ conversations view */

  function convStats(id) {
    const list = S.byConv.get(id) || [];
    return { count: list.length, last: list[list.length - 1], first: list[0] };
  }

  function renderConvList() {
    const q = $('convSearch').value.trim().toLowerCase();
    const kind = $('convKind').value;
    const rows = [];
    for (const c of S.convs.values()) {
      if (kind && c.kind !== kind) continue;
      const st = convStats(c.id);
      if (!st.count) continue;
      const title = convTitle(c);
      let hits = 0;
      if (q) {
        const meta = (title + ' ' + c.participants.map((p) => p.raw).join(' ')).toLowerCase();
        if (!meta.includes(q)) {
          if (q.length < 3) continue;
          hits = S.byConv.get(c.id).reduce((n, m) => n + (m.text && m.text.toLowerCase().includes(q) ? 1 : 0), 0);
          if (!hits) continue;
        }
      }
      rows.push({ c, st, title, hits });
    }
    rows.sort((a, b) => (b.st.last ? b.st.last.ts : 0) - (a.st.last ? a.st.last.ts : 0));
    $('convList').innerHTML = rows.length ? rows.map(({ c, st, title, hits }) => `
      <div class="conv${c.id === S.convId ? ' active' : ''}" data-conv="${esc(c.id)}">
        <div class="name">${esc(title)}</div><div class="when">${esc(fmt.shortDate(st.last.ts))}</div>
        <div class="preview">${esc(st.last.text || (st.last.atts && st.last.atts.length ? '📎 Attachment' : ''))}</div>
        <div class="meta"><span class="badge ${c.kind}">${kindLabel(c.kind)}</span>${c.isGroup ? '<span class="badge">Group</span>' : ''}<span>${st.count.toLocaleString()} messages</span>${hits ? `<span>· ${hits} match${hits > 1 ? 'es' : ''}</span>` : ''}</div>
      </div>`).join('') : '<div class="empty">No conversations.</div>';
  }

  function threadItems() {
    const list = S.byConv.get(S.convId) || [];
    return applyFilters(list, { from: $('fFrom').value, to: $('fTo').value, text: $('fText').value, starred: $('fStarred').checked, tag: $('fTag').value });
  }

  function applyFilters(list, f) {
    const from = f.from ? new Date(f.from + 'T00:00:00').getTime() : -Infinity;
    const to = f.to ? new Date(f.to + 'T23:59:59.999').getTime() : Infinity;
    const q = (f.text || '').trim().toLowerCase();
    return list.filter((it) => {
      if (it.ts < from || it.ts > to) return false;
      if (q && !((it.text || '').toLowerCase().includes(q) || (it.atts || []).some((a) => a.name.toLowerCase().includes(q)) ||
        ((annOf(it.id) || {}).note || '').toLowerCase().includes(q))) return false;
      const a = annOf(it.id);
      if (f.starred && !(a && a.star)) return false;
      if (f.tag && !(a && a.tags && a.tags.includes(f.tag))) return false;
      return true;
    });
  }

  function renderThread(keepScroll) {
    const box = $('messages');
    const c = S.convs.get(S.convId);
    if (!c) {
      $('threadHead').innerHTML = '<h2>Choose a conversation</h2>';
      box.innerHTML = '<div class="empty">Pick a conversation on the left to read it.</div>';
      $('threadCount').textContent = '';
      return;
    }
    const st = convStats(c.id);
    const people = c.participants.map((p) => `${nameOf(p.key, p.raw)}${p.raw && nameOf(p.key, p.raw) !== prettyHandle(p.raw) ? ` (${prettyHandle(p.raw)})` : ''}`).join(', ');
    $('threadHead').innerHTML = `<button class="btn small mobile-only" id="btnBack">‹ Chats</button><div><h2>${esc(convTitle(c))} <button class="icon-btn" id="btnRename" title="Rename">✎</button></h2>
      <div class="sub">${esc(people)} · ${kindLabel(c.kind)} · ${st.count.toLocaleString()} messages · ${esc(fmt.shortDate(st.first.ts))} – ${esc(fmt.shortDate(st.last.ts))}</div></div>
      <div class="spacer"></div>
      <button class="btn small" id="btnStarShown" title="Star every message currently shown by the filters">★ Star all shown</button>
      <button class="btn small" id="btnUnstarShown">Unstar shown</button>
      <button class="btn small mobile-only" id="btnFilters">Filter</button>
      <button class="btn small primary" id="btnExportThread">Export conversation</button>`;
    const items = threadItems();
    $('threadCount').textContent = `${items.length.toLocaleString()} of ${st.count.toLocaleString()} shown`;
    const prevBottom = box.scrollHeight - box.scrollTop;
    box.innerHTML = listHtml(items, false, S.threadLimit, 'threadMore');
    hydrateAll(box);
    if (keepScroll) box.scrollTop = box.scrollHeight - prevBottom; else box.scrollTop = box.scrollHeight;
  }

  function openConv(id) {
    S.convId = id; S.threadLimit = PAGE; S.selected = null;
    ['fFrom', 'fTo', 'fText'].forEach((k) => { $(k).value = ''; });
    $('fStarred').checked = false; $('fTag').value = '';
    $('view-conversations').classList.add('show-thread');
    renderConvList(); renderThread(); renderDetail();
  }

  /* ------------------------------------------------------------ timeline + evidence */

  function people() {
    const map = new Map();
    const add = (key, raw, n) => { if (!key) return; const e = map.get(key) || { key, raw, n: 0 }; e.n += n; map.set(key, e); };
    for (const c of S.convs.values()) if (!c.isGroup) for (const p of c.participants) add(p.key, p.raw, (S.byConv.get(c.id) || []).length);
    for (const c of S.calls) add(c.key, c.raw, 1);
    return [...map.values()].sort((a, b) => b.n - a.n);
  }

  function renderPeopleSelect() {
    const sel = $('tlPerson');
    const cur = sel.value;
    sel.innerHTML = '<option value="">Everyone</option>' + people().map((p) => `<option value="${esc(p.key)}">${esc(nameOf(p.key, p.raw))}${nameOf(p.key, p.raw) !== prettyHandle(p.raw) ? ` (${esc(prettyHandle(p.raw))})` : ''} – ${p.n.toLocaleString()}</option>`).join('');
    sel.value = cur;
  }

  function timelineItems() {
    const key = $('tlPerson').value;
    let items = [];
    if ($('tlMsgs').checked) {
      for (const m of S.msgs) {
        if (key) {
          const c = S.convs.get(m.convId);
          if (!c) continue;
          const oneToOne = !c.isGroup && c.participants.some((p) => p.key === key);
          if (!oneToOne && m.senderKey !== key) continue;
        }
        items.push(m);
      }
    }
    if ($('tlCalls').checked) items = items.concat(key ? S.calls.filter((c) => c.key === key) : S.calls);
    items.sort((a, b) => a.ts - b.ts);
    return applyFilters(items, { from: $('tlFrom').value, to: $('tlTo').value, text: $('tlText').value, starred: $('tlStarred').checked });
  }

  function renderTimeline(keepScroll) {
    const box = $('timeline');
    const items = timelineItems();
    $('tlCount').textContent = `${items.length.toLocaleString()} items`;
    const prevBottom = box.scrollHeight - box.scrollTop;
    box.innerHTML = listHtml(items, true, S.tlLimit, 'tlMore');
    hydrateAll(box);
    box.scrollTop = keepScroll ? box.scrollHeight - prevBottom : box.scrollHeight;
  }

  function evidenceItems() {
    const tag = $('evTag').value;
    return [...S.exhibits.keys()].map(getItem).filter((it) => it && (!tag || ((annOf(it.id) || {}).tags || []).includes(tag))).sort((a, b) => a.ts - b.ts);
  }

  function renderEvidence() {
    const box = $('evidence');
    const items = evidenceItems();
    $('evCount').textContent = `${items.length.toLocaleString()} starred items`;
    box.innerHTML = items.length ? listHtml(items, true, Infinity, 'evMore') : '<div class="empty">Nothing starred yet. Click the ★ next to any message or call to add it to your evidence list.</div>';
    hydrateAll(box);
  }

  function allTags() {
    const set = new Set();
    for (const a of S.ann.values()) (a.tags || []).forEach((t) => set.add(t));
    return [...set].sort((a, b) => a.localeCompare(b));
  }

  function renderTagSelects() {
    const tags = allTags();
    for (const id of ['fTag', 'evTag']) {
      const sel = $(id); const cur = sel.value;
      sel.innerHTML = '<option value="">Any tag</option>' + tags.map((t) => `<option>${esc(t)}</option>`).join('');
      sel.value = tags.includes(cur) ? cur : '';
    }
  }

  /* ------------------------------------------------------------ detail panel */

  function detailBox() { return S.view === 'timeline' ? $('tlDetail') : S.view === 'evidence' ? $('evDetail') : $('detail'); }

  function renderDetail() {
    const box = detailBox();
    const it = S.selected ? getItem(S.selected) : null;
    // On narrow screens the panel slides up from the bottom while an item is selected.
    document.querySelectorAll('.detail.open').forEach((d) => d.classList.remove('open'));
    box.classList.toggle('open', !!it);
    if (!it) {
      box.innerHTML = `<h3>Details</h3><p class="muted">Click a message or call to see its exact time, delivery details and source, and to add tags or a note.</p>
        <p class="muted">★ Star anything you want to rely on. Starred items get exhibit numbers (E1, E2, …) in date order, and can be exported on their own.</p>`;
      return;
    }
    const a = annOf(it.id) || {};
    const ex = S.exhibits.get(it.id);
    const src = S.sources.find((s) => s.id === it.sourceId);
    const rows = it._call ? [
      ['Type', `${it.direction} ${it.type.toLowerCase()}`], ['With', `${label(it)} (${prettyHandle(it.raw)})`], ['Time', fmt.iso(it.ts)],
      ['Duration', it.duration ? fmt.duration(it.duration) : 'Not answered'],
    ] : [
      ['From', it.fromMe ? me() : `${label(it)}${it.senderRaw && prettyHandle(it.senderRaw) !== label(it) ? ` (${prettyHandle(it.senderRaw)})` : ''}`],
      ['Conversation', itemConvTitle(it)], ['Sent', fmt.iso(it.ts)], ['App', it.service],
      ...(it.delivered ? [['Delivered', fmt.iso(it.delivered)]] : []), ...(it.read ? [['Read', fmt.iso(it.read)]] : []),
      ...((it.atts || []).length ? [['Attachments', it.atts.map((x) => x.name).join(', ')]] : []),
      ...(it.flags && it.flags.edited ? [['Note', 'Edited after sending']] : []), ...(it.flags && it.flags.unsent ? [['Note', 'Unsent by sender']] : []),
    ];
    rows.push(['Source', src ? src.name : '—'], ['Record ID', it.id]);
    if (ex) rows.unshift(['Exhibit', `E${ex}`]);
    box.innerHTML = `<h3>${it._call ? 'Call' : 'Message'} <button class="icon-btn mobile-close" id="dClose" title="Close">✕</button></h3>
      ${it.text ? `<div class="quote">${esc(it.text)}</div>` : ''}
      <button class="btn ${a.star ? 'primary' : ''}" data-star="${esc(it.id)}">${a.star ? '★ Starred as evidence' : '☆ Star as evidence'}</button>
      <dl>${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
      <label>Tags (comma separated)<input id="dTags" list="tagList" value="${esc((a.tags || []).join(', '))}" placeholder="e.g. threat, payment, repairs"></label>
      <datalist id="tagList">${allTags().map((t) => `<option value="${esc(t)}">`).join('')}</datalist>
      <label style="display:block;margin-top:10px">Note<textarea id="dNote" placeholder="Why this matters, context, what happened next…">${esc(a.note || '')}</textarea></label>
      ${!it._call && it.convId !== S.convId ? `<p><button class="btn small" id="dOpenConv">Open in conversation</button></p>` : ''}
      ${window.TK.caseUI ? window.TK.caseUI.detailHtml(it) : ''}`;
  }

  async function saveAnn(id, patch) {
    const a = Object.assign({ id, star: false, tags: [], note: '' }, annOf(id), patch);
    if (!a.star && !a.tags.length && !a.note && !(a.cats || []).length && !(a.dismissed || []).length) { S.ann.delete(id); await store.del('annotations', id); }
    else { S.ann.set(id, a); await store.put('annotations', a); }
    renumber();
  }

  /** Case details are merged, never replaced, so answers given in the case builder survive saving the Case details form. */
  async function saveCaseInfo(patch) {
    S.caseInfo = Object.assign({}, S.caseInfo, patch);
    await store.put('settings', S.caseInfo, 'case');
    if (window.TK.caseUI) window.TK.caseUI.invalidate();
  }

  /* ------------------------------------------------------------ sources view */

  async function renderSources() {
    $('sourceList').innerHTML = S.sources.length ? S.sources.map((s) => {
      const c = s.counts || {};
      const d = s.details || {};
      return `<div class="source"><h4>${esc(s.name)}</h4>
        <div class="muted small">Imported ${esc(fmt.iso(s.importedAt))}${d.backupDate ? ` · backup made ${esc(d.backupDate)}` : ''}${d.phone ? ` · phone ${esc(d.phone)}` : ''}</div>
        <div>${(c.messages || 0).toLocaleString()} messages · ${(c.calls || 0).toLocaleString()} calls · ${(c.conversations || 0).toLocaleString()} conversations · ${(c.attachments || 0).toLocaleString()} attachments${c.contacts ? ` · ${c.contacts.toLocaleString()} contact numbers` : ''}</div>
        ${s.selection ? `<div class="small"><b>Part of this source:</b> ${esc(exporter.selectionNote(s))}</div>` : ''}
        ${Object.entries(s.sha256 || {}).filter(([, h]) => h).map(([f, h]) => `<div class="hash">SHA-256 ${esc(f)}: ${esc(h)}</div>`).join('')}
        ${(s.warnings || []).map((w) => `<div class="small" style="color:#8a5a00">${esc(w)}</div>`).join('')}
        <p><button class="btn small danger" data-remove-source="${esc(s.id)}">Remove this source</button></p></div>`;
    }).join('') : '<p class="muted">Nothing imported yet.</p>';
    const est = await store.estimate();
    $('storageInfo').textContent = est ? `Using ${fmt.bytes(est.usage)} of about ${fmt.bytes(est.quota)} available to this browser.` : '';
  }

  async function removeSource(id) {
    const src = S.sources.find((s) => s.id === id);
    if (!src || !(await ask('Remove this source?', `“${src.name}” and every message and call it imported will be removed from ThreadKeeper. Your stars, tags and notes on them are removed too. The original file is not touched.`, { ok: 'Remove', danger: true }))) return;
    busy('Removing…');
    const msgs = S.msgs.filter((m) => m.sourceId === id);
    const calls = S.calls.filter((c) => c.sourceId === id);
    const gone = new Set([...msgs, ...calls].map((x) => x.id));
    await store.delMany('messages', msgs.map((m) => m.id));
    await store.delMany('calls', calls.map((c) => c.id));
    await store.delMany('blobs', msgs.flatMap((m) => (m.atts || []).flatMap((a) => [a.id, `${a.id}#jpeg`])));
    await store.delMany('annotations', [...S.ann.keys()].filter((k) => gone.has(k)));
    const left = new Set(S.msgs.filter((m) => m.sourceId !== id).map((m) => m.convId));
    await store.delMany('conversations', [...S.convs.keys()].filter((k) => !left.has(k)));
    await store.del('sources', id);
    await loadAll();
    busy(null);
    if (!S.convs.has(S.convId)) S.convId = null;
    refresh();
    toast('Source removed.');
  }

  /* ------------------------------------------------------------ view switching */

  function setView(v) {
    S.view = v; S.selected = null;
    document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.view === v));
    const empty = !S.msgs.length && !S.calls.length;
    $('welcome').classList.toggle('hidden', !(empty && v !== 'sources'));
    for (const name of ['conversations', 'timeline', 'evidence', 'case', 'sources']) {
      $(`view-${name}`).classList.toggle('hidden', name !== v || (empty && v !== 'sources'));
    }
    if (empty && v !== 'sources') return;
    if (v === 'conversations') { renderConvList(); renderThread(); }
    if (v === 'timeline') { renderPeopleSelect(); renderTimeline(); }
    if (v === 'evidence') renderEvidence();
    if (v === 'sources') renderSources();
    if (v === 'case' && window.TK.caseUI) window.TK.caseUI.render();
    if (v !== 'sources' && v !== 'case') renderDetail();
  }

  function refresh() {
    $('caseNameBadge').textContent = S.caseInfo.caseTitle ? `· ${S.caseInfo.caseTitle}` : '';
    renderTagSelects();
    if (S.view === 'conversations' && !S.convId && S.convs.size) {
      const latest = [...S.convs.values()].map((c) => [c.id, convStats(c.id).last]).filter((x) => x[1]).sort((a, b) => b[1].ts - a[1].ts)[0];
      if (latest) S.convId = latest[0];
    }
    setView(S.view);
  }

  function rerenderCurrent(keepScroll) {
    if (S.view === 'conversations') { renderThread(keepScroll); }
    else if (S.view === 'timeline') renderTimeline(keepScroll);
    else if (S.view === 'evidence') renderEvidence();
    renderDetail();
  }

  /** Update one item in place instead of re-rendering a long list. */
  function updateItemDom(id) {
    const it = getItem(id);
    document.querySelectorAll(`[data-id="${CSS.escape(id)}"]`).forEach((el) => {
      const tmp = document.createElement('div');
      tmp.innerHTML = itemHtml(it, S.view !== 'conversations');
      const fresh = tmp.firstElementChild;
      el.replaceWith(fresh);
      hydrateAll(fresh);
    });
    // Exhibit numbers after this one shift, so refresh their labels.
    document.querySelectorAll('.side').forEach((side) => {
      const sid = side.querySelector('[data-star]').dataset.star;
      const ex = S.exhibits.get(sid);
      let lab = side.querySelector('.exhibit');
      if (ex) { if (!lab) { lab = document.createElement('span'); lab.className = 'exhibit'; side.appendChild(lab); } lab.textContent = `E${ex}`; } else if (lab) lab.remove();
    });
  }

  /* ------------------------------------------------------------ import */

  function choose(title, text, options) {
    return new Promise((resolve) => {
      const dlg = $('dlgChoose');
      $('chooseTitle').textContent = title;
      $('chooseText').textContent = text;
      $('chooseOptions').innerHTML = options.map((o, i) => `<button class="btn" data-i="${i}">${esc(o)}</button>`).join('');
      const finish = (v) => { dlg.close(); resolve(v); };
      $('chooseOptions').onclick = (e) => { const b = e.target.closest('[data-i]'); if (b) finish(options[+b.dataset.i]); };
      $('chooseSkip').onclick = () => finish(null);
      dlg.showModal();
    });
  }

  /**
   * In-app replacement for the browser's confirm() and prompt(), which freeze the page and cannot be styled or tested.
   * Resolves true/false, or with opts.input set, the typed text (null when cancelled).
   */
  function ask(title, text, opts) {
    const o = opts || {};
    return new Promise((resolve) => {
      const dlg = $('dlgAsk');
      const wantInput = o.input !== undefined;
      $('askTitle').textContent = title;
      $('askText').textContent = text || '';
      $('askText').classList.toggle('hidden', !text);
      $('askInputWrap').classList.toggle('hidden', !wantInput);
      $('askInputLabel').textContent = o.inputLabel || '';
      $('askInput').value = wantInput ? o.input : '';
      const okBtn = $('askOk');
      okBtn.textContent = o.ok || 'OK';
      okBtn.classList.toggle('danger', !!o.danger);
      okBtn.classList.toggle('primary', !o.danger);
      dlg.returnValue = '';
      dlg.onclose = () => { const yes = dlg.returnValue === 'ok'; resolve(wantInput ? (yes ? $('askInput').value : null) : yes); };
      dlg.showModal();
      if (wantInput) { $('askInput').focus(); $('askInput').select(); }
    });
  }

  function askPassword(attempt, device) {
    return new Promise((resolve) => {
      const dlg = $('dlgPassword');
      $('pwDevice').textContent = device;
      $('pwError').classList.toggle('hidden', attempt < 2);
      $('pwInput').value = '';
      dlg.returnValue = '';
      busy(null);
      dlg.onclose = () => resolve(dlg.returnValue === 'ok' ? $('pwInput').value : null);
      dlg.showModal();
      $('pwInput').focus();
    });
  }

  function importLog(text, cls) {
    const d = document.createElement('div');
    d.className = cls || '';
    d.textContent = text;
    $('importLog').prepend(d);
  }

  const PICK_THRESHOLD = 30; // conversations in one source before ThreadKeeper asks which people to import
  const PICK_SHOWN = 300;    // rows drawn at once in the picker; the search box reaches the rest

  /**
   * Before anything is saved, let the user import only the people they need. A phone holds years of
   * conversations with everyone they know; a dispute usually concerns a handful.
   * Resolves false when the user cancels (nothing is saved), true otherwise. May cut `res` down to the chosen people.
   */
  function chooseWhatToImport(res) {
    const direct = res.conversations.filter((c) => !c.isGroup && c.participants[0] && c.participants[0].key);
    if (!direct.length || !($('inPick').checked || res.conversations.length > PICK_THRESHOLD)) return Promise.resolve(true);
    const perConv = new Map();
    for (const m of res.messages) perConv.set(m.convId, (perConv.get(m.convId) || 0) + 1);
    const map = new Map();
    for (const c of direct) {
      const part = c.participants[0];
      const e = map.get(part.key) || { key: part.key, raw: part.raw, n: 0 };
      e.n += perConv.get(c.id) || 0;
      map.set(part.key, e);
    }
    for (const c of res.calls) { const e = map.get(c.key); if (e) e.n += 1; }
    const list = [...map.values()].map((e) => Object.assign(e, { name: res.names[e.key] || S.overrides.names[e.key] || S.names[e.key] || '', handle: prettyHandle(e.raw) })).sort((a, b) => b.n - a.n);
    const ticked = new Set();
    return new Promise((resolve) => {
      const dlg = $('dlgPick');
      $('pickText').textContent = `${res.source.name} holds ${res.conversations.length.toLocaleString()} conversations and ${res.messages.length.toLocaleString()} messages. Tick the people your matter is about and only their messages are saved. Nothing has been saved yet.`;
      $('pickSearch').value = '';
      $('pickGroups').checked = true;
      const draw = () => {
        const q = $('pickSearch').value.trim().toLowerCase();
        const rows = list.filter((e) => !q || e.name.toLowerCase().includes(q) || e.handle.toLowerCase().includes(q) || e.key.includes(q.replace(/\D/g, '') || '\u0000'));
        $('pickList').innerHTML = rows.slice(0, PICK_SHOWN).map((e) => `<label><input type="checkbox" data-key="${esc(e.key)}"${ticked.has(e.key) ? ' checked' : ''}> <span>${esc(e.name || e.handle)}${e.name ? ` <span class="muted small">${esc(e.handle)}</span>` : ''}</span><span class="n">${e.n.toLocaleString()} item${e.n === 1 ? '' : 's'}</span></label>`).join('')
          + (rows.length > PICK_SHOWN ? `<p class="muted small">${(rows.length - PICK_SHOWN).toLocaleString()} more people. Search to find them.</p>` : '') || '<p class="muted small">Nobody matches that search.</p>';
        $('pickCount').textContent = `${ticked.size.toLocaleString()} ticked of ${list.length.toLocaleString()} people`;
        $('pickChosen').disabled = !ticked.size;
      };
      const finish = (v) => { dlg.oncancel = null; dlg.close(); resolve(v); };
      $('pickSearch').oninput = draw;
      $('pickList').onchange = (e) => { const k = e.target.dataset.key; if (!k) return; if (e.target.checked) ticked.add(k); else ticked.delete(k); draw(); };
      $('pickAll').onclick = () => { $('pickList').querySelectorAll('input[data-key]').forEach((el) => ticked.add(el.dataset.key)); draw(); };
      $('pickNone').onclick = () => { ticked.clear(); draw(); };
      $('pickCancel').onclick = () => finish(false);
      dlg.oncancel = (e) => { e.preventDefault(); finish(false); }; // Esc means cancel, never "import everything"
      $('pickEverything').onclick = () => finish(true);
      $('pickChosen').onclick = () => { if (!ticked.size) return; cutToPeople(res, ticked, $('pickGroups').checked); finish(true); };
      draw();
      dlg.showModal();
    });
  }

  /** Keep only the chosen people's conversations, messages, calls, attachments and names in an import result. */
  function cutToPeople(res, keys, withGroups) {
    const of = { conversations: res.conversations.length, messages: res.messages.length };
    const keep = new Set(res.conversations.filter((c) => (!c.isGroup || withGroups) && c.participants.some((p) => keys.has(p.key))).map((c) => c.id));
    res.conversations = res.conversations.filter((c) => keep.has(c.id));
    res.messages = res.messages.filter((m) => keep.has(m.convId));
    res.calls = res.calls.filter((c) => keys.has(c.key));
    const attIds = new Set(res.messages.flatMap((m) => (m.atts || []).map((a) => a.id)));
    for (const id of [...res.attachments.keys()]) if (!attIds.has(id)) res.attachments.delete(id);
    const known = new Set(res.conversations.flatMap((c) => c.participants.map((p) => p.key)).concat(res.calls.map((c) => c.key), res.messages.map((m) => m.senderKey).filter(Boolean)));
    res.names = Object.fromEntries(Object.entries(res.names).filter(([k]) => known.has(k)));
    res.source.selection = { people: keys.size, groups: !!withGroups, conversations: res.conversations.length, ofConversations: of.conversations, messages: res.messages.length, ofMessages: of.messages };
    res.warnings.push(`By your choice, only ${res.conversations.length.toLocaleString()} of the ${of.conversations.toLocaleString()} conversations in this source were imported (${res.messages.length.toLocaleString()} of ${of.messages.toLocaleString()} messages).`);
  }

  async function runImport(task) {
    try {
      store.persist(); // not awaited: Firefox asks the user about persistent storage, and an import must not stall on that prompt
      const res = await task((t) => busy(t));
      busy(null);
      if (!(await chooseWhatToImport(res))) { importLog(`${res.source.name}: import cancelled. Nothing from it was saved.`, 'warn'); return; }
      await applyImport(res, importLog);
    } catch (e) {
      console.error(e);
      importLog(e.message || String(e), 'err');
    } finally {
      busy(null);
      refresh();
    }
  }

  async function importFolder(files) {
    const backups = importers.findBackups(files);
    if (!backups.length) {
      // Not a backup: treat as a folder of loose files (e.g. several WhatsApp exports).
      const loose = files.filter((f) => /\.(zip|txt|xml|db|sqlite|sqlitedb|storedata)$/i.test(f.name));
      if (!loose.length) { importLog('No iPhone backup was found in that folder. Pick the folder that contains Manifest.db (or the whole Backup folder).', 'err'); return; }
      return importFiles(loose);
    }
    for (const b of backups) await runImport((p) => importers.importBackup(b, p, askPassword));
  }

  async function importFiles(files) {
    const askMe = (senders, title) => (senders.length ? choose('Which one is you?', `In "${title}", pick your own name so your messages show on the right.`, senders.slice(0, 12)) : Promise.resolve(null));
    for (const f of files) await runImport((p) => importers.importFile(f, askMe, p));
  }

  /* ------------------------------------------------------------ export */

  function currentItems() {
    if (S.view === 'timeline') return { items: timelineItems(), title: $('tlPerson').value ? `Messages and calls with ${nameOf($('tlPerson').value)}` : 'Timeline of all messages and calls', showConv: true };
    if (S.view === 'evidence') return { items: evidenceItems(), title: 'Evidence: starred messages and calls', showConv: true };
    const c = S.convs.get(S.convId);
    return { items: c ? threadItems() : [], title: c ? `${kindLabel(c.kind)} messages ${c.isGroup ? 'in' : 'with'} ${convTitle(c)}` : 'Messages', showConv: false };
  }

  function openExport() {
    const cur = currentItems();
    if (S.view === 'sources' || (!cur.items.length && !S.exhibits.size)) { toast('Open a conversation, the timeline or the evidence list first.'); return; }
    const starredInView = cur.items.filter((it) => (annOf(it.id) || {}).star).length;
    $('exScopeView').textContent = `${cur.title} – ${cur.items.length.toLocaleString()} items as currently filtered`;
    $('exScopeStar').textContent = `Only the starred items in that list – ${starredInView.toLocaleString()} items`;
    const form = $('exportForm');
    form.from.value = ''; form.to.value = '';
    form.scope.value = 'view';
    $('dlgExport').returnValue = '';
    $('dlgExport').showModal();
  }

  async function doExport(kind) {
    const form = $('exportForm');
    const cur = currentItems();
    let items = cur.items;
    const starredOnly = form.scope.value === 'starred';
    if (starredOnly) items = items.filter((it) => (annOf(it.id) || {}).star);
    items = applyFilters(items, { from: form.from.value, to: form.to.value });
    if (!items.length) { toast('Nothing to export with those choices.'); return; }
    const srcIds = new Set(items.map((i) => i.sourceId));
    const ctx = {
      label, convTitle: itemConvTitle, exhibit: (id) => S.exhibits.get(id), ann: annOf, attUrl, caseInfo: S.caseInfo,
      sources: S.sources.filter((s) => srcIds.has(s.id)), title: cur.title + (starredOnly ? ' (starred only)' : ''), showConv: cur.showConv,
      scopeText: form.from.value || form.to.value ? `limited to ${form.from.value || 'start'} – ${form.to.value || 'end'}` : '',
    };
    if (kind === 'csv') { exporter.csv(items, {}, ctx); return; }
    busy('Preparing PDF…');
    await nextFrame();
    try {
      await exporter.printPdf(items, {
        layout: form.layout.value, images: form.images.checked, notes: form.notes.checked, numbers: form.numbers.checked,
        receipts: form.receipts.checked, cover: form.cover.checked,
      }, ctx);
    } finally { busy(null); }
  }

  /* ------------------------------------------------------------ events */

  function bind() {
    document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => setView(t.dataset.view)));
    const openImport = () => { $('importLog').innerHTML = ''; $('dlgImport').showModal(); };
    $('btnImport').onclick = openImport;
    $('btnImport2').onclick = openImport;
    document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => b.closest('dialog').close()));

    $('inFolder').addEventListener('change', async (e) => { const f = [...e.target.files]; e.target.value = ''; if (f.length) await importFolder(f); });
    $('inFiles').addEventListener('change', async (e) => { const f = [...e.target.files]; e.target.value = ''; if (f.length) await importFiles(f); });
    const dz = $('dropZone');
    dz.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('over'); });
    dz.addEventListener('dragleave', () => dz.classList.remove('over'));
    dz.addEventListener('drop', async (e) => {
      e.preventDefault(); dz.classList.remove('over');
      const files = await droppedFiles(e.dataTransfer);
      if (files.some((f) => /(^|\/)Manifest\.db$/.test(f.relativePath || ''))) await importFolder(files); else await importFiles(files);
    });

    $('convSearch').addEventListener('input', debounce(renderConvList, 200));
    $('convKind').addEventListener('change', renderConvList);
    $('convList').addEventListener('click', (e) => { const c = e.target.closest('[data-conv]'); if (c) openConv(c.dataset.conv); });
    const rt = debounce(() => { S.threadLimit = PAGE; renderThread(); }, 250);
    ['fFrom', 'fTo', 'fStarred', 'fTag'].forEach((id) => $(id).addEventListener('change', rt));
    $('fText').addEventListener('input', rt);
    $('fClear').onclick = () => { ['fFrom', 'fTo', 'fText'].forEach((k) => { $(k).value = ''; }); $('fStarred').checked = false; $('fTag').value = ''; rt(); };

    const rtl = debounce(() => { S.tlLimit = PAGE; renderTimeline(); }, 250);
    ['tlPerson', 'tlFrom', 'tlTo', 'tlMsgs', 'tlCalls', 'tlStarred'].forEach((id) => $(id).addEventListener('change', rtl));
    $('tlText').addEventListener('input', rtl);
    $('evTag').addEventListener('change', renderEvidence);

    // Clicks inside message lists and detail panels.
    document.addEventListener('click', async (e) => {
      const star = e.target.closest('[data-star]');
      if (star) {
        e.stopPropagation();
        const id = star.dataset.star;
        await saveAnn(id, { star: !(annOf(id) || {}).star });
        if (S.view === 'evidence') renderEvidence(); else updateItemDom(id);
        renderDetail();
        return;
      }
      const fileLink = e.target.closest('a.file[data-att]');
      if (fileLink && fileLink.getAttribute('href') === '#') { e.preventDefault(); await hydrate(fileLink); if (fileLink.getAttribute('href') !== '#') fileLink.click(); return; }
      if (e.target.id === 'threadMore') { S.threadLimit += PAGE; renderThread(true); return; }
      if (e.target.id === 'tlMore') { S.tlLimit += PAGE; renderTimeline(true); return; }
      if (e.target.id === 'btnRename') return rename();
      if (e.target.id === 'btnBack') { $('view-conversations').classList.remove('show-thread', 'show-filters'); S.selected = null; renderDetail(); return; }
      if (e.target.id === 'btnFilters') { $('view-conversations').classList.toggle('show-filters'); return; }
      if (e.target.id === 'dClose') { S.selected = null; document.querySelectorAll('.messages .selected').forEach((el) => el.classList.remove('selected')); renderDetail(); return; }
      if (e.target.id === 'btnExportThread') return openExport();
      if (e.target.id === 'btnStarShown' || e.target.id === 'btnUnstarShown') {
        const on = e.target.id === 'btnStarShown';
        const items = threadItems().filter((m) => !(m.flags && m.flags.system));
        if (items.length > 50 && !(await ask(`${on ? 'Star' : 'Unstar'} all ${items.length.toLocaleString()} messages shown?`, on ? 'Every one of them becomes a numbered exhibit.' : '', { ok: on ? 'Star all' : 'Unstar all' }))) return;
        busy('Updating…');
        for (const m of items) {
          const a = Object.assign({ id: m.id, star: false, tags: [], note: '' }, annOf(m.id), { star: on });
          if (!a.star && !a.tags.length && !a.note) S.ann.delete(m.id); else S.ann.set(m.id, a);
        }
        await store.putMany('annotations', items.map((m) => annOf(m.id)).filter(Boolean));
        await store.delMany('annotations', items.filter((m) => !annOf(m.id)).map((m) => m.id));
        renumber(); busy(null); renderThread(true);
        return;
      }
      if (e.target.id === 'dOpenConv') { openItem(S.selected); return; }
      const rs = e.target.closest('[data-remove-source]');
      if (rs) return removeSource(rs.dataset.removeSource);
      const item = e.target.closest('.messages [data-id]');
      if (item && !e.target.closest('a, video, audio')) {
        const prev = S.selected;
        S.selected = item.dataset.id;
        document.querySelectorAll('.messages .selected').forEach((el) => el.classList.remove('selected'));
        item.classList.add('selected');
        if (prev !== S.selected) renderDetail();
      }
    });

    const saveDetail = debounce(async () => {
      if (!S.selected) return;
      const tags = $('dTags') ? $('dTags').value.split(',').map((t) => t.trim()).filter(Boolean) : [];
      const note = $('dNote') ? $('dNote').value : '';
      await saveAnn(S.selected, { tags: [...new Set(tags)], note });
      updateItemDom(S.selected);
      renderTagSelects();
    }, 500);
    document.addEventListener('input', (e) => { if (e.target.id === 'dTags' || e.target.id === 'dNote') saveDetail(); });

    $('btnCase').onclick = openCaseDialog;
    $('dlgCase').addEventListener('close', async () => {
      if ($('dlgCase').returnValue !== 'save') return;
      const f = $('caseForm');
      const info = {};
      for (const el of f.elements) {
        if (!el.name) continue;
        if (el.type === 'checkbox') info[el.name] = el.checked;
        else if (el.type === 'select-multiple') info[el.name] = [...el.selectedOptions].map((o) => o.value);
        else info[el.name] = el.value.trim();
      }
      // A different other party makes an earlier "asked them to stop" answer meaningless.
      if (JSON.stringify(info.otherKeys || []) !== JSON.stringify(S.caseInfo.otherKeys || [])) Object.assign(info, { stopItemId: '', stopManual: '', stopHow: '' });
      await saveCaseInfo(info);
      refresh();
    });

    // Quick exit: leave to a neutral page immediately (button, or Esc pressed twice).
    const quickExit = () => { try { document.body.innerHTML = ''; } catch (e) { /* ignore */ } window.location.replace('https://www.google.com/search?q=weather+today'); };
    $('btnExit').onclick = quickExit;
    let lastEsc = 0;
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      const now = Date.now();
      if (now - lastEsc < 800) quickExit();
      lastEsc = now;
    });

    $('btnExport').onclick = openExport;
    $('dlgExport').addEventListener('close', () => {
      const v = $('dlgExport').returnValue;
      if (v === 'pdf' || v === 'csv') doExport(v);
    });

    $('btnWipe').onclick = async () => {
      if (!(await ask('Delete all ThreadKeeper data?', 'Every imported message, call, attachment, star, tag, note, incident and case detail is deleted from this browser. This cannot be undone. Your phone and its backup are not affected.', { ok: 'Delete everything', danger: true }))) return;
      await store.clearAll();
      S.session.clear(); S.urls.forEach((u) => URL.revokeObjectURL(u)); S.urls.clear(); S.convId = null;
      await loadAll(); refresh(); toast('All data deleted.');
    };
  }

  async function rename() {
    const c = S.convs.get(S.convId);
    if (!c) return;
    const cur = convTitle(c);
    const v = await ask(c.isGroup ? 'Name this group conversation' : 'Name this person', c.isGroup ? '' : 'The name is used everywhere this person appears. Clear it to go back to the name from the import.', { input: cur, inputLabel: 'Name', ok: 'Save' });
    if (v == null) return;
    if (c.isGroup) { if (v.trim()) S.overrides.titles[c.id] = v.trim(); else delete S.overrides.titles[c.id]; }
    else { const k = c.participants[0].key; if (v.trim()) S.overrides.names[k] = v.trim(); else delete S.overrides.names[k]; }
    await store.put('settings', S.overrides, 'overrides');
    renderConvList(); renderThread(true);
  }

  /** Read files (and folders, recursively) from a drag-and-drop. */
  async function droppedFiles(dt) {
    const out = [];
    const entries = [...dt.items].map((i) => (i.webkitGetAsEntry ? i.webkitGetAsEntry() : null)).filter(Boolean);
    if (!entries.length) return [...dt.files];
    const walk = async (entry, path) => {
      if (entry.isFile) {
        const f = await new Promise((r, j) => entry.file(r, j));
        f.relativePath = path + f.name; out.push(f);
      } else if (entry.isDirectory) {
        const reader = entry.createReader();
        let batch;
        do {
          batch = await new Promise((r, j) => reader.readEntries(r, j));
          for (const ch of batch) await walk(ch, `${path}${entry.name}/`);
        } while (batch.length);
      }
    };
    busy('Reading dropped folder…');
    for (const e of entries) await walk(e, '');
    busy(null);
    return out;
  }

  /* ------------------------------------------------------------ start */

  async function start() {
    bind();
    try { await loadAll(); } catch (e) { console.error(e); toast('Could not open local storage: ' + e.message); }
    refresh();
  }

  function openItem(id) {
    const it = getItem(id);
    if (!it || it._call) { setView('timeline'); return; }
    setView('conversations'); openConv(it.convId); S.selected = it.id; S.threadLimit = Infinity; renderThread(); renderDetail();
    const el = document.querySelector(`#messages [data-id="${CSS.escape(it.id)}"]`);
    if (el) el.scrollIntoView({ block: 'center' });
  }

  function openCaseDialog() {
    const f = $('caseForm');
    const sel = f.otherKeys;
    const chosen = new Set(S.caseInfo.otherKeys || []);
    sel.innerHTML = people().map((p) => `<option value="${esc(p.key)}"${chosen.has(p.key) ? ' selected' : ''}>${esc(nameOf(p.key, p.raw))}${nameOf(p.key, p.raw) !== prettyHandle(p.raw) ? ` (${esc(prettyHandle(p.raw))})` : ''} – ${p.n.toLocaleString()}</option>`).join('');
    for (const el of f.elements) {
      if (!el.name || el.name === 'otherKeys') continue;
      if (el.type === 'checkbox') el.checked = !!S.caseInfo[el.name];
      else el.value = S.caseInfo[el.name] || (el.tagName === 'SELECT' ? el.options[0].value : '');
    }
    $('dlgCase').returnValue = '';
    $('dlgCase').showModal();
  }

  window.TK.app = { S, start };
  if (window.TK.caseUI) {
    window.TK.caseUI.init({
      S, getItem, nameOf, label, convTitle, annOf, saveAnn, saveCaseInfo, attUrl, busy, toast, me, hydrate, openItem, choose, ask, openCaseDialog,
      refreshItem: (id) => { if (S.view !== 'case') updateItemDom(id); }, renderDetail: () => { if (S.view !== 'case') renderDetail(); },
    });
  }
  start();
})();
