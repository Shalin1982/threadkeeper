const { chromium } = require('playwright');
const path = require('path');
const OUT = process.argv[2] || require('os').tmpdir() + '/threadkeeper-test';
const F = OUT + '/fixtures';
const APP = process.env.TK_APP || 'file://' + path.resolve(__dirname, '..', 'index.html'); // TK_APP=http://localhost:8000/ tests a served copy
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  await page.goto(APP);
  await page.screenshot({ path: OUT + '/shot-welcome.png' });
  await page.click('#btnImport');
  await page.setInputFiles('#inFolder', F + '/Backup');
  await page.waitForFunction(() => document.querySelector('#importLog .ok, #importLog .err'), null, { timeout: 30000 });
  await page.waitForFunction(() => document.getElementById('busy').classList.contains('hidden'));
  console.log('LOG1', await page.$eval('#importLog', (e) => e.innerText));
  // WhatsApp export + android
  const p = page.setInputFiles('#inFiles', [F + '/WhatsApp Chat with Sam Builder.zip', F + '/sms-20240701.xml', F + '/calls-20240701.xml']);
  await page.waitForSelector('#dlgChoose[open]');
  console.log('CHOOSER', await page.$eval('#chooseOptions', (e) => e.innerText));
  await page.click('#chooseOptions button:has-text("Shannon")');
  await p;
  await page.waitForFunction(() => document.querySelectorAll('#importLog .ok').length >= 5, null, { timeout: 30000 });
  await page.waitForFunction(() => document.getElementById('busy').classList.contains('hidden'));
  console.log('LOG2', await page.$eval('#importLog', (e) => e.innerText));
  await page.click('#dlgImport [data-close]');
  console.log('CONVS', await page.$$eval('.conv .name', (els) => els.map((e) => e.textContent)));
  // open Dave conversation
  await page.click('.conv:has-text("Dave Landlord"):has(.badge.imessage)');
  await page.waitForTimeout(500);
  console.log('THREAD', (await page.$eval('#messages', (e) => e.innerText)).replace(/\n+/g, ' | '));
  console.log('IMG loaded', await page.$$eval('#messages img', (els) => els.map((i) => [i.alt, i.naturalWidth])));
  // star two messages, tag one
  await page.click('#messages .msg:has-text("third week") .star');
  await page.click('#messages .msg:has-text("send someone") .star');
  await page.click('#messages .msg:has-text("third week") .bubble');
  await page.fill('#dTags', 'repairs, ignored');
  await page.fill('#dNote', 'Landlord promised Thursday, nobody came.');
  await page.waitForTimeout(800);
  await page.screenshot({ path: OUT + '/shot-thread.png' });
  console.log('STARS', await page.textContent('#starCount'), await page.$$eval('.exhibit', (e) => e.map((x) => x.textContent)));
  // timeline for Dave
  await page.click('.tab[data-view=timeline]');
  const daveKey = await page.$eval('#tlPerson', (s) => [...s.options].find((o) => o.text.startsWith('Dave Landlord')).value);
  await page.selectOption('#tlPerson', daveKey);
  await page.waitForTimeout(500);
  console.log('TIMELINE', (await page.$eval('#timeline', (e) => e.innerText)).replace(/\n+/g, ' | '));
  await page.screenshot({ path: OUT + '/shot-timeline.png' });
  // evidence
  await page.click('.tab[data-view=evidence]');
  console.log('EVIDENCE', (await page.$eval('#evidence', (e) => e.innerText)).replace(/\n+/g, ' | '));
  // sources
  await page.click('.tab[data-view=sources]');
  console.log('SOURCES', (await page.$eval('#sourceList', (e) => e.innerText)).replace(/\n+/g, ' | '));
  // export PDF from timeline
  await page.click('.tab[data-view=timeline]');
  await page.selectOption('#tlPerson', daveKey);
  await page.evaluate(() => { window.print = () => { window.__printed = true; }; });
  await page.click('#btnCase');
  await page.fill('#caseForm [name=caseTitle]', 'Tenant v Dave Landlord – QCAT repairs');
  await page.fill('#caseForm [name=myName]', 'Shannon');
  await page.click('#caseForm button[value=save]');
  await page.click('#btnExport');
  await page.click('#exportForm button[value=pdf]');
  await page.waitForFunction(() => window.__printed, null, { timeout: 10000 });
  await page.emulateMedia({ media: 'print' });
  await page.pdf({ path: OUT + '/export-bubbles.pdf', format: 'A4' });
  await page.emulateMedia({ media: 'screen' });
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  // table layout
  await page.click('#btnExport');
  await page.check('#exportForm [name=layout][value=table]');
  await page.click('#exportForm button[value=pdf]');
  await page.waitForTimeout(500);
  await page.emulateMedia({ media: 'print' });
  await page.pdf({ path: OUT + '/export-table.pdf', format: 'A4' });
  await page.emulateMedia({ media: 'screen' });
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  // CSV
  await page.click('#btnExport');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#exportForm button[value=csv]')]);
  await dl.saveAs(OUT + '/export.csv');
  // reload: persistence
  await page.reload();
  await page.waitForTimeout(800);
  console.log('AFTER RELOAD convs', await page.$$eval('.conv', (e) => e.length), 'stars', await page.textContent('#starCount'));
  await page.click('.conv:has-text("Sam Builder")');
  await page.waitForTimeout(600);
  console.log('WA THREAD', (await page.$eval('#messages', (e) => e.innerText)).replace(/\n+/g, ' | '));
  console.log('WA IMG', await page.$$eval('#messages img', (els) => els.map((i) => [i.alt, i.naturalWidth])));
  await page.screenshot({ path: OUT + '/shot-wa.png' });
  console.log('ERRORS', errs);
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
