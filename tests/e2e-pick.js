// Import picker test: choose which people to import before anything is saved.
// Usage: node tests/e2e-pick.js <output dir>   (after python3 tests/make_fixtures.py <output dir>/fixtures)
const { chromium } = require('playwright');
const path = require('path');
const OUT = process.argv[2] || require('os').tmpdir() + '/threadkeeper-test';
const F = OUT + '/fixtures';
const APP = process.env.TK_APP || 'file://' + path.resolve(__dirname, '..', 'index.html'); // TK_APP=http://localhost:8000/ tests a served copy
const flat = (s) => s.replace(/\n+/g, ' | ');
const failed = [];
const check = (cond, what) => { console.log(cond ? 'PASS' : 'FAIL', what); if (!cond) failed.push(what); };
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, timezoneId: 'Australia/Brisbane', locale: 'en-AU' });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  page.on('dialog', (d) => { errs.push('browser pop-up opened: ' + d.message()); d.dismiss(); });
  await page.goto(APP);
  const counts = () => page.evaluate(() => ({ convs: window.TK.app.S.convs.size, msgs: window.TK.app.S.msgs.length, calls: window.TK.app.S.calls.length, names: Object.keys(window.TK.app.S.names).length }));

  // 1. Cancel: nothing is saved.
  await page.click('#btnImport');
  await page.check('#inPick');
  await page.setInputFiles('#inFolder', F + '/Backup');
  await page.waitForSelector('#dlgPick[open]', { timeout: 30000 });
  const intro = await page.textContent('#pickText');
  console.log('PICK', intro, '|', flat(await page.$eval('#pickList', (e) => e.innerText)));
  check(/Nothing has been saved yet/.test(intro), 'the picker says nothing has been saved yet');
  check(await page.$eval('#pickChosen', (b) => b.disabled), 'the "import the ticked people" button is disabled until someone is ticked');
  check((await counts()).msgs === 0, 'nothing is in storage while the picker is open');
  await page.click('#pickCancel');
  await page.waitForFunction(() => /import cancelled/.test(document.getElementById('importLog').innerText));
  check((await counts()).msgs === 0 && (await counts()).convs === 0, 'cancelling saves nothing');

  // 2. Search, tick one person, import only them (with the group chats they are in).
  await page.setInputFiles('#inFolder', F + '/Backup');
  await page.waitForSelector('#dlgPick[open]');
  await page.fill('#pickSearch', 'zzz-nobody');
  check(/Nobody matches/.test(await page.textContent('#pickList')), 'search with no match says so');
  await page.fill('#pickSearch', 'dave');
  await page.check('#pickList input[data-key]');
  check(/1 ticked/.test(await page.textContent('#pickCount')), 'the tick is counted');
  await page.fill('#pickSearch', '');
  check(await page.$eval('#pickList input[data-key]:checked', (el) => !!el), 'a tick survives clearing the search');
  await page.click('#pickChosen');
  await page.waitForFunction(() => document.querySelector('#importLog .ok'), null, { timeout: 30000 });
  await page.waitForFunction(() => document.getElementById('busy').classList.contains('hidden'));
  console.log('LOG', flat(await page.$eval('#importLog', (e) => e.innerText)));
  const after = await counts();
  console.log('AFTER', JSON.stringify(after));
  const titles = await page.evaluate(() => [...window.TK.app.S.convs.values()].map((c) => c.participants.map((p) => p.raw).join('+') + (c.isGroup ? ' (group)' : '')));
  console.log('CONVS', JSON.stringify(titles));
  check(after.convs >= 1 && titles.every((t) => /412 ?345 ?678|412345678/.test(t.replace(/\s/g, ''))), 'only conversations with the ticked person were saved');
  check(!titles.some((t) => /landlord@example\.com/.test(t)), 'an unticked person was not saved');
  await page.click('#dlgImport [data-close]');
  await page.click('.tab[data-view=sources]');
  const src = flat(await page.$eval('#sourceList', (e) => e.innerText));
  console.log('SOURCES', src.slice(0, 500));
  check(/Part of this source: only \d+ of the \d+ conversations in this source were imported/.test(src), 'the source record states that only part of the source was imported');

  // 3. The partial import is stated on an exported PDF cover.
  await page.click('.tab[data-view=conversations]');
  await page.evaluate(() => { window.print = () => { window.__printed = true; }; });
  await page.click('#btnExport');
  await page.click('#exportForm button[value=pdf]');
  await page.waitForFunction(() => window.__printed, null, { timeout: 15000 });
  const cover = flat(await page.$eval('#print-root', (e) => e.innerText));
  check(/Part of this source: only/.test(cover) && /an iPhone backup folder made on a computer/.test(cover), 'the export cover states what was read and that it is a selection');
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));

  // 4. Importing everything later lifts the "part of this source" note.
  await page.click('#btnImport');
  await page.setInputFiles('#inFolder', F + '/Backup');
  await page.waitForSelector('#dlgPick[open]');
  await page.click('#pickEverything');
  await page.waitForFunction(() => document.querySelector('#importLog .ok'), null, { timeout: 30000 });
  await page.waitForFunction(() => document.getElementById('busy').classList.contains('hidden'));
  const all = await counts();
  check(all.convs > after.convs && all.msgs > after.msgs, 'importing everything adds the rest');
  await page.click('#dlgImport [data-close]');
  await page.click('.tab[data-view=sources]');
  const src2 = flat(await page.$eval('#sourceList', (e) => e.innerText));
  check(!/Part of this source/.test(src2), 'once everything is imported the source is no longer described as a selection');

  console.log('ERRORS', JSON.stringify(errs));
  console.log(failed.length ? `FAILED CHECKS: ${failed.length}` : 'ALL CHECKS PASSED');
  if (failed.length || errs.length) process.exitCode = 1;
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
