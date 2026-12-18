/* ThreadKeeper – exports: print-ready PDF layout and CSV spreadsheet. */
(function () {
  'use strict';
  const { esc, fmt, dayKey, isViewableImage, download, csvCell } = window.TK;

  /**
   * ctx: { label(item) → sender text, convTitle(item), exhibit(id), ann(id), attUrl(att) → Promise<url|null>,
   *        caseInfo, sources, title, scopeText }
   */
  async function printPdf(items, opts, ctx) {
    const c = ctx.caseInfo || {};
    const first = items.length ? items[0].ts : null;
    const last = items.length ? items[items.length - 1].ts : null;
    const parts = [];

    if (opts.cover) {
      const srcRows = ctx.sources.map((s) => {
        const hashes = Object.entries(s.sha256 || {}).filter(([, h]) => h).map(([f, h]) => `${esc(f)}: <span class="mono">${esc(h)}</span>`).join('<br>');
        const d = s.details || {};
        return `<tr><td>${esc(s.name)}</td><td>Imported ${esc(fmt.iso(s.importedAt))}${d.backupDate ? `<br>Backup made ${esc(d.backupDate)}` : ''}${s.selection ? `<br>Part of this source: ${esc(selectionNote(s))}` : ''}${hashes ? `<br>SHA-256 ${hashes}` : ''}</td></tr>`;
      }).join('');
      parts.push(`<section class="p-cover">
        <h1>${esc(c.caseTitle || 'Message records')}</h1>
        <table>
          <tr><td>Contents</td><td>${esc(ctx.title)}</td></tr>
          ${c.reference ? `<tr><td>Reference</td><td>${esc(c.reference)}</td></tr>` : ''}
          ${c.preparedFor ? `<tr><td>Prepared for</td><td>${esc(c.preparedFor)}</td></tr>` : ''}
          <tr><td>Prepared by</td><td>${esc(c.myName || '—')}</td></tr>
          <tr><td>Period</td><td>${first ? esc(fmt.dateTime(first)) + ' to ' + esc(fmt.dateTime(last)) : '—'}</td></tr>
          <tr><td>Items</td><td>${items.filter((i) => !i._call).length.toLocaleString()} messages${items.some((i) => i._call) ? `, ${items.filter((i) => i._call).length.toLocaleString()} calls` : ''}${ctx.scopeText ? ` (${esc(ctx.scopeText)})` : ''}</td></tr>
          <tr><td>Generated</td><td>${esc(fmt.iso(Date.now()))}</td></tr>
          <tr><td>Time zone</td><td>${esc(Intl.DateTimeFormat().resolvedOptions().timeZone || '')} – all times are shown in this zone</td></tr>
          ${srcRows ? `<tr><td colspan="2" style="background:#fff;font-weight:600">Sources</td></tr>${srcRows}` : ''}
        </table>
        <p>${esc(sourceStatement(ctx.sources))} Items marked with an exhibit number were starred as evidence.</p>
      </section>`);
    }

    parts.push(`<div class="p-head"><span>${esc(c.caseTitle || '')}</span><span>${esc(ctx.title)}</span></div>`);

    const numberOf = new Map(items.map((it, i) => [it.id, i + 1]));
    const attHtml = async (it) => {
      if (!it.atts || !it.atts.length) return '';
      let h = '';
      for (const a of it.atts) {
        const url = opts.images && isViewableImage(a.mime) ? await ctx.attUrl(a) : null;
        h += url ? `<img class="p-img" src="${url}" alt="${esc(a.name)}">` : `<div class="p-file">📎 ${esc(a.name)}${a.size ? ` (${fmt.bytes(a.size)})` : ''}</div>`;
      }
      return h;
    };
    const noteHtml = (it) => {
      if (!opts.notes) return '';
      const an = ctx.ann(it.id);
      if (!an || (!an.note && !(an.tags || []).length)) return '';
      return `<div class="p-note">${(an.tags || []).length ? `Tags: ${esc(an.tags.join(', '))}${an.note ? '\n' : ''}` : ''}${esc(an.note || '')}</div>`;
    };
    const extra = (it) => {
      const f = it.flags || {};
      const bits = [];
      if (f.reaction) bits.push(`Reaction: ${f.reaction}`);
      if (f.edited) bits.push('Edited');
      if (f.unsent) bits.push('Unsent');
      if (f.failed) bits.push('Not delivered');
      if (opts.receipts && it.delivered) bits.push(`Delivered ${fmt.dateTime(it.delivered)}`);
      if (opts.receipts && it.read) bits.push(`Read ${fmt.dateTime(it.read)}`);
      return bits.join(' · ');
    };
    const callText = (it) => `${it.direction === 'outgoing' ? 'Outgoing' : 'Incoming'} ${it.type.toLowerCase()} ${it.direction === 'outgoing' ? 'to' : 'from'} ${ctx.label(it)} – ${it.answered || it.duration ? fmt.duration(it.duration) : 'not answered'}`;

    if (opts.layout === 'table') {
      let rowsHtml = '';
      for (const it of items) {
        const ex = ctx.exhibit(it.id);
        const body = it._call ? `<i>${esc(callText(it))}</i>` : esc(it.text || '');
        rowsHtml += `<tr>
          ${opts.numbers ? `<td>${numberOf.get(it.id)}${ex ? `<br><span class="p-ex">E${ex}</span>` : ''}</td>` : ''}
          <td>${esc(fmt.shortDate(it.ts))}<br>${esc(new Date(it.ts).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', second: '2-digit' }))}</td>
          <td>${esc(it._call ? 'Call' : ctx.label(it))}${ctx.showConv ? `<br><span class="p-num">${esc(ctx.convTitle(it))}</span>` : ''}</td>
          <td class="p-text">${body}${await attHtml(it)}${extra(it) ? `<div class="p-num">${esc(extra(it))}</div>` : ''}${noteHtml(it)}</td>
        </tr>`;
      }
      parts.push(`<table class="p-table"><thead><tr>${opts.numbers ? '<th>#</th>' : ''}<th>Date / time</th><th>From</th><th>Message</th></tr></thead><tbody>${rowsHtml}</tbody></table>`);
    } else {
      let lastDay = null;
      for (const it of items) {
        const dk = dayKey(it.ts);
        if (dk !== lastDay) { parts.push(`<div class="p-day">${esc(fmt.date(it.ts))}</div>`); lastDay = dk; }
        const ex = ctx.exhibit(it.id);
        const num = opts.numbers ? `<span class="p-num">#${numberOf.get(it.id)}</span> ` : '';
        const exb = ex ? `<span class="p-ex">Exhibit E${ex}</span> ` : '';
        if (it._call) {
          parts.push(`<div class="p-msg call sys"><div class="pb">${num}${exb}📞 ${esc(callText(it))} · ${esc(fmt.time(it.ts))}${noteHtml(it)}</div></div>`);
          continue;
        }
        const sys = it.flags && it.flags.system;
        const cls = ['p-msg', it.fromMe ? 'me' : '', it.service === 'WhatsApp' ? 'wa' : '', sys ? 'sys' : ''].join(' ');
        const meta = `${num}${exb}<b>${esc(ctx.label(it))}</b> · ${esc(new Date(it.ts).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', second: '2-digit' }))}${ctx.showConv ? ` · ${esc(ctx.convTitle(it))}` : ''}${extra(it) ? ` · ${esc(extra(it))}` : ''}`;
        parts.push(`<div class="${cls}"><div class="pb"><div class="p-meta">${meta}</div>${it.text ? `<div class="p-text">${esc(it.text)}</div>` : ''}${await attHtml(it)}${noteHtml(it)}</div></div>`);
      }
    }
    parts.push(`<div class="p-end">— End of records: ${items.length.toLocaleString()} items —</div>`);
    await printHtml(parts.join(''), (c.caseTitle ? c.caseTitle + ' – ' : '') + ctx.title);
  }

  const SOURCE_KINDS = {
    'iphone-backup': 'an iPhone backup folder made on a computer (the phone’s own message, contact and call databases inside that backup)',
    'sms-db': 'a Messages database file that was chosen on its own, not as part of a full phone backup',
    'whatsapp-db': 'a WhatsApp database file that was chosen on its own',
    calls: 'a call history database file that was chosen on its own',
    'whatsapp-export': 'a chat exported from WhatsApp with its “Export chat” option',
    android: 'an export file made on an Android phone with the SMS Backup & Restore app',
  };
  const joinList = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join('; ')}; and ${a[a.length - 1]}`);

  /**
   * How the records were obtained, worded from what was actually imported. A database file chosen on its own
   * is not described as "the phone's own records", because ThreadKeeper cannot know where that file came from.
   */
  function sourceStatement(sources) {
    const kinds = [...new Set((sources || []).map((s) => s.kind))].filter((k) => k && k !== 'contacts');
    const list = kinds.map((k) => SOURCE_KINDS[k] || 'an imported file');
    const loose = kinds.some((k) => k === 'sms-db' || k === 'whatsapp-db' || k === 'calls');
    return `The records were read by ThreadKeeper from ${list.length ? joinList(list) : 'the imported files'}. ThreadKeeper reads these files without changing the text, times or senders of messages. `
      + 'The SHA-256 fingerprint identifies the exact file that was read: if the same file is checked again it gives the same fingerprint.'
      + (loose ? ' A database file chosen on its own carries no record of which phone or backup it came from, so where that file came from needs to be explained separately.' : '');
  }

  /** Plain statement that only part of a source was imported, for anywhere sources are listed. */
  function selectionNote(s) {
    const x = s && s.selection;
    if (!x) return '';
    return `only ${x.conversations.toLocaleString()} of the ${x.ofConversations.toLocaleString()} conversations in this source were imported (${x.messages.toLocaleString()} of ${x.ofMessages.toLocaleString()} messages), chosen by the person who prepared this document. Fingerprints are of the whole files, not of the selection.`;
  }

  /** Put a document into the print area and open the browser's print window (Save as PDF). */
  async function printHtml(html, docTitle) {
    const root = document.getElementById('print-root');
    root.innerHTML = html;
    // Wait for pictures before opening the print window, so none are blank in the PDF.
    await Promise.all(Array.from(root.querySelectorAll('img')).map((img) => (img.complete ? null : new Promise((r) => { img.onload = img.onerror = r; }))));
    const prevTitle = document.title;
    document.title = docTitle;
    document.body.classList.add('printing');
    const cleanup = () => { document.body.classList.remove('printing'); document.title = prevTitle; root.innerHTML = ''; window.removeEventListener('afterprint', cleanup); };
    window.addEventListener('afterprint', cleanup);
    setTimeout(() => window.print(), 50);
  }

  function csv(items, opts, ctx) {
    const head = ['Item #', 'Exhibit', 'Date', 'Time', 'ISO timestamp', 'Type', 'App', 'Conversation', 'From', 'Direction', 'Message', 'Attachments',
      'Reaction / status', 'Delivered', 'Read', 'Call duration (s)', 'Tags', 'Note', 'Record ID'];
    const lines = [head.map(csvCell).join(',')];
    items.forEach((it, i) => {
      const an = ctx.ann(it.id) || {};
      const ex = ctx.exhibit(it.id);
      const f = it.flags || {};
      lines.push([
        i + 1, ex ? `E${ex}` : '', fmt.shortDate(it.ts), new Date(it.ts).toLocaleTimeString(), fmt.iso(it.ts),
        it._call ? `Call (${it.type})` : 'Message', it._call ? '' : it.service, ctx.convTitle(it), ctx.label(it),
        it._call ? it.direction : it.fromMe ? 'sent' : 'received', it._call ? '' : it.text,
        (it.atts || []).map((a) => a.name).join('; '),
        [f.reaction, f.edited && 'edited', f.unsent && 'unsent', f.failed && 'not delivered', it._call && !it.answered && !it.duration && 'not answered'].filter(Boolean).join('; '),
        it.delivered ? fmt.iso(it.delivered) : '', it.read ? fmt.iso(it.read) : '', it._call ? it.duration : '',
        (an.tags || []).join('; '), an.note || '', it.id,
      ].map(csvCell).join(','));
    });
    // BOM so Excel opens UTF-8 (emoji, accents) correctly.
    const blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const safe = (ctx.title || 'messages').replace(/[^\w\- ]+/g, '').trim().slice(0, 60) || 'messages';
    download(`${safe}.csv`, blob);
  }

  window.TK = window.TK || {};
  window.TK.exporter = { printPdf, csv, printHtml, sourceStatement, selectionNote };
})();
