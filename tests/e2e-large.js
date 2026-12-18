// Large import test: a Messages database of several hundred megabytes, importing only two chosen people.
// Usage: python3 tests/make_large_db.py <output dir>/large-chat.db      (about 600 MB of made-up messages)
//        node tests/e2e-large.js <output dir>
// It takes a few minutes and needs about 4 GB of free memory, so it is not part of the everyday test run.
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const OUT = process.argv[2] || require('os').tmpdir() + '/threadkeeper-test';
const DB = OUT + '/large-chat.db';
const APP = process.env.TK_APP || 'file://' + path.resolve(__dirname, '..', 'index.html'); // TK_APP=http://localhost:8000/ tests a served copy
const failed = [];
const check = (cond, what) => { console.log(cond ? 'PASS' : 'FAIL', what); if (!cond) failed.push(what); };
(async () => {
  const sizeMb = Math.round(fs.statSync(DB).size / 1048576);
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  page.on('crash', () => errs.push('the page crashed'));
  await page.goto(APP);
  await page.click('#btnImport');
  const t0 = Date.now();
  await page.setInputFiles('#inFiles', DB);
  // More than 30 conversations, so the picker opens without being asked for.
  await page.waitForSelector('#dlgPick[open]', { timeout: 15 * 60000 });
  const readSecs = Math.round((Date.now() - t0) / 1000);
  const intro = await page.textContent('#pickText');
  console.log(`READ ${sizeMb} MB in ${readSecs}s |`, intro);
  check(/holds [\d,]+ conversations and [\d,]+ messages/.test(intro), 'the whole database was read and the picker opened');
  check(await page.evaluate(() => window.TK.app.S.msgs.length === 0), 'nothing is saved while the picker is open');
  const first = await page.$$eval('#pickList input[data-key]', (els) => els.slice(0, 2).map((e) => e.dataset.key));
  for (const k of first) await page.check(`#pickList input[data-key="${k}"]`);
  await page.click('#pickChosen');
  await page.waitForFunction(() => document.querySelector('#importLog .ok'), null, { timeout: 10 * 60000 });
  await page.waitForFunction(() => document.getElementById('busy').classList.contains('hidden'));
  console.log('LOG', (await page.$eval('#importLog', (e) => e.innerText)).replace(/\n+/g, ' | ').slice(0, 600));
  const saved = await page.evaluate(() => ({ convs: window.TK.app.S.convs.size, msgs: window.TK.app.S.msgs.length, archived: window.TK.app.S.msgs.filter((m) => m.text).length }));
  console.log('SAVED', JSON.stringify(saved), `| total ${Math.round((Date.now() - t0) / 1000)}s`);
  check(saved.convs === 2 && saved.msgs > 1000, 'only the two ticked people were saved');
  check(saved.archived === saved.msgs, 'every saved message has its text, including those kept only in the archived form');
  const usage = await page.evaluate(async () => (navigator.storage && navigator.storage.estimate ? (await navigator.storage.estimate()).usage : 0));
  console.log('BROWSER STORAGE USED', Math.round(usage / 1048576), 'MB');
  console.log('ERRORS', JSON.stringify(errs));
  console.log(failed.length ? `FAILED CHECKS: ${failed.length}` : 'ALL CHECKS PASSED');
  if (failed.length || errs.length) process.exitCode = 1;
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
