/* ThreadKeeper – case builder: behaviour review, patterns, incidents, and the solicitor brief. */
(function () {
  'use strict';
  const { esc, fmt, legal, store, isViewableImage } = window.TK;
  const { CATEGORIES, LAWS, byId } = legal;
  let A = null; // API from app.js
  const C = { open: null, show: 'suggested', limit: 50, scanCache: null, scanKey: '', stopLimit: 5 };
  const $ = (id) => document.getElementById(id);

  /* ------------------------------------------------------------ who is the other party */

  function ci() { return A.S.caseInfo || {}; }
  function otherKeys() { return new Set((ci().otherKeys || []).filter(Boolean)); }
  function otherName() {
    const c = ci();
    if (c.otherName) return c.otherName;
    const k = [...otherKeys()][0];
    return k ? A.nameOf(k) : 'the other party';
  }

  /** When the user asked for contact to stop. Only ever a date the user confirmed: a message they picked, or a date they typed. */
  function stopInfo() {
    const c = ci();
    if (c.stopItemId) {
      const it = A.getItem(c.stopItemId);
      if (it) return { ts: it.ts, item: it };
    }
    if (c.stopManual) {
      const t = new Date(c.stopManual).getTime();
      if (!isNaN(t)) return { ts: t, how: c.stopHow || '' };
    }
    return null;
  }

  function hasOrder(c) { return !!c.orderType && c.orderType !== 'None'; }
  /** Who the order binds: 'them', 'me', 'both', or '' when the user has not said who it protects. */
  function orderRespondent(c) {
    if (!hasOrder(c)) return '';
    return { me: 'them', them: 'me', both: 'both' }[c.orderProtects] || '';
  }

  /** Options for the contact pattern analysis, built in one place so the screen and the brief always agree. */
  function analysisOpts() {
    const c = ci();
    const stop = stopInfo();
    return {
      order: { served: hasOrder(c) ? c.orderServed : null, respondent: orderRespondent(c) },
      confirmed: new Map([...A.S.ann].filter(([, a]) => (a.cats || []).length).map(([id, a]) => [id, a.cats])),
      stopTs: stop ? stop.ts : null,
      from: /^\d{4}-\d{2}-\d{2}$/.test(c.patternsFrom || '') ? c.patternsFrom : null,
    };
  }

  /** Conversations with the other party: one-to-one threads with them, and groups they are in. */
  function partyConvs() {
    const keys = otherKeys();
    const out = new Map();
    for (const c of A.S.convs.values()) {
      if (c.participants.some((p) => keys.has(p.key))) out.set(c.id, c);
    }
    return out;
  }

  function isTheirs(it) {
    const keys = otherKeys();
    if (it._call) return it.direction === 'incoming' && keys.has(it.key);
    if (it.fromMe || (it.flags && it.flags.system)) return false;
    const c = A.S.convs.get(it.convId);
    if (!c) return false;
    return c.isGroup ? keys.has(it.senderKey) : c.participants.some((p) => keys.has(p.key));
  }

  /** Every message and call between you and the other party, in time order (group chats: only their messages). */
  function partyItems() {
    const keys = otherKeys();
    if (!keys.size) return [];
    const convs = partyConvs();
    const out = [];
    for (const m of A.S.msgs) {
      const c = convs.get(m.convId);
      if (!c) continue;
      if (c.isGroup && !(keys.has(m.senderKey))) continue;
      out.push(m);
    }
    for (const call of A.S.calls) if (keys.has(call.key)) out.push(call);
    return out.sort((a, b) => a.ts - b.ts);
  }

  /* ------------------------------------------------------------ behaviour scan */

  /**
   * Possible indicators for review. Scans the other party's messages, or all received messages if none is chosen.
   * Everyday phrases ("where are you") are counted in C.weak and only listed when they come in a run without a reply.
   */
  function scan() {
    const keys = otherKeys();
    const key = `${A.S.msgs.length}|${[...keys].join()}`;
    if (C.scanCache && C.scanKey === key) return C.scanCache;
    const res = { hits: new Map(), weak: {} }; // hits: id → [{cat, match, run?}]
    const include = (m) => !m.fromMe && (!keys.size || isTheirs(m));
    for (const list of A.S.byConv.values()) legal.scanThread(list, include, (m) => m.fromMe, res);
    C.scanCache = res.hits; C.scanKey = key; C.weak = res.weak;
    return res.hits;
  }
  function weakStats(catId) { scan(); return (C.weak || {})[catId] || null; }

  /* ------------------------------------------------------------ the user's own side (shown on screen only, never printed) */

  /** One-to-one conversations with the other party. Group chats are left out: messages there are not addressed to them alone. */
  function directLists() {
    const convs = partyConvs();
    return [...A.S.byConv].filter(([id]) => convs.has(id) && !convs.get(id).isGroup).map(([, list]) => list);
  }

  /** The same scan, run on the user's own messages to the other party, plus requests the other party made about contact. */
  function ownSide() {
    const keys = otherKeys();
    const key = `${A.S.msgs.length}|${A.S.calls.length}|${[...keys].join()}`;
    if (C.ownCache && C.ownKey === key) return C.ownCache;
    const res = { hits: new Map(), weak: {}, sent: 0, requests: [] };
    for (const list of directLists()) {
      legal.scanThread(list, (m) => m.fromMe, (m) => isTheirs(m), res);
      for (const m of list) {
        if (m.fromMe && !legal.isReaction(m) && !(m.flags && m.flags.system)) res.sent++;
        else if (isTheirs(m) && !legal.isReaction(m) && legal.isContactRequest(m.text)) res.requests.push(m);
      }
    }
    // How much the user sent after each request, to the end of the records.
    const mine = directLists().flat().filter((m) => m.fromMe && !legal.isReaction(m) && !(m.flags && m.flags.system)).map((m) => m.ts);
    const myCalls = A.S.calls.filter((c) => keys.has(c.key) && c.direction === 'outgoing').map((c) => c.ts);
    res.requests.sort((a, b) => a.ts - b.ts);
    res.after = new Map(res.requests.map((r) => [r.id, { msgs: mine.filter((t) => t > r.ts).length, calls: myCalls.filter((t) => t > r.ts).length }]));
    C.ownCache = res; C.ownKey = key;
    return res;
  }

  function ownSideHtml() {
    const keys = otherKeys();
    const name = esc(otherName());
    let h = `<section class="csec ownsec"><h2>5. How the other side may read this thread</h2>
      <p class="muted">${keys.size ? name : 'The other party'} has the same messages and can put them in front of a court. Before you rely on a thread, look at how your own side reads. <b>This section is only shown on screen. It is never printed, exported or added to the brief.</b></p>`;
    if (!keys.size) return `${h}<p class="muted">Choose the other party in your case details first.</p></section>`;
    const own = ownSide();
    const byCat = CATEGORIES.map((cat) => ({ cat, items: [...own.hits].filter(([, hs]) => hs.some((x) => x.cat === cat.id)).map(([id, hs]) => ({ it: A.getItem(id), match: hs.find((x) => x.cat === cat.id).match })).filter((x) => x.it).sort((a, b) => a.it.ts - b.it.ts) })).filter((x) => x.items.length);
    const weakTotal = Object.values(own.weak).reduce((n, w) => n + w.total, 0);
    h += `<h3>Your own messages, checked the same way</h3>
      <p class="small">The same word matching was run on the ${own.sent.toLocaleString()} messages you sent ${name} one to one. ${own.hits.size ? `<b>${own.hits.size.toLocaleString()}</b> matched.` : 'None matched.'} A match is not a finding. Read each one in its conversation, as the other side will.${weakTotal ? ` Everyday phrases such as “where are you” appeared ${weakTotal.toLocaleString()} times and are not listed.` : ''}</p>
      ${byCat.map(({ cat, items }) => `<details class="owncat"><summary><b>${esc(cat.label)}</b> (${items.length})</summary>
        ${items.slice(0, 30).map(({ it, match }) => `<div class="ownrow"><span class="muted small">${esc(fmt.dateTime(it.ts))}</span><div class="rtext">${highlight((it.text || '').slice(0, 500), match)}</div><button class="btn small" data-owngoto="${esc(it.id)}">Open in conversation</button></div>`).join('')}
        ${items.length > 30 ? `<p class="small muted">${items.length - 30} more not shown. Search the conversation to find them.</p>` : ''}</details>`).join('')}
      <h3>Requests ${name} made about contact</h3>`;
    if (!own.requests.length) h += `<p class="small muted">No message from ${name} asking you to stop contact, or to use email, an app or lawyers, was found by word matching. That does not mean none was made.</p>`;
    else {
      h += `<p class="small">${own.requests.length} message${own.requests.length > 1 ? 's' : ''} from ${name} may be a request to stop contact or to use another channel. If you kept messaging afterwards, the other side may present that as repeated contact. Tell your solicitor, and be ready to explain why the contact was needed (for example arranging time with children).</p>
        ${own.requests.slice(0, 15).map((r) => { const a = own.after.get(r.id); return `<div class="ownrow"><span class="muted small">${esc(fmt.dateTime(r.ts))}</span><div class="rtext">${esc((r.text || '').slice(0, 500))}</div>
          <div class="small">After this you sent <b>${a.msgs.toLocaleString()}</b> message${a.msgs === 1 ? '' : 's'}${a.calls ? ` and made <b>${a.calls.toLocaleString()}</b> call${a.calls === 1 ? '' : 's'}` : ''}.</div><button class="btn small" data-owngoto="${esc(r.id)}">Open in conversation</button></div>`; }).join('')}
        ${own.requests.length > 15 ? `<p class="small muted">${own.requests.length - 15} more not shown.</p>` : ''}`;
    }
    return `${h}</section>`;
  }

  /** How many messages still carry a suggestion the user has neither confirmed nor marked not relevant. */
  function unreviewedCount() {
    let n = 0;
    for (const [id, hits] of scan()) {
      const done = new Set([...confirmedCats(id), ...dismissedCats(id)]);
      if (hits.some((h) => !done.has(h.cat))) n++;
    }
    return n;
  }

  /** Size of the run of everyday phrases this message belongs to for a category (0 when it matched on its own wording). */
  function runOf(id, catId) { const h = (scan().get(id) || []).find((x) => x.cat === catId); return h && h.run ? h.run : 0; }

  function confirmedCats(id) { return (A.annOf(id) || {}).cats || []; }
  function dismissedCats(id) { return (A.annOf(id) || {}).dismissed || []; }

  /** For one category: suggested (not yet reviewed), confirmed and dismissed items. */
  function categoryItems(catId) {
    const hits = scan();
    const res = { suggested: [], confirmed: [], dismissed: [] };
    const seen = new Set();
    for (const [id, h] of hits) {
      const hit = h.find((x) => x.cat === catId);
      if (!hit) continue;
      const it = A.getItem(id);
      if (!it) continue;
      seen.add(id);
      if (confirmedCats(id).includes(catId)) res.confirmed.push({ it, match: hit.match });
      else if (dismissedCats(id).includes(catId)) res.dismissed.push({ it, match: hit.match });
      else res.suggested.push({ it, match: hit.match });
    }
    for (const [id, a] of A.S.ann) {
      if (seen.has(id) || !(a.cats || []).includes(catId)) continue;
      const it = A.getItem(id);
      if (it) res.confirmed.push({ it, match: null });
    }
    for (const k of Object.keys(res)) res[k].sort((a, b) => a.it.ts - b.it.ts);
    return res;
  }

  async function setCat(id, catId, on) {
    const cats = new Set(confirmedCats(id));
    const dismissed = new Set(dismissedCats(id));
    if (on) { cats.add(catId); dismissed.delete(catId); } else { cats.delete(catId); dismissed.add(catId); }
    const patch = { cats: [...cats], dismissed: [...dismissed] };
    if (on) patch.star = true; // confirmed behaviour becomes evidence with an exhibit number
    await A.saveAnn(id, patch);
  }

  /* ------------------------------------------------------------ incidents */

  async function saveIncident(inc) {
    A.S.incidents.set(inc.id, inc);
    await store.put('incidents', inc);
  }
  async function deleteIncident(id) {
    A.S.incidents.delete(id);
    await store.del('incidents', id);
  }
  function incidentsSorted() { return [...A.S.incidents.values()].sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.time || '').localeCompare(b.time || '')); }
  function incidentsFor(itemId) { return incidentsSorted().filter((i) => (i.itemIds || []).includes(itemId)); }

  function ensureIncidentDialog() {
    if ($('dlgIncident')) return;
    const d = document.createElement('dialog');
    d.id = 'dlgIncident';
    d.className = 'dlg wide';
    d.innerHTML = `<h2 id="incHead">Incident</h2>
      <form method="dialog" class="form" id="incForm">
        <label>Short title <input name="title" required placeholder="e.g. Threatened to keep the children after handover"></label>
        <div class="grid2"><label>Date <input type="date" name="date" required></label><label>Time (if known) <input type="time" name="time"></label></div>
        <fieldset><legend>Type of behaviour</legend><div class="catgrid">${CATEGORIES.map((c) => `<label class="chk"><input type="checkbox" name="cat" value="${c.id}"> ${esc(c.label)}</label>`).join('')}
          <label class="chk"><input type="checkbox" name="cat" value="physical"> Physical violence (in person)</label>
          <label class="chk"><input type="checkbox" name="cat" value="other"> Other</label></div></fieldset>
        <label>What happened, in your own words <textarea name="description" rows="5" placeholder="Who, what, where, what was said or done. Stick to facts you saw, heard or experienced."></textarea></label>
        <label>Effect on you or the children <textarea name="impact" rows="3" placeholder="e.g. I was afraid to go home; the children were present and upset."></textarea></label>
        <label class="chk"><input type="checkbox" name="childrenPresent"> Children were present or affected</label>
        <div class="grid2"><label>Reported to (police, doctor, school…) <input name="reported"></label><label>Report / reference number <input name="reference"></label></div>
        <label>Witnesses or other evidence (photos, medical records, bank statements) <input name="witnesses"></label>
        <p class="muted small" id="incLinked"></p>
        <div class="dlg-actions"><button class="btn danger" value="delete" id="incDelete" formnovalidate>Delete</button><span style="flex:1"></span><button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="save">Save incident</button></div>
      </form>`;
    document.body.appendChild(d);
  }

  /** Open the incident editor. Resolves when saved/cancelled. */
  function editIncident(inc) {
    ensureIncidentDialog();
    const d = $('dlgIncident');
    const f = $('incForm');
    const isNew = !A.S.incidents.has(inc.id);
    $('incHead').textContent = isNew ? 'New incident' : 'Edit incident';
    for (const n of ['title', 'date', 'time', 'description', 'impact', 'reported', 'reference', 'witnesses']) f[n].value = inc[n] || '';
    f.childrenPresent.checked = !!inc.childrenPresent;
    for (const cb of f.querySelectorAll('[name=cat]')) cb.checked = (inc.cats || []).includes(cb.value);
    $('incLinked').textContent = (inc.itemIds || []).length ? `${inc.itemIds.length} message(s) or call(s) linked to this incident.` : 'No messages linked yet. Use “Add to incident” on any message.';
    $('incDelete').classList.toggle('hidden', isNew);
    d.returnValue = '';
    return new Promise((resolve) => {
      d.onclose = async () => {
        if (d.returnValue === 'save') {
          const out = Object.assign({}, inc);
          for (const n of ['title', 'date', 'time', 'description', 'impact', 'reported', 'reference', 'witnesses']) out[n] = f[n].value.trim();
          out.childrenPresent = f.childrenPresent.checked;
          out.cats = [...f.querySelectorAll('[name=cat]:checked')].map((x) => x.value);
          out.updatedAt = Date.now();
          await saveIncident(out);
          resolve(out);
        } else if (d.returnValue === 'delete') {
          if (await A.ask('Delete this incident?', 'The messages stay. Only the incident record is removed.', { ok: 'Delete', danger: true })) await deleteIncident(inc.id);
          resolve(null);
        } else resolve(null);
      };
      d.showModal();
    });
  }

  function newIncidentFrom(it) {
    const d = it ? new Date(it.ts) : new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return {
      id: `inc:${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      title: '', date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, time: it ? `${pad(d.getHours())}:${pad(d.getMinutes())}` : '',
      cats: it ? confirmedCats(it.id).slice() : [], itemIds: it ? [it.id] : [], createdAt: Date.now(),
    };
  }

  /* ------------------------------------------------------------ detail panel extras */

  function detailHtml(it) {
    if (!it) return '';
    const cats = confirmedCats(it.id);
    const sugg = (scan().get(it.id) || []).map((h) => h.cat);
    const incs = incidentsFor(it.id);
    return `<div class="dsec"><h4>Behaviour (for your case)</h4>
      <div class="catlist">${CATEGORIES.map((c) => `<label class="chk small"><input type="checkbox" data-setcat="${c.id}" ${cats.includes(c.id) ? 'checked' : ''}> ${esc(c.label)}${sugg.includes(c.id) && !cats.includes(c.id) ? ' <span class="sugg">suggested</span>' : ''}</label>`).join('')}</div>
      <h4>Incident</h4>
      ${incs.map((i) => `<div class="small">• <a href="#" data-editinc="${esc(i.id)}">${esc(i.title || 'Untitled incident')}</a> (${esc(i.date)}) <button class="icon-btn" data-unlinkinc="${esc(i.id)}" title="Remove from incident">✕</button></div>`).join('')}
      <select id="dIncident"><option value="">Add to incident…</option><option value="__new">+ New incident from this ${it._call ? 'call' : 'message'}</option>${incidentsSorted().filter((i) => !incs.includes(i)).map((i) => `<option value="${esc(i.id)}">${esc(i.date)} – ${esc(i.title || 'Untitled')}</option>`).join('')}</select>
    </div>`;
  }

  /* ------------------------------------------------------------ case view */

  function render() {
    const box = $('caseBody');
    if (!box) return;
    const c = ci();
    const keys = otherKeys();
    const orderDesc = describeOrder(c);
    let h = '';

    h += `<section class="csec safety"><div><b>Your safety comes first.</b> If you are in danger call <b>000</b>. ${legal.SUPPORT.slice(1).map((s) => `${esc(s.name)} <b>${esc(s.phone)}</b>`).join(' · ')}.
      <div class="small">Anyone who uses this device and browser can open ThreadKeeper and see what you have imported. Use <b>Quick exit</b> (or press Esc twice) to leave fast, and use <b>Sources → Delete all data</b> when you have finished.</div></div></section>`;

    // 1. Set-up
    h += `<section class="csec"><h2>1. Your case</h2>
      <div class="kv">
        <div><span>Other party</span><b>${keys.size ? esc(otherName()) + ` <span class="muted small">(${[...keys].map((k) => esc(k)).join(', ')})</span>` : '<span class="warnc">Not chosen yet</span>'}</b></div>
        <div><span>Relationship</span><b>${esc(c.relationship || '—')}</b></div>
        <div><span>Matter</span><b>${esc(c.matterType || '—')}</b></div>
        <div><span>Children</span><b>${esc(c.children || '—')}</b></div>
        <div><span>Protection order</span><b>${esc(orderDesc)}</b></div>
      </div>
      <p><button class="btn primary" id="caseEdit">Edit case details</button> ${keys.size ? '' : '<span class="warnc small">Choose the other party so ThreadKeeper can focus on their messages and contact patterns.</span>'}</p></section>`;

    // 2. Behaviour review
    const catRows = CATEGORIES.map((cat) => ({ cat, r: categoryItems(cat.id) }));
    h += `<section class="csec"><h2>2. Review possible behaviours</h2>
      <p class="muted">ThreadKeeper has searched ${keys.size ? `${esc(otherName())}’s messages` : 'all messages you received'} for wording that can be associated with domestic and family violence. These are <b>suggestions only</b>: confirm the ones that are genuinely what they look like, and mark the rest “not relevant”. Confirmed messages are starred and become numbered exhibits. You can also tick categories on any message yourself in its details panel.</p>
      <div class="catcards">${catRows.map(({ cat, r }) => `<button class="catcard${C.open === cat.id ? ' on' : ''}" data-opencat="${cat.id}">
        <b>${esc(cat.label)}</b><span>${r.suggested.length ? `<em>${r.suggested.length} to review</em>` : ''}${r.confirmed.length ? `<strong>${r.confirmed.length} confirmed</strong>` : ''}${!r.suggested.length && !r.confirmed.length ? (weakStats(cat.id) ? `${weakStats(cat.id).total.toLocaleString()} everyday phrases counted` : 'None found') : ''}</span></button>`).join('')}</div>
      ${C.open ? reviewHtml(C.open) : ''}</section>`;

    // 3. Patterns
    h += `<section class="csec"><h2>3. Contact patterns</h2>${keys.size ? patternsHtml() : '<p class="muted">Choose the other party in your case details to see contact patterns.</p>'}</section>`;

    // 4. Incidents
    const incs = incidentsSorted();
    h += `<section class="csec"><h2>4. Incidents and chronology</h2>
      <p class="muted">Record each incident in your own words: what happened, when, the effect on you or the children, and who it was reported to. Link the messages and calls that relate to it (use “Add to incident” on any message). Include incidents that happened in person, not only in messages.</p>
      <p><button class="btn" id="incNew">+ Add an incident</button></p>
      ${incs.length ? `<div class="inclist">${incs.map((i) => `<div class="inc"><div><b>${esc(fmt.shortDate(new Date(i.date + 'T00:00:00').getTime()))}${i.time ? ' ' + esc(fmt.time(new Date(`${i.date}T${i.time}`).getTime())) : ''}</b> · <a href="#" data-editinc="${esc(i.id)}">${esc(i.title || 'Untitled incident')}</a></div>
        <div class="small muted">${(i.cats || []).map(catLabel).map(esc).join(' · ')}${(i.itemIds || []).length ? ` · ${i.itemIds.length} linked item(s)` : ''}${i.childrenPresent ? ' · children present/affected' : ''}${i.reported ? ` · reported to ${esc(i.reported)}` : ''}</div>
        ${i.description ? `<div class="small">${esc(i.description.slice(0, 220))}${i.description.length > 220 ? '…' : ''}</div>` : ''}</div>`).join('')}</div>` : '<p class="muted">No incidents recorded yet.</p>'}</section>`;

    // 5. The user's own side (on screen only)
    h += ownSideHtml();

    // 6. Brief
    h += `<section class="csec"><h2>6. Brief for your solicitor</h2>
      <p class="muted">Creates a structured PDF a lawyer can work from: case summary, chronology, contact patterns, your evidence grouped by behaviour with the relevant law, incidents in your words, and every exhibit shown with the messages around it so nothing is taken out of context. Use <b>Preview brief</b> to read it on screen first. Then finish with “Save as PDF” in the print window, and email or upload it to your solicitor.</p>
      <form id="briefForm" class="form brief-opts">
        <label class="chk"><input type="checkbox" name="patterns" checked> Contact pattern analysis</label>
        <label class="chk"><input type="checkbox" name="laws" checked> Summaries of the relevant law</label>
        <label class="chk"><input type="checkbox" name="images" checked> Pictures in exhibits</label>
        <label class="chk"><input type="checkbox" name="notes" checked> My notes on messages</label>
        <label class="chk declare"><input type="checkbox" name="declared"> I have read every exhibit and incident in this brief, and each one is accurate and is what I say it is</label>
        <p class="small muted">Leave the last box unticked and the brief is marked <b>DRAFT</b> on every page. ${unreviewedCount() ? `<span class="warnc">${unreviewedCount().toLocaleString()} suggestion${unreviewedCount() > 1 ? 's have' : ' has'} not been reviewed yet. Unreviewed suggestions are never included in the brief.</span>` : ''}</p>
        <label>Messages of context before and after each exhibit <select name="context"><option value="0">None</option><option value="2">2</option><option value="3" selected>3</option><option value="5">5</option><option value="10">10</option></select></label>
        <p><button class="btn big" type="button" id="briefPreview">Preview brief</button> <button class="btn primary big" type="button" id="briefPdf">Create solicitor brief (PDF)</button> <button class="btn" type="button" id="chronoCsv">Chronology spreadsheet (CSV)</button></p>
      </form>
      <p class="small muted">${esc(legal.DISCLAIMER)}</p></section>`;

    h += `<section class="csec"><h2>The law these categories refer to</h2><p class="muted small">Plain-English summaries, not the statutory text. Check the current authorised versions: <a href="https://www.legislation.qld.gov.au/view/html/inforce/current/act-2012-005" target="_blank" rel="noopener">Domestic and Family Violence Protection Act 2012 (Qld)</a>, <a href="https://www.legislation.qld.gov.au/view/html/inforce/current/act-1899-009" target="_blank" rel="noopener">Criminal Code (Qld)</a>, <a href="https://www.legislation.gov.au/C2004A00275/latest/text" target="_blank" rel="noopener">Family Law Act 1975 (Cth)</a>.</p>
      ${Object.values(LAWS).map((l) => `<details class="law"><summary><b>${esc(l.cite)}</b> – ${esc(l.title)}</summary><p>${esc(l.summary)}</p></details>`).join('')}</section>`;

    box.innerHTML = h;
    box.querySelectorAll('[data-att]').forEach((el) => A.hydrate(el));
  }

  function catLabel(id) { return byId[id] ? byId[id].label : id === 'physical' ? 'Physical violence' : id === 'other' ? 'Other' : id; }

  function describeOrder(c) {
    if (!hasOrder(c)) return 'None recorded';
    const who = { me: ` protecting me (${otherName()} is the respondent)`, them: ` protecting ${otherName()} (I am the respondent)`, both: ' (cross orders: each of us is a respondent)' }[c.orderProtects] || ' (who it protects has not been recorded)';
    const cond = [c.orderNoContact && 'no contact', c.orderNoApproach && 'no approach', c.orderViaLawyer && 'contact only through lawyers', c.orderChildren && 'contact only to arrange children'].filter(Boolean).join(', ');
    return `${c.orderType}${who}${c.orderServed ? `, served ${fmt.shortDate(new Date(c.orderServed + 'T00:00:00').getTime())}` : ''}${c.orderExpires ? `, ends ${fmt.shortDate(new Date(c.orderExpires + 'T00:00:00').getTime())}` : ''}${cond ? ` (${cond})` : ''}`;
  }

  function highlight(text, match) {
    const t = String(text || '');
    if (!match) return esc(t);
    const i = t.toLowerCase().indexOf(match.toLowerCase());
    if (i < 0) return esc(t);
    return esc(t.slice(0, i)) + '<mark>' + esc(t.slice(i, i + match.length)) + '</mark>' + esc(t.slice(i + match.length));
  }

  function reviewHtml(catId) {
    const cat = byId[catId];
    const r = categoryItems(catId);
    const list = r[C.show] || [];
    const shown = list.slice(0, C.limit);
    return `<div class="review">
      <div class="review-head"><h3>${esc(cat.label)}</h3><span class="muted small">${esc(cat.help)}</span></div>
      <div class="law-refs">${cat.laws.map((l) => `<details class="law"><summary>${esc(LAWS[l].cite)} – ${esc(LAWS[l].title)}</summary><p>${esc(LAWS[l].summary)}</p></details>`).join('')}</div>
      ${weakHtml(catId)}
      <div class="seg">${['suggested', 'confirmed', 'dismissed'].map((k) => `<button class="btn small${C.show === k ? ' primary' : ''}" data-show="${k}">${k === 'suggested' ? 'To review' : k === 'confirmed' ? 'Confirmed' : 'Not relevant'} (${r[k].length})</button>`).join('')}
        ${C.show === 'suggested' && bulkAllowed(r) ? `<span style="flex:1"></span><button class="btn small" data-bulk="${catId}">Confirm all ${r.suggested.length}…</button>` : ''}</div>
      ${shown.length ? shown.map(({ it, match }) => reviewRow(it, match, catId)).join('') : `<p class="muted">Nothing here.</p>`}
      ${list.length > shown.length ? `<p><button class="btn small" data-more="1">Show more (${list.length - shown.length} left)</button></p>` : ''}
    </div>`;
  }

  /**
   * "Confirm all" is only offered for a short list of specific matches. It is never offered when the list is long
   * or includes runs of everyday phrases, because those have to be read one at a time to mean anything.
   */
  const BULK_MAX = 20;
  function bulkAllowed(r) {
    return r.suggested.length > 1 && r.suggested.length <= BULK_MAX && !r.suggested.some(({ it }) => (scan().get(it.id) || []).some((h) => h.run));
  }

  /** Everyday phrases for a category: a count by month, never a list. Runs without a reply are in the review list. */
  function weakHtml(catId) {
    const w = weakStats(catId);
    if (!w) return '';
    const monthName = (k) => new Date(+k.slice(0, 4), +k.slice(5) - 1, 1).toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
    const months = Object.keys(w.months).sort();
    return `<div class="weakbox"><b>${w.total.toLocaleString()} everyday phrase${w.total > 1 ? 's' : ''}</b> such as “where are you” or “why didn’t you answer”.
      These are common between people in regular contact, so they are counted here and not listed one by one.
      A run of ${legal.WEAK_RUN} or more within an hour, with no reply from you in between, is listed below for review. You can still tick this category on any message yourself.
      <details><summary>Count by month</summary><div class="weakmonths">${months.map((k) => `<span>${esc(monthName(k))}: <b>${w.months[k]}</b></span>`).join('')}</div></details></div>`;
  }

  function reviewRow(it, match, catId) {
    const conv = A.S.convs.get(it.convId);
    const ctx = A.S.byConv.get(it.convId) || [];
    const i = ctx.indexOf(it);
    const prev = i > 0 ? ctx[i - 1] : null;
    const next = i >= 0 && i < ctx.length - 1 ? ctx[i + 1] : null;
    const line = (m, cls) => m ? `<div class="rctx ${cls}"><span>${esc(A.label(m))} · ${esc(fmt.dateTime(m.ts))}</span> ${esc((m.text || (m.atts && m.atts.length ? '[attachment]' : '')).slice(0, 200))}</div>` : '';
    const isConf = confirmedCats(it.id).includes(catId);
    const isDis = dismissedCats(it.id).includes(catId);
    const ex = A.S.exhibits.get(it.id);
    return `<div class="rrow" data-rid="${esc(it.id)}">
      ${line(prev, 'before')}
      <div class="rmain"><div class="rmeta">${ex ? `<span class="exhibit">E${ex}</span> ` : ''}<b>${esc(A.label(it))}</b> · ${esc(fmt.dateTime(it.ts))} · ${esc(conv ? A.convTitle(conv) : '')} · ${esc(it.service || '')}</div>
        <div class="rtext">${highlight(it.text, match)}</div>${runOf(it.id, catId) ? `<div class="small muted">One of ${runOf(it.id, catId)} similar messages within an hour with no reply from you.</div>` : ''}</div>
      ${line(next, 'after')}
      <div class="ractions">
        <button class="btn small ${isConf ? 'primary' : ''}" data-confirm="${catId}">${isConf ? '✓ Confirmed' : 'Confirm'}</button>
        <button class="btn small ${isDis ? 'primary' : ''}" data-dismiss="${catId}">${isDis ? 'Marked not relevant' : 'Not relevant'}</button>
        <button class="btn small" data-goto="1">Open in conversation</button>
        <button class="btn small" data-incfrom="1">Add to incident</button>
      </div></div>`;
  }

  function patternsHtml() {
    const items = partyItems();
    const c = ci();
    const an = legal.analyse(items, isTheirs, analysisOpts());
    C.lastAnalysis = an;
    const name = esc(otherName());
    const days = an.first ? Math.max(1, Math.round((an.last - an.first) / legal.DAY)) : 1;
    const tiles = [
      [an.theirs.toLocaleString(), `messages from ${name}`, `${(an.theirs / days).toFixed(1)} a day on average`],
      [an.mine.toLocaleString(), 'messages from you', ''],
      [an.theirCalls.toLocaleString(), `calls from ${name}`, `${an.missedFromThem} missed or unanswered`],
      [an.lateNight.length.toLocaleString(), 'late-night messages', 'between 11pm and 5am'],
      [an.bursts.length.toLocaleString(), 'message bursts', '5 or more in a row without a reply'],
      [an.callBursts.length.toLocaleString(), 'call bursts', '3 or more calls within 30 minutes'],
    ];
    if (an.stop) tiles.push([an.afterStop.length.toLocaleString(), 'contacts after you asked them to stop', `you asked on ${fmt.shortDate(an.stop.ts)}`]);
    const resp = orderRespondent(c);
    const bindsThem = resp === 'them' || resp === 'both';
    const bindsMe = resp === 'me' || resp === 'both';
    if (c.orderServed && bindsThem) tiles.push([an.orderContacts.length.toLocaleString(), `contacts from ${name} since the order was served`, describeOrder(c)]);
    const max = Math.max(1, ...an.monthList.map((m) => Math.max(m.theirs, m.mine)));
    const monthName = (k) => new Date(+k.slice(0, 4), +k.slice(5) - 1, 1).toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
    const periodNote = an.from
      ? `<p class="small">Counted from <b>${esc(fmt.shortDate(an.from))}</b>, the start date in your case details. ${an.excluded.toLocaleString()} earlier messages and calls are still in your records and can be read and starred, but are not counted here.</p>`
      : `<p class="small warnc">These counts cover everything imported${an.first ? `, from ${esc(fmt.shortDate(an.first))} to ${esc(fmt.shortDate(an.last))}` : ''}. If you lived together for part of that time, set a start date in <b>Case details</b> (for example the date you separated). Everyday contact between people who live together says very little.</p>`;
    return `${periodNote}<div class="tiles">${tiles.map(([n, l, s]) => `<div class="tile"><b>${n}</b><span>${l}</span>${s ? `<small>${esc(s)}</small>` : ''}</div>`).join('')}</div>
      ${an.trend ? `<p>Over the last three months, confirmed concerning behaviour is <b>${an.trend}</b> compared with the three months before.</p>` : ''}
      ${stopHtml(an)}
      ${hasOrder(c) && !resp ? '<p class="warnc">You have recorded a protection order but not who it protects. Choose that in <b>Case details</b>. Until then no contact is counted against the order.</p>' : ''}
      ${c.orderServed && bindsThem && an.orderContacts.length ? `<p class="warnc">${an.orderContacts.length} messages or calls from ${name} are dated on or after the day the order was served. Whether any of them breach the order depends on its exact conditions (for example, contact may be allowed to arrange children). Ask your solicitor or police to check them against the order (DFVP Act s 177).</p>` : ''}
      ${bindsMe ? `<div class="ownside"><b>You are a respondent to this order.</b> ${resp === 'me' ? `Messages from ${name} are not counted against it, because the order does not bind them.` : ''}
        ${c.orderServed ? `Since it was served you have sent or made <b>${an.myOrderContacts.length.toLocaleString()}</b> messages or calls to ${name}.` : 'Add the date it was served in Case details to see your own contact since then.'}
        Contact by a respondent that breaches an order is an offence (DFVP Act s 177), so check your own contact against the conditions with your solicitor. This note is only shown on screen. It is not printed in the brief.</div>` : ''}
      <h3>Messages each month</h3>
      <div class="bars">${an.monthList.map((m) => `<div class="bar"><span class="bl">${esc(monthName(m.month))}</span>
        <span class="bt"><i class="them" style="width:${(m.theirs / max) * 100}%"></i></span><span class="bn">${m.theirs}</span>
        <span class="bt"><i class="me" style="width:${(m.mine / max) * 100}%"></i></span><span class="bn">${m.mine}</span>
        <span class="bf">${m.flagged ? `${m.flagged} confirmed` : ''}${m.calls ? ` · ${m.calls} calls` : ''}</span></div>`).join('')}</div>
      <p class="small"><i class="key them"></i> ${name} <i class="key me"></i> you</p>`;
  }

  /** "Contact after you asked them to stop": shows candidates and waits for the user to confirm one. Nothing is counted before that. */
  function stopHtml(an) {
    const name = esc(otherName());
    const stop = stopInfo();
    let h = '<div class="stopbox"><h3>Contact after you asked them to stop</h3>';
    if (stop) {
      const ex = stop.item ? A.S.exhibits.get(stop.item.id) : null;
      const src = stop.item ? `your message of that date${ex ? `, exhibit E${ex}` : ''}` : stop.how ? `as you recorded: ${esc(stop.how)}` : 'a date you entered yourself';
      h += `<p>You confirmed that you asked ${name} to stop contacting you on <b>${esc(fmt.dateTime(stop.ts))}</b> (${src}). Since then there ${an.afterStop.length === 1 ? 'has' : 'have'} been <b>${an.afterStop.length.toLocaleString()}</b> ${an.afterStop.length === 1 ? 'message or call' : 'messages or calls'} from them.</p>
        ${stop.item ? `<div class="stopcand"><span class="muted small">${esc(fmt.dateTime(stop.item.ts))}</span><div>${esc(stop.item.text || '')}</div></div>` : ''}
        <p class="small muted">Repeated contact without consent can be an example of emotional or psychological abuse (DFVP Act s 11). Whether it is depends on the circumstances, for example contact that was needed to arrange time with children. Your solicitor can advise.</p>
        <p><button class="btn small" data-stopclear="1">Change or remove this date</button></p>`;
    } else {
      const cands = an.stopRequests.map(A.getItem).filter(Boolean).sort((a, b) => b.ts - a.ts);
      h += `<p>Nothing is counted here until you confirm when you asked ${name} to stop. ThreadKeeper never picks the date for you, because words like “leave me alone” are often said in passing.</p>`;
      if (cands.length) {
        h += `<p class="small muted">${cands.length} message${cands.length > 1 ? 's' : ''} of yours might be a request to stop contact (newest first). Read ${cands.length > 1 ? 'them' : 'it'} and choose the one that really was, if any.</p>`
          + cands.slice(0, C.stopLimit).map((it) => `<div class="stopcand" data-rid="${esc(it.id)}"><span class="muted small">${esc(fmt.dateTime(it.ts))} · ${esc(A.convTitle(A.S.convs.get(it.convId)))}</span><div>${esc((it.text || '').slice(0, 400))}${(it.text || '').length > 400 ? '…' : ''}</div>
            <div class="ractions"><button class="btn small" data-stopuse="1">This is when I asked them to stop</button><button class="btn small" data-stopgoto="1">Open in conversation</button></div></div>`).join('')
          + (cands.length > C.stopLimit ? `<p><button class="btn small" data-stopmore="1">Show more (${cands.length - C.stopLimit} left)</button></p>` : '');
      } else h += '<p class="small muted">No message of yours with wording like “stop contacting me” or “contact me only through my lawyer” was found.</p>';
      h += `<div class="stopmanual"><span class="small">Or enter it yourself, for example if you asked in person or through a solicitor:</span>
        <div class="row"><input type="datetime-local" id="stopManualWhen" aria-label="Date and time you asked"><input id="stopManualHow" placeholder="How you asked, e.g. by solicitor’s letter" aria-label="How you asked"><button class="btn small" id="stopManualSave" type="button">Use this date</button></div></div>`;
    }
    return h + '</div>';
  }

  /* ------------------------------------------------------------ solicitor brief */

  function chronology() {
    const rows = [];
    const inIncident = new Set();
    for (const inc of incidentsSorted()) {
      (inc.itemIds || []).forEach((id) => inIncident.add(id));
      const exs = (inc.itemIds || []).map((id) => A.S.exhibits.get(id)).filter(Boolean).sort((a, b) => a - b);
      rows.push({ ts: new Date(`${inc.date}T${inc.time || '00:00'}`).getTime(), date: inc.date, time: inc.time ? fmt.time(new Date(`${inc.date}T${inc.time}`).getTime()) : '', what: inc.title + (inc.description ? ` – ${inc.description}` : ''), cats: inc.cats || [], exhibits: exs, kind: 'Incident', reported: inc.reported, reference: inc.reference });
    }
    for (const [id, n] of A.S.exhibits) {
      if (inIncident.has(id)) continue;
      const it = A.getItem(id);
      if (!it) continue;
      const what = it._call ? `${it.direction === 'outgoing' ? 'Call to' : 'Call from'} ${A.label(it)} (${it.duration ? fmt.duration(it.duration) : 'not answered'})`
        : `${A.label(it)} (${it.service}): “${(it.text || '[attachment]').slice(0, 220)}${(it.text || '').length > 220 ? '…' : ''}”`;
      rows.push({ ts: it.ts, what, cats: confirmedCats(id), exhibits: [n], kind: it._call ? 'Call' : 'Message' });
    }
    return rows.sort((a, b) => a.ts - b.ts);
  }

  /** Group exhibits with their surrounding messages, merging overlapping windows in the same conversation. */
  function exhibitBlocks(n) {
    const blocks = [];
    const byConv = new Map();
    for (const [id] of A.S.exhibits) {
      const it = A.getItem(id);
      if (!it) continue;
      if (it._call) { blocks.push({ ts: it.ts, items: [it], exhibitIds: new Set([id]) }); continue; }
      if (!byConv.has(it.convId)) byConv.set(it.convId, []);
      byConv.get(it.convId).push(it);
    }
    for (const [convId, exs] of byConv) {
      const list = A.S.byConv.get(convId) || [];
      const idx = exs.map((e) => list.indexOf(e)).filter((i) => i >= 0).sort((a, b) => a - b);
      let cur = null;
      for (const i of idx) {
        const s = Math.max(0, i - n), e = Math.min(list.length - 1, i + n);
        if (cur && s <= cur.e + 1) { cur.e = Math.max(cur.e, e); cur.ex.push(i); } else { if (cur) blocks.push(mk(cur)); cur = { s, e, ex: [i] }; }
      }
      if (cur) blocks.push(mk(cur));
      function mk(b) { return { ts: list[b.s].ts, conv: A.S.convs.get(convId), items: list.slice(b.s, b.e + 1), exhibitIds: new Set(b.ex.map((i) => list[i].id)) }; }
    }
    return blocks.sort((a, b) => a.ts - b.ts);
  }

  /** Build the brief from the current options. Returns { html, title }, or null when there is nothing to put in it. */
  async function buildBrief() {
    const f = $('briefForm');
    const opt = { patterns: f.patterns.checked, laws: f.laws.checked, images: f.images.checked, notes: f.notes.checked, context: +f.context.value, declared: f.declared.checked };
    const unreviewed = unreviewedCount();
    const c = ci();
    const keys = otherKeys();
    if (!A.S.exhibits.size && !A.S.incidents.size) { A.toast('Confirm some behaviours, star messages or add incidents first.'); return null; }
    A.busy('Preparing brief…');
    const name = otherName();
    const me = A.me();
    const P = [];
    const today = fmt.iso(Date.now());
    const rows = chronology();
    const blocks = exhibitBlocks(opt.context);
    const exItems = [...A.S.exhibits.keys()].map(A.getItem).filter(Boolean).sort((a, b) => a.ts - b.ts);
    const period = exItems.length ? `${fmt.shortDate(exItems[0].ts)} to ${fmt.shortDate(exItems[exItems.length - 1].ts)}` : '';
    const usedCats = CATEGORIES.filter((cat) => exItems.some((it) => confirmedCats(it.id).includes(cat.id)) || incidentsSorted().some((i) => (i.cats || []).includes(cat.id)));
    const lawIds = [...new Set(usedCats.flatMap((x) => x.laws).concat(['fla121']))];
    const an = keys.size && opt.patterns ? legal.analyse(partyItems(), isTheirs, analysisOpts()) : null;
    const stop = stopInfo();
    const stopEx = stop && stop.item ? A.S.exhibits.get(stop.item.id) : null;
    const stopRef = !stop ? '' : stop.item ? ` (my message of that date${stopEx ? `, exhibit E${stopEx}` : ''})` : stop.how ? ` (${esc(stop.how)})` : '';
    let sec = 0;
    const S = (t) => `<h2 class="b-h2">${++sec}. ${esc(t)}</h2>`;

    // Cover
    P.push(`<section class="b-cover">
      <div class="b-conf">CONFIDENTIAL – prepared for my legal representative</div>
      ${opt.declared ? '' : '<div class="b-draft">DRAFT. The person who prepared this brief has not yet confirmed that they have read every exhibit and incident in it.</div>'}
      <h1>${esc(c.caseTitle || 'Family violence evidence brief')}</h1>
      <table class="b-kv">
        <tr><td>Prepared by</td><td>${esc(me)}</td></tr>
        ${c.preparedFor ? `<tr><td>Prepared for</td><td>${esc(c.preparedFor)}</td></tr>` : ''}
        <tr><td>Other party</td><td>${esc(name)}</td></tr>
        ${c.matterType ? `<tr><td>Matter</td><td>${esc(c.matterType)}</td></tr>` : ''}
        ${c.reference ? `<tr><td>Reference</td><td>${esc(c.reference)}</td></tr>` : ''}
        ${c.courtFile ? `<tr><td>Court file number</td><td>${esc(c.courtFile)}</td></tr>` : ''}
        <tr><td>Evidence period</td><td>${esc(period || '—')}</td></tr>
        <tr><td>Contents</td><td>${exItems.length} exhibits (E1–E${exItems.length}), ${A.S.incidents.size} incidents recorded</td></tr>
        <tr><td>Prepared</td><td>${esc(today)}</td></tr>
      </table>
      <p class="b-note"><b>Please do not publish or post this document.</b> ${esc(LAWS.fla121.summary)}</p>
      <p class="b-note small">${esc(legal.DISCLAIMER)}${opt.declared ? ' I have read every exhibit and incident in this brief.' : ''}</p>
      <ol class="b-toc"><li>Parties and orders</li><li>Summary of concerns</li><li>Chronology</li>${an ? '<li>Contact patterns</li>' : ''}<li>Evidence by type of behaviour</li>${A.S.incidents.size ? '<li>Incidents in my words</li>' : ''}<li>Exhibits</li><li>How the records were obtained</li>${c.solicitorNotes ? '<li>Questions and goals</li>' : ''}${opt.laws ? '<li>Law referred to</li>' : ''}</ol>
    </section>`);

    // Parties
    P.push(`${S('Parties and orders')}<table class="b-kv">
      <tr><td>Me</td><td>${esc(me)}</td></tr>
      <tr><td>Other party</td><td>${esc(name)}${keys.size ? `<br><span class="small">Phone numbers / accounts used: ${[...keys].map(esc).join(', ')}</span>` : ''}</td></tr>
      <tr><td>Relationship</td><td>${esc(c.relationship || '—')}</td></tr>
      <tr><td>Children</td><td>${esc(c.children || '—')}</td></tr>
      <tr><td>Protection order</td><td>${esc(describeOrder(c))}${c.orderNumber ? `<br>Order / application number: ${esc(c.orderNumber)}` : ''}</td></tr>
      ${c.otherOrders ? `<tr><td>Other orders or proceedings</td><td>${esc(c.otherOrders)}</td></tr>` : ''}
    </table>`);

    // Summary
    const sumRows = usedCats.map((cat) => {
      const its = exItems.filter((it) => confirmedCats(it.id).includes(cat.id));
      const incs = incidentsSorted().filter((i) => (i.cats || []).includes(cat.id));
      const exs = its.map((it) => `E${A.S.exhibits.get(it.id)}`);
      return `<tr><td><b>${esc(cat.label)}</b></td><td>${its.length}${incs.length ? ` + ${incs.length} incident(s)` : ''}</td><td>${its.length ? `${esc(fmt.shortDate(its[0].ts))} – ${esc(fmt.shortDate(its[its.length - 1].ts))}` : ''}</td><td class="small">${esc(exs.join(', '))}</td><td class="small">${cat.laws.map((l) => esc(LAWS[l].cite)).join('<br>')}</td></tr>`;
    }).join('');
    P.push(`${S('Summary of concerns')}
      ${sumRows ? `<table class="b-table"><thead><tr><th>Type of behaviour</th><th>Items</th><th>Period</th><th>Exhibits</th><th>May be relevant to</th></tr></thead><tbody>${sumRows}</tbody></table>` : '<p>No behaviour categories have been confirmed yet.</p>'}
      ${an ? `<ul class="b-list">
        <li>${an.theirs.toLocaleString()} messages from ${esc(name)} and ${an.mine.toLocaleString()} from me${an.first ? ` between ${esc(fmt.shortDate(an.first))} and ${esc(fmt.shortDate(an.last))}` : ''}.</li>
        ${an.stop ? `<li>I asked ${esc(name)} to stop contacting me on ${esc(fmt.dateTime(an.stop.ts))}${stopRef}. After that there ${an.afterStop.length === 1 ? 'was 1 message or call' : `were ${an.afterStop.length} messages or calls`} from them.</li>` : ''}
        ${an.orderContacts.length ? `<li>${an.orderContacts.length} messages or calls from ${esc(name)} are dated on or after the protection order was served (${esc(describeOrder(c))}). Whether these breach the order depends on its conditions.</li>` : ''}
        ${orderRespondent(c) === 'me' ? `<li>The protection order names me as the respondent, so contact from ${esc(name)} is not counted against it.</li>` : ''}
        ${an.lateNight.length ? `<li>${an.lateNight.length} messages from ${esc(name)} were sent between 11pm and 5am.</li>` : ''}
        ${an.bursts.length ? `<li>${an.bursts.length === 1 ? 'Once' : `${an.bursts.length} times`} ${esc(name)} sent 5 or more messages in a row without a reply from me (largest: ${Math.max(...an.bursts.map((b) => b.count))} messages).</li>` : ''}
        ${an.callBursts.length ? `<li>${an.callBursts.length === 1 ? 'Once' : `${an.callBursts.length} times`} ${esc(name)} called 3 or more times within 30 minutes.</li>` : ''}
        ${an.trend ? `<li>Confirmed concerning behaviour in the last three months is ${an.trend} compared with the three months before.</li>` : ''}
      </ul>` : ''}`);

    // Chronology
    P.push(`${S('Chronology')}<table class="b-table"><thead><tr><th style="width:17%">Date</th><th>What happened</th><th style="width:20%">Type</th><th style="width:11%">Evidence</th></tr></thead><tbody>
      ${rows.map((r) => `<tr><td>${esc(r.date ? fmt.shortDate(r.ts) : fmt.shortDate(r.ts))}<br><span class="small">${esc(r.time || (r.kind !== 'Incident' ? fmt.time(r.ts) : ''))}</span></td>
        <td>${r.kind === 'Incident' ? '<b>Incident:</b> ' : ''}${esc(r.what)}${r.reported ? `<br><span class="small">Reported to ${esc(r.reported)}${r.reference ? ` (ref ${esc(r.reference)})` : ''}</span>` : ''}</td>
        <td class="small">${r.cats.map(catLabel).map(esc).join('<br>')}</td><td>${r.exhibits.map((n) => `E${n}`).join(', ')}</td></tr>`).join('')}
    </tbody></table>`);

    // Patterns
    if (an) {
      const max = Math.max(1, ...an.monthList.map((m) => Math.max(m.theirs, m.mine)));
      const monthName = (k) => new Date(+k.slice(0, 4), +k.slice(5) - 1, 1).toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
      P.push(`${S('Contact patterns')}<p class="small">${an.from ? `Messages and calls between me and ${esc(name)} from ${esc(fmt.shortDate(an.from))}, the start date I chose, counted by month. ${an.excluded.toLocaleString()} earlier messages and calls are in the records but are not counted here.` : `All messages and calls between me and ${esc(name)} found in the imported records, counted by month.`} “Confirmed” counts messages I reviewed and confirmed as one of the behaviours in this brief.</p>
        <table class="b-table b-bars"><thead><tr><th>Month</th><th>From ${esc(name)}</th><th>From me</th><th>Calls from ${esc(name)}</th><th>Confirmed</th></tr></thead><tbody>
        ${an.monthList.map((m) => `<tr><td>${esc(monthName(m.month))}</td><td><span class="pbar them" style="width:${(m.theirs / max) * 60}mm"></span> ${m.theirs}</td><td><span class="pbar me" style="width:${(m.mine / max) * 60}mm"></span> ${m.mine}</td><td>${m.calls}</td><td>${m.flagged || ''}</td></tr>`).join('')}
        </tbody></table>`);
    }

    // By behaviour
    P.push(`${S('Evidence by type of behaviour')}`);
    for (const cat of usedCats) {
      const its = exItems.filter((it) => confirmedCats(it.id).includes(cat.id));
      P.push(`<h3 class="b-h3">${esc(cat.label)}</h3><p class="small">${cat.laws.map((l) => `<b>${esc(LAWS[l].cite)}</b>`).join(' · ')}</p>
        ${its.length ? `<table class="b-table"><tbody>${its.map((it) => `<tr><td style="width:11%"><b>E${A.S.exhibits.get(it.id)}</b></td><td style="width:20%">${esc(fmt.dateTime(it.ts))}</td><td>${esc(it.text || '[attachment]')}</td></tr>`).join('')}</tbody></table>` : '<p class="small">Recorded in incidents only (see below).</p>'}`);
    }

    // Incidents
    if (A.S.incidents.size) {
      P.push(`${S('Incidents in my words')}`);
      for (const inc of incidentsSorted()) {
        const exs = (inc.itemIds || []).map((id) => A.S.exhibits.get(id)).filter(Boolean).sort((a, b) => a - b);
        P.push(`<div class="b-inc"><h3 class="b-h3">${esc(fmt.shortDate(new Date(inc.date + 'T00:00:00').getTime()))}${inc.time ? ' ' + esc(fmt.time(new Date(`${inc.date}T${inc.time}`).getTime())) : ''} – ${esc(inc.title || 'Incident')}</h3>
          <table class="b-kv">
            ${(inc.cats || []).length ? `<tr><td>Type</td><td>${inc.cats.map(catLabel).map(esc).join(', ')}</td></tr>` : ''}
            ${inc.description ? `<tr><td>What happened</td><td class="pre">${esc(inc.description)}</td></tr>` : ''}
            ${inc.impact ? `<tr><td>Effect on me / the children</td><td class="pre">${esc(inc.impact)}</td></tr>` : ''}
            ${inc.childrenPresent ? '<tr><td>Children</td><td>Present or affected</td></tr>' : ''}
            ${inc.reported ? `<tr><td>Reported to</td><td>${esc(inc.reported)}${inc.reference ? ` – reference ${esc(inc.reference)}` : ''}</td></tr>` : ''}
            ${inc.witnesses ? `<tr><td>Witnesses / other evidence</td><td>${esc(inc.witnesses)}</td></tr>` : ''}
            ${exs.length ? `<tr><td>Exhibits</td><td>${exs.map((n) => `E${n}`).join(', ')}</td></tr>` : ''}
          </table></div>`);
      }
    }

    // Exhibits
    P.push(`${S('Exhibits')}<p class="small">Each exhibit is shown in its conversation${opt.context ? ` with up to ${opt.context} messages before and after it (in grey)` : ''}, so it can be read in context. Exhibit numbers run in date order. Times are ${esc(Intl.DateTimeFormat().resolvedOptions().timeZone || 'local time')}.</p>`);
    for (const b of blocks) {
      const exNums = [...b.exhibitIds].map((id) => A.S.exhibits.get(id)).sort((a, b2) => a - b2);
      P.push(`<div class="b-block"><div class="b-bhead">${exNums.map((n) => `<span class="p-ex">E${n}</span>`).join(' ')} ${b.conv ? `${esc(A.convTitle(b.conv))} · ${esc(b.items[0].service || '')}` : 'Phone call'}</div>`);
      let lastDay = null;
      for (const it of b.items) {
        const dk = new Date(it.ts).toDateString();
        if (dk !== lastDay) { P.push(`<div class="b-day">${esc(fmt.date(it.ts))}</div>`); lastDay = dk; }
        const isEx = b.exhibitIds.has(it.id);
        const an2 = A.annOf(it.id) || {};
        let atts = '';
        for (const a of it.atts || []) {
          const url = opt.images && isViewableImage(a.mime) ? await A.attUrl(a) : null;
          atts += url ? `<img class="p-img" src="${url}" alt="${esc(a.name)}">` : `<div class="p-file">📎 ${esc(a.name)}</div>`;
        }
        const body = it._call ? `📞 ${it.direction === 'outgoing' ? 'Outgoing' : 'Incoming'} ${esc(it.type.toLowerCase())} – ${it.duration ? fmt.duration(it.duration) : 'not answered'}` : esc(it.text || '');
        P.push(`<div class="b-msg ${isEx ? 'ex' : 'ctx'} ${it.fromMe ? 'me' : ''}">
          <div class="b-meta">${isEx ? `<b class="p-ex">E${A.S.exhibits.get(it.id)}</b> ` : ''}<b>${esc(A.label(it))}</b> · ${esc(new Date(it.ts).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', second: '2-digit' }))}${it.flags && it.flags.edited ? ' · edited' : ''}${it.flags && it.flags.unsent ? ' · unsent' : ''}</div>
          <div class="p-text">${body}</div>${atts}
          ${isEx && (an2.cats || []).length ? `<div class="b-cats">Type: ${an2.cats.map(catLabel).map(esc).join(', ')}</div>` : ''}
          ${isEx && opt.notes && an2.note ? `<div class="p-note">My note: ${esc(an2.note)}</div>` : ''}
        </div>`);
      }
      P.push('</div>');
    }

    // Integrity
    const srcIds = new Set([...exItems, ...(otherKeys().size ? partyItems() : [])].map((i) => i.sourceId));
    const srcs = A.S.sources.filter((s) => srcIds.has(s.id));
    P.push(`${S('How the records were obtained')}
      <p>${esc(window.TK.exporter.sourceStatement(srcs))}</p>
      <table class="b-table"><thead><tr><th>Source</th><th>Details</th></tr></thead><tbody>
      ${srcs.map((s) => `<tr><td>${esc(s.name)}</td><td>Imported ${esc(fmt.iso(s.importedAt))}${s.details && s.details.backupDate ? `; backup made ${esc(s.details.backupDate)}` : ''}${s.details && s.details.encrypted ? '; encrypted backup, decrypted with the owner’s password' : ''}${s.selection ? `<br>Part of this source: ${esc(window.TK.exporter.selectionNote(s))}` : ''}
        ${Object.entries(s.sha256 || {}).filter(([, h]) => h).map(([fn, h]) => `<br>SHA-256 ${esc(fn)}: <span class="mono">${esc(h)}</span>`).join('')}</td></tr>`).join('')}
      </tbody></table>
      <p>Exhibits were selected by me. The complete, unfiltered records (including all messages between the exhibits) remain available and can be produced in full.</p>
      <p>${opt.declared ? 'I have read every exhibit and incident in this brief, and each one is accurate and is what I say it is.' : '<b>DRAFT:</b> I have not yet confirmed that I have read every exhibit and incident in this brief.'}
        ThreadKeeper’s automated suggestions are word matches, not evidence. Only messages I confirmed or starred myself appear here.${unreviewed ? ` ${unreviewed.toLocaleString()} automated suggestion${unreviewed > 1 ? 's have' : ' has'} not been reviewed and ${unreviewed > 1 ? 'are' : 'is'} not included.` : ''}</p>`);

    if (c.solicitorNotes) P.push(`${S('Questions and goals')}<div class="pre">${esc(c.solicitorNotes)}</div>`);
    if (opt.laws) {
      P.push(`${S('Law referred to')}<p class="small">Plain-English summaries, not the statutory text. Check the current authorised versions at legislation.qld.gov.au and legislation.gov.au.</p>
        ${lawIds.map((l) => `<div class="b-law"><b>${esc(LAWS[l].cite)} – ${esc(LAWS[l].title)}</b><p>${esc(LAWS[l].summary)}</p></div>`).join('')}`);
    }
    P.push(`<div class="p-end">— End of brief —</div>`);
    A.busy(null);
    return { html: `<div class="brief${opt.declared ? '' : ' draft'}">${P.join('')}</div>`, title: `${c.caseTitle || 'Evidence brief'} – solicitor brief${opt.declared ? '' : ' (DRAFT)'}` };
  }

  async function brief() {
    const b = await buildBrief();
    if (b) await window.TK.exporter.printHtml(b.html, b.title);
  }

  /** Show the brief on screen exactly as it will print, so it can be read before the print window opens. */
  async function previewBrief() {
    const b = await buildBrief();
    if (!b) return;
    $('previewBody').innerHTML = b.html;
    $('dlgPreview').showModal();
    $('previewBody').scrollTop = 0;
  }

  function chronologyCsv() {
    const rows = chronology();
    const head = ['Date', 'Time', 'Kind', 'What happened', 'Type of behaviour', 'Exhibits', 'Reported to', 'Reference'];
    const lines = [head.map(window.TK.csvCell).join(',')];
    for (const r of rows) {
      lines.push([fmt.inputDate(r.ts), r.time || (r.kind !== 'Incident' ? fmt.time(r.ts) : ''), r.kind, r.what, r.cats.map(catLabel).join('; '), r.exhibits.map((n) => `E${n}`).join(' '), r.reported || '', r.reference || ''].map(window.TK.csvCell).join(','));
    }
    window.TK.download('chronology.csv', new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  }

  /* ------------------------------------------------------------ events */

  function bind() {
    document.addEventListener('click', async (e) => {
      const t = e.target;
      const inCase = t.closest('#caseBody');
      const opencat = t.closest('[data-opencat]');
      if (opencat) { C.open = C.open === opencat.dataset.opencat ? null : opencat.dataset.opencat; C.show = 'suggested'; C.limit = 50; render(); const rv = document.querySelector('#caseBody .review'); if (rv && window.innerWidth <= 700) rv.scrollIntoView({ block: 'start' }); return; }
      if (inCase && t.dataset.show) { C.show = t.dataset.show; C.limit = 50; render(); return; }
      if (inCase && t.dataset.more) { C.limit += 50; render(); return; }
      const row = t.closest('.rrow');
      if (row) {
        const id = row.dataset.rid;
        if (t.dataset.confirm) { await setCat(id, t.dataset.confirm, !confirmedCats(id).includes(t.dataset.confirm)); render(); return; }
        if (t.dataset.dismiss) { await setCat(id, t.dataset.dismiss, false); render(); return; }
        if (t.dataset.goto) { A.openItem(id); return; }
        if (t.dataset.incfrom) { await addToIncidentPrompt(id); render(); return; }
      }
      if (t.dataset.bulk) {
        const r = categoryItems(t.dataset.bulk);
        if (!bulkAllowed(r)) return;
        if (!(await A.ask(`Confirm all ${r.suggested.length} as “${byId[t.dataset.bulk].label}”?`, 'Only do this if you have read every one of them. Each becomes a starred exhibit. You can un-confirm any of them later.', { ok: 'Confirm all' }))) return;
        A.busy('Updating…');
        for (const { it } of r.suggested) await setCat(it.id, t.dataset.bulk, true);
        A.busy(null); render(); return;
      }
      const sc = t.closest('.stopcand');
      if (sc && t.dataset.stopuse) {
        await A.saveCaseInfo({ stopItemId: sc.dataset.rid, stopManual: '', stopHow: '' });
        if (!(A.annOf(sc.dataset.rid) || {}).star) await A.saveAnn(sc.dataset.rid, { star: true }); // so the solicitor can read the request itself
        render(); return;
      }
      if (sc && t.dataset.stopgoto) { A.openItem(sc.dataset.rid); return; }
      if (t.dataset.stopmore) { C.stopLimit += 10; render(); return; }
      if (t.dataset.stopclear) { await A.saveCaseInfo({ stopItemId: '', stopManual: '', stopHow: '' }); render(); return; }
      if (t.id === 'stopManualSave') {
        const when = $('stopManualWhen').value;
        if (!when) { A.toast('Enter the date and time you asked first.'); return; }
        await A.saveCaseInfo({ stopItemId: '', stopManual: when, stopHow: $('stopManualHow').value.trim() });
        render(); return;
      }
      if (t.dataset.owngoto) { A.openItem(t.dataset.owngoto); return; }
      if (t.id === 'caseEdit') { A.openCaseDialog(); return; }
      if (t.id === 'incNew') { const inc = await editIncident(newIncidentFrom(null)); if (inc) render(); return; }
      const ei = t.closest('[data-editinc]');
      if (ei) { e.preventDefault(); const inc = A.S.incidents.get(ei.dataset.editinc); if (inc) { await editIncident(inc); rerender(); } return; }
      const ul = t.closest('[data-unlinkinc]');
      if (ul) {
        const inc = A.S.incidents.get(ul.dataset.unlinkinc);
        if (inc) { inc.itemIds = (inc.itemIds || []).filter((x) => x !== A.S.selected); await saveIncident(inc); rerender(); }
        return;
      }
      if (t.id === 'briefPreview') { previewBrief().catch((err) => { A.busy(null); console.error(err); A.toast('Could not create the preview: ' + err.message); }); return; }
      if (t.id === 'pvPrint') { $('dlgPreview').close(); $('previewBody').innerHTML = ''; brief().catch((err) => { A.busy(null); console.error(err); A.toast('Could not create the brief: ' + err.message); }); return; }
      if (t.id === 'briefPdf') { brief().catch((err) => { A.busy(null); console.error(err); A.toast('Could not create the brief: ' + err.message); }); return; }
      if (t.id === 'chronoCsv') { chronologyCsv(); return; }
    });

    document.addEventListener('change', async (e) => {
      const t = e.target;
      if (t.dataset.setcat && A.S.selected) {
        await setCat(A.S.selected, t.dataset.setcat, t.checked);
        A.refreshItem(A.S.selected); A.renderDetail();
        return;
      }
      if (t.id === 'dIncident' && A.S.selected) {
        const v = t.value; t.value = '';
        if (!v) return;
        await linkToIncident(A.S.selected, v);
        rerender();
      }
    });
  }

  async function linkToIncident(itemId, incId) {
    if (incId === '__new') {
      const inc = await editIncident(newIncidentFrom(A.getItem(itemId)));
      if (inc && !(A.annOf(itemId) || {}).star) await A.saveAnn(itemId, { star: true });
      return inc;
    }
    const inc = A.S.incidents.get(incId);
    if (!inc) return null;
    inc.itemIds = [...new Set([...(inc.itemIds || []), itemId])];
    await saveIncident(inc);
    if (!(A.annOf(itemId) || {}).star) await A.saveAnn(itemId, { star: true });
    return inc;
  }

  async function addToIncidentPrompt(itemId) {
    const incs = incidentsSorted();
    if (!incs.length) return linkToIncident(itemId, '__new');
    const opts = ['+ New incident'].concat(incs.map((i) => `${i.date} – ${i.title || 'Untitled'}`));
    const pick = await A.choose('Add to which incident?', 'Linked messages become exhibits and are listed under the incident in your brief.', opts);
    if (!pick) return null;
    if (pick === opts[0]) return linkToIncident(itemId, '__new');
    return linkToIncident(itemId, incs[opts.indexOf(pick) - 1].id);
  }

  function rerender() {
    if (A.S.view === 'case') render();
    if (A.S.selected) { A.refreshItem(A.S.selected); A.renderDetail(); }
  }

  function init(api) { A = api; bind(); }
  function invalidate() { C.scanCache = null; C.ownCache = null; }

  window.TK.caseUI = { init, render, detailHtml, invalidate, partyItems, isTheirs, scan, categoryItems, chronology, catLabel };
})();
