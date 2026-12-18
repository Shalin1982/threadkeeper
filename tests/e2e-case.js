// Case builder test: import a case scenario, set the other party and a protection order, review
// suggested behaviours, record an incident and produce the solicitor brief PDF and chronology CSV.
// Usage: node tests/e2e-case.js <output dir>   (after python3 tests/make_fixtures.py <output dir>/fixtures)
const { chromium, devices } = require('playwright');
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
  page.on('dialog', (d) => { errs.push('browser pop-up opened: ' + d.message()); d.dismiss(); }); // the app must use its own dialogs
  await page.goto(APP);

  await page.click('#btnImport');
  await page.setInputFiles('#inFiles', [F + '/case-sms.xml', F + '/case-calls.xml']);
  await page.waitForFunction(() => document.querySelectorAll('#importLog .ok').length >= 2, null, { timeout: 30000 });
  await page.waitForFunction(() => document.getElementById('busy').classList.contains('hidden'));
  console.log('LOG', flat(await page.$eval('#importLog', (e) => e.innerText)));
  await page.click('#dlgImport [data-close]');

  await page.click('.tab[data-view=case]');
  console.log('BEFORE SETUP', flat(await page.$eval('#caseBody .csec:nth-child(2)', (e) => e.innerText)));

  // Case details
  await page.click('#caseEdit');
  const opts = await page.$$eval('#caseForm [name=otherKeys] option', (o) => o.map((x) => [x.value, x.text]));
  console.log('PARTY OPTIONS', JSON.stringify(opts));
  await page.selectOption('#caseForm [name=otherKeys]', opts.filter(([, t]) => /Jordan/.test(t)).map(([v]) => v));
  await page.fill('#caseForm [name=caseTitle]', 'Protection order and parenting matter');
  await page.fill('#caseForm [name=myName]', 'Alex');
  await page.fill('#caseForm [name=otherName]', 'Jordan Ex');
  await page.selectOption('#caseForm [name=relationship]', 'Former intimate partner');
  await page.selectOption('#caseForm [name=matterType]', 'Protection order variation or breach');
  await page.fill('#caseForm [name=children]', 'Mia (7), Leo (4)');
  await page.selectOption('#caseForm [name=orderType]', 'Temporary protection order');
  await page.selectOption('#caseForm [name=orderProtects]', 'me');
  await page.fill('#caseForm [name=orderServed]', '2025-02-05');
  await page.check('#caseForm [name=orderNoContact]');
  await page.fill('#caseForm [name=solicitorNotes]', 'Can the 8 February messages be used as a breach? I want the order extended to the children.');
  await page.click('#caseForm button[value=save]');
  await page.waitForTimeout(400);
  console.log('SETUP', flat(await page.$eval('#caseBody .csec:nth-child(2)', (e) => e.innerText)));
  console.log('CARDS', flat(await page.$eval('#caseBody .catcards', (e) => e.innerText)));
  console.log('PATTERNS', flat(await page.$eval('#caseBody .csec:nth-child(4)', (e) => e.innerText)));
  // The "asked them to stop" date is never picked automatically: nothing is counted until the user confirms one.
  const pat0 = flat(await page.$eval('#caseBody .csec:nth-child(4)', (e) => e.innerText));
  check(/Nothing is counted here until you confirm/.test(pat0), 'no stop count before the user confirms a date');
  check(!/contacts after you asked them to stop/.test(pat0), 'no "after you asked them to stop" tile before confirmation');
  await page.click('.stopcand:has-text("Only contact me through my lawyer") [data-stopuse]');
  await page.waitForTimeout(300);
  const pat1 = flat(await page.$eval('#caseBody .csec:nth-child(4)', (e) => e.innerText));
  console.log('STOP CONFIRMED', pat1.slice(0, 600));
  check(/15 \| contacts after you asked them to stop/.test(pat1), '15 contacts counted after the confirmed stop date');
  check(/15 \| contacts from Jordan Ex since the order was served/.test(pat1), 'their contact since service is counted when they are the respondent');
  await page.screenshot({ path: OUT + '/case-overview.png', fullPage: true });

  // The order only counts against the person it binds. When the user is the respondent, the other party's messages are not breaches.
  const setProtects = async (v) => {
    await page.click('#caseEdit');
    await page.selectOption('#caseForm [name=orderProtects]', v);
    await page.click('#caseForm button[value=save]');
    await page.waitForTimeout(400);
    return flat(await page.$eval('#caseBody', (e) => e.innerText));
  };
  const asResp = await setProtects('them');
  check(!/since the order was served \| Temporary/.test(asResp) && !/are dated on or after the day the order was served/.test(asResp), 'nothing is counted against the other party when the user is the respondent');
  check(/You are a respondent to this order/.test(asResp) && /you have sent or made 3 messages or calls/.test(asResp), 'the user sees their own contact since service (3 messages), on screen only');
  check(/protecting Jordan Ex \(I am the respondent\)/.test(asResp), 'the order description says who it protects');
  // Contact patterns are counted from a start date the user chooses (for example the date of separation).
  const setFrom = async (v) => {
    await page.click('#caseEdit');
    await page.fill('#caseForm [name=patternsFrom]', v);
    await page.click('#caseForm button[value=save]');
    await page.waitForTimeout(400);
    return flat(await page.$eval('#caseBody .csec:nth-child(4)', (e) => e.innerText));
  };
  check(/These counts cover everything imported/.test(asResp), 'with no start date the user is told the counts cover everything');
  const fromFeb = await setFrom('2025-02-01');
  console.log('FROM FEB', fromFeb.slice(0, 420));
  check(/Counted from 1 Feb 2025/.test(fromFeb) && /\| 13 \| messages from Jordan Ex/.test(fromFeb) && /9 earlier messages and calls/.test(fromFeb), 'only contact from the start date is counted, and the rest is reported as left out');
  await setFrom('');
  check((await page.$$eval('#caseForm [name=relationship] option', (o) => o.map((x) => x.text))).some((t) => /Separated spouse/.test(t)), 'the relationship list has a separated-spouse option');
  const unset = await setProtects('');
  check(/not who it protects/.test(unset) && !/since the order was served \| Temporary/.test(unset), 'nothing is counted until the user says who the order protects');
  await setProtects('me');

  // Review threats: confirm the first suggestion
  await page.click('[data-opencat=threats]');
  console.log('THREATS REVIEW', flat(await page.$eval('.review', (e) => e.innerText)).slice(0, 900));
  await page.screenshot({ path: OUT + '/case-review.png', fullPage: false });
  await page.click('.rrow:has(.rtext:has-text("smash your car")) [data-confirm]');
  await page.waitForTimeout(300);
  // Monitoring: everyday phrases are counted by month; only the run of three with no reply is listed.
  await page.click('[data-opencat=monitoring]');
  const mon = flat(await page.$eval('.review', (e) => e.innerText));
  console.log('MONITORING REVIEW', mon.slice(0, 500));
  check(/5 everyday phrases/.test(mon), 'five everyday phrases are counted');
  check(/To review \(6\)/.test(mon) && (mon.match(/One of 3 similar messages/g) || []).length === 3, 'three specific matches and the run of three are listed, the two answered ones are not');
  check(!/Liked “Ok see you then”/.test(flat(await page.$eval('#caseBody', (e) => e.innerText))), 'the reaction is not listed anywhere in the review');
  check(!(await page.$('[data-bulk]')), '"confirm all" is not offered when the list includes a run of everyday phrases');
  await page.click('[data-opencat=stalking]');
  check(!!(await page.$('[data-bulk]')), '"confirm all" is still offered for a short list of specific matches');
  await page.click('[data-bulk]');
  await page.waitForSelector('#dlgAsk[open]');
  check(/Confirm all 2 as/.test(await page.textContent('#askTitle')), 'bulk confirm asks in an in-app dialog');
  await page.click('#dlgAsk button[value=cancel]');
  await page.waitForTimeout(200);
  check(/To review \(2\)/.test(flat(await page.$eval('.review', (e) => e.innerText))), 'cancelling the dialog confirms nothing');
  await page.click('[data-opencat=monitoring]');
  const bulk = await page.$('[data-bulk]');
  if (bulk) await bulk.click(); else await page.click('.rrow [data-confirm]');
  await page.waitForTimeout(300);
  // Children: confirm; degrading: mark not relevant (to test dismissal)
  await page.click('[data-opencat=children]');
  await page.click('.rrow [data-confirm]');
  await page.waitForTimeout(300);
  await page.click('[data-opencat=degrading]');
  await page.click('.rrow [data-dismiss]');
  await page.waitForTimeout(300);
  console.log('CARDS AFTER', flat(await page.$eval('#caseBody .catcards', (e) => e.innerText)));
  console.log('STARS', await page.textContent('#starCount'));

  // Add an incident from a message
  await page.click('[data-opencat=stalking]');
  await page.click('.rrow:has(.rtext:has-text("outside your house")) [data-incfrom]');
  await page.waitForSelector('#dlgIncident[open]');
  console.log('INC PREFILL', await page.$eval('#incForm [name=date]', (e) => e.value), await page.$eval('#incForm [name=time]', (e) => e.value));
  await page.fill('#incForm [name=title]', 'Came to the house at night despite the order');
  await page.fill('#incForm [name=description]', 'Jordan called three times, sent messages from outside and banged on the door until about midnight.');
  await page.fill('#incForm [name=impact]', 'I was frightened and kept the children in the back bedroom.');
  await page.check('#incForm [name=childrenPresent]');
  await page.fill('#incForm [name=reported]', 'Police (Policelink)');
  await page.fill('#incForm [name=reference]', 'QP2500000000');
  await page.click('#incForm button[value=save]');
  await page.waitForTimeout(400);
  console.log('INCIDENTS', flat(await page.$eval('#caseBody .inclist', (e) => e.innerText)));

  // Detail panel extras on a message
  await page.click('.tab[data-view=conversations]');
  await page.click('.conv:has-text("Jordan")');
  await page.click('#messages .msg:has-text("Open the door") .bubble');
  await page.waitForTimeout(300);
  console.log('DETAIL', flat(await page.$eval('#detail', (e) => e.innerText)).slice(0, 600));
  await page.check('#detail [data-setcat=stalking]');
  await page.waitForTimeout(300);
  // Rename uses the in-app dialog, not the browser's prompt().
  await page.click('#btnRename');
  await page.waitForSelector('#dlgAsk[open]');
  await page.fill('#askInput', 'Jordan (renamed)');
  await page.click('#askOk');
  await page.waitForTimeout(300);
  check(/Jordan \(renamed\)/.test(await page.textContent('#threadHead h2')), 'a person can be renamed through the in-app dialog');
  await page.click('#btnRename');
  await page.waitForSelector('#dlgAsk[open]');
  await page.fill('#askInput', '');
  await page.click('#askOk');
  await page.waitForTimeout(300);
  check(/Jordan Ex/.test(await page.textContent('#threadHead h2')), 'clearing the name restores the imported one');
  await page.click('.tab[data-view=case]');

  // The user's own side: same scan on their messages, and requests the other party made about contact. On screen only.
  const own = flat(await page.$eval('#caseBody .ownsec', (e) => e.innerText));
  console.log('OWN SIDE', own.slice(0, 900));
  check(/never printed, exported or added to the brief/.test(own), 'the own-side section says it is never printed');
  check(/messages you sent Jordan Ex one to one\. 1 matched/.test(own) && /Insults, degrading or derogatory language \(1\)/.test(own), 'the same scan finds the insult in the user\'s own message');
  check(/keep all communication to email/.test(own) && /After this you sent 2 messages/.test(own), 'a request from the other party is listed with what the user sent afterwards');

  // Preview: the brief can be read on screen before any print window opens.
  await page.click('#briefPreview');
  await page.waitForSelector('#dlgPreview[open]');
  const pv = flat(await page.$eval('#previewBody', (e) => e.innerText));
  check(/CONFIDENTIAL/.test(pv) && /DRAFT\. The person who prepared this brief/.test(pv) && /Parties and orders/.test(pv), 'the preview shows the brief, marked DRAFT until declared');
  check(!(await page.evaluate(() => document.body.classList.contains('printing'))), 'previewing does not open the print window');
  await page.screenshot({ path: OUT + '/case-preview.png' });
  await page.click('#dlgPreview [data-close]');

  // Brief PDF
  await page.evaluate(() => { window.print = () => { window.__printed = true; }; });
  // Without the declaration the brief is a DRAFT and says how many suggestions are unreviewed.
  await page.click('#briefPdf');
  await page.waitForFunction(() => window.__printed, null, { timeout: 15000 });
  const draftText = flat(await page.$eval('#print-root', (e) => e.innerText));
  check(/DRAFT\. The person who prepared this brief has not yet confirmed/.test(draftText), 'an undeclared brief is marked DRAFT on the cover');
  check(await page.$eval('#print-root .brief', (e) => e.classList.contains('draft')), 'an undeclared brief carries the page watermark class');
  check(/automated suggestions? ha(s|ve) not been reviewed/.test(draftText), 'the brief states how many suggestions are unreviewed');
  check(!/Every item has been reviewed/.test(draftText) && !/reviewed by me before being included/.test(draftText), 'the brief no longer claims every item was reviewed');
  check(/an export file made on an Android phone/.test(draftText) && !/phone’s own databases without/.test(draftText), 'the source statement describes what was actually imported');
  await page.evaluate(() => { window.dispatchEvent(new Event('afterprint')); window.__printed = false; });
  await page.check('#briefForm [name=declared]');
  await page.click('#briefPdf');
  await page.waitForFunction(() => window.__printed, null, { timeout: 15000 });
  check(!(await page.$eval('#print-root .brief', (e) => e.classList.contains('draft'))), 'a declared brief is not marked DRAFT');
  check(!/How the other side may read/.test(await page.$eval('#print-root', (e) => e.innerText)) && !/pathetic liar/.test(await page.$eval('#print-root', (e) => e.innerText)), 'nothing from the own-side section is in the brief');
  const briefText = await page.$eval('#print-root', (e) => e.innerText);
  console.log('BRIEF', flat(briefText).slice(0, 6000));
  await page.emulateMedia({ media: 'print' });
  await page.pdf({ path: OUT + '/solicitor-brief.pdf', format: 'A4', displayHeaderFooter: false });
  await page.emulateMedia({ media: 'screen' });
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));

  // Chronology CSV
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#chronoCsv')]);
  await dl.saveAs(OUT + '/chronology.csv');
  console.log('CSV', require('fs').readFileSync(OUT + '/chronology.csv', 'utf8').split('\n').slice(0, 4).join('\n'));

  // Persistence
  await page.reload();
  await page.waitForTimeout(800);
  await page.click('.tab[data-view=case]');
  console.log('AFTER RELOAD', flat(await page.$eval('#caseBody .inclist', (e) => e.innerText)), '| stars', await page.textContent('#starCount'));

  // Phone layout
  const phone = await browser.newContext({ ...devices['iPhone 13'], timezoneId: 'Australia/Brisbane' });
  const pp = await phone.newPage();
  pp.on('pageerror', (e) => errs.push('phone pageerror: ' + e.message));
  await pp.goto(APP);
  await pp.click('#btnImport');
  await pp.setInputFiles('#inFiles', [F + '/case-sms.xml', F + '/case-calls.xml']);
  await pp.waitForFunction(() => document.querySelectorAll('#importLog .ok').length >= 2, null, { timeout: 30000 });
  await pp.click('#dlgImport [data-close]');
  await pp.click('.tab[data-view=case]');
  await pp.click('[data-opencat=threats]');
  await pp.screenshot({ path: OUT + '/case-phone.png', fullPage: false });
  const overflow = await pp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  console.log('PHONE horizontal overflow px', overflow);
  // Quick exit
  await page.click('#btnExit');
  await page.waitForTimeout(500);
  console.log('EXIT URL', page.url().slice(0, 60));

  console.log('ERRORS', JSON.stringify(errs));
  console.log(failed.length ? `FAILED CHECKS: ${failed.length}` : 'ALL CHECKS PASSED');
  if (failed.length || errs.length) process.exitCode = 1;
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
