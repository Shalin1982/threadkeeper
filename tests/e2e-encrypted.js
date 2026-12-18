// Imports the encrypted test backup: wrong password first, then the right one.
const { chromium } = require('playwright');
const path = require('path');
const OUT = process.argv[2] || require('os').tmpdir() + '/threadkeeper-test';
const APP = process.env.TK_APP || 'file://' + path.resolve(__dirname, '..', 'index.html'); // TK_APP=http://localhost:8000/ tests a served copy
(async () => {
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(APP);
  await page.click('#btnImport');
  await page.setInputFiles('#inFolder', OUT + '/fixtures/EncryptedBackup');
  await page.waitForSelector('#dlgPassword[open]');
  await page.fill('#pwInput', 'wrong-password');
  await page.click('#dlgPassword button[value=ok]');
  await page.waitForSelector('#dlgPassword[open] #pwError:not(.hidden)', { timeout: 30000 });
  console.log('wrong password rejected');
  await page.fill('#pwInput', 'test-password');
  await page.click('#dlgPassword button[value=ok]');
  await page.waitForFunction(() => document.querySelector('#importLog .ok, #importLog .err') && document.getElementById('busy').classList.contains('hidden'), null, { timeout: 60000 });
  console.log('LOG', await page.$eval('#importLog', (e) => e.innerText));
  await page.click('#dlgImport [data-close]');
  await page.click('.conv:has-text("Dave Landlord"):has(.badge.imessage)');
  await page.waitForTimeout(600);
  console.log('THREAD', (await page.$eval('#messages', (e) => e.innerText)).replace(/\n+/g, ' | ').slice(0, 300));
  console.log('IMG', await page.$$eval('#messages img', (els) => els.map((i) => [i.alt, i.naturalWidth])));
  await page.click('.tab[data-view=timeline]');
  console.log('CALLS', await page.$$eval('#timeline .call', (e) => e.length));
  await page.click('.tab[data-view=sources]');
  console.log('SOURCES', (await page.$eval('#sourceList', (e) => e.innerText)).replace(/\n+/g, ' | '));
  await page.reload(); await page.waitForTimeout(800);
  await page.click('.conv:has-text("Sam")').catch(() => {});
  await page.click('.conv:has-text("Dave Landlord"):has(.badge.whatsapp)');
  await page.waitForTimeout(600);
  console.log('WA IMG after reload', await page.$$eval('#messages img', (els) => els.map((i) => [i.alt, i.naturalWidth])));
  console.log('ERRORS', errs);
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
