// "Nothing leaves this page" test. A local server counts every request that actually arrives. A plain control
// page reaches it by six routes (fetch, XHR, beacon, image, script, stylesheet). ThreadKeeper must reach it by none,
// whether opened as a local file or served over HTTP, because of the Content-Security-Policy in index.html.
// Usage: node tests/e2e-network.js
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
(async () => {
  const hits = [];
  const sink = http.createServer((req, res) => {
    if (req.url === '/control') { res.setHeader('Content-Type', 'text/html'); return res.end('<!doctype html><title>control</title>'); }
    hits.push(`${req.method} ${req.url}`);
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.end('ok');
  }).listen(0, '127.0.0.1');
  const app = http.createServer((req, res) => {
    const file = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]).replace(/^\/$/, '/index.html'));
    if (!file.startsWith(ROOT) || !fs.existsSync(file)) { res.statusCode = 404; return res.end(); }
    res.setHeader('Content-Type', TYPES[path.extname(file)] || 'application/octet-stream');
    fs.createReadStream(file).pipe(res);
  }).listen(0, '127.0.0.1');
  await new Promise((r) => setTimeout(r, 200));
  const SINK = `http://127.0.0.1:${sink.address().port}`;
  const browser = await chromium.launch();
  const attempt = async (url) => {
    const page = await (await browser.newContext()).newPage();
    await page.goto(url);
    await page.evaluate(async (T) => {
      try { await fetch(`${T}/leak?fetch`, { method: 'POST', body: 'x', mode: 'no-cors' }); } catch (e) { /* blocked */ }
      await new Promise((r) => { const x = new XMLHttpRequest(); x.onloadend = r; try { x.open('GET', `${T}/leak?xhr`); x.send(); } catch (e) { r(); } });
      try { navigator.sendBeacon(`${T}/leak?beacon`, 'x'); } catch (e) { /* blocked */ }
      await new Promise((r) => { const i = new Image(); i.onload = i.onerror = r; i.src = `${T}/leak?img`; });
      await new Promise((r) => { const s = document.createElement('script'); s.onload = s.onerror = r; s.src = `${T}/leak?script`; document.head.appendChild(s); });
      await new Promise((r) => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.onload = l.onerror = r; l.href = `${T}/leak?css`; document.head.appendChild(l); });
      await new Promise((r) => setTimeout(r, 800));
    }, SINK);
    await page.close();
    return hits.splice(0);
  };
  const control = await attempt(`${SINK}/control`);
  console.log(`control page: ${control.length} requests arrived (the test can see leaks)`);
  let leaked = 0;
  for (const [label, url] of [['opened as a local file', 'file://' + path.join(ROOT, 'index.html')], ['served over HTTP', `http://127.0.0.1:${app.address().port}/`]]) {
    const got = await attempt(url);
    leaked += got.length;
    console.log(`${got.length ? 'FAIL' : 'PASS'} ThreadKeeper ${label}: ${got.length} requests arrived ${got.length ? JSON.stringify(got) : ''}`);
  }
  await browser.close(); sink.close(); app.close();
  const ok = control.length >= 5 && leaked === 0;
  console.log(ok ? 'ALL CHECKS PASSED' : 'FAILED');
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
