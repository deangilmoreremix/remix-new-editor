const { chromium } = require('playwright');
const fs = require('fs');
const OUT = process.env.OUT || '/tmp/claude-0/s/371114032132/scratchpad/mp4out';
fs.mkdirSync(OUT, { recursive: true });
const MODEL = '/tmp/claude-0/s/371114032132/scratchpad/st3/model';
const TEXT = 'Hi Sarah, welcome to Acme Dental. Schedule your appointment today.';
(async () => {
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  const browser = await chromium.launch({ args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'], proxy: proxy ? { server: proxy, bypass: 'localhost,127.0.0.1' } : undefined });
  const ctx = await browser.newContext({ acceptDownloads: true });
  const page = await ctx.newPage();
  // serve the pinned model files from the local copy (the worker still checks size and SHA-256)
  if (process.env.LOCALMODEL === '1') await ctx.route('**/huggingface.co/Supertone/supertonic-3/resolve/**', (route) => {
    const rel = new URL(route.request().url()).pathname.split(/\/resolve\/[0-9a-f]{40}\//)[1];
    const f = `${MODEL}/${rel}`;
    if (!fs.existsSync(f)) return route.continue();
    route.fulfill({ status: 200, body: fs.readFileSync(f), headers: { 'content-type': 'application/octet-stream', 'access-control-allow-origin': '*' } });
  });
  const seen = [];
  page.on('request', (r) => { const u = r.url(); if (!u.startsWith('http://localhost') && !u.startsWith('blob:') && !u.startsWith('data:')) seen.push(u); });
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.log('[console]', m.text().slice(0, 300)); });
  page.on('crash', () => console.log('[PAGE CRASH]')); page.on('close', () => console.log('[page closed]')); page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 300)));
  await page.goto('http://localhost:5199/mp4.html');
  await page.waitForFunction(() => window.ready, null, { timeout: 120000 });
  const sp = await page.evaluate((t) => window.speak(t, 'F1', 'en'), TEXT);
  fs.writeFileSync(`${OUT}/speech.wav`, Buffer.from(sp.b64, 'base64'));
  console.log('speech', sp.duration);
  const poll = setInterval(async () => { try { const p = await page.evaluate(() => window.__rp); if (p != null) process.stdout.write(`\rrender ${(p * 100).toFixed(0)}%  `); } catch {} }, 3000);
  if (process.env.SYNC === '1') {
    const r = await page.evaluate(() => window.renderSynced());
    clearInterval(poll);
    if (!r.ok) { console.log('SYNC FAILED', JSON.stringify(r)); process.exit(2); }
    const { b64, ...rest } = r;
    fs.writeFileSync(`${OUT}/synced.mp4`, Buffer.from(b64, 'base64'));
    fs.writeFileSync(`${OUT}/synced.json`, JSON.stringify(rest, null, 1));
    console.log('synced', JSON.stringify({ notes: r.notes, source: r.source, verified: r.verified, confidence: r.confidence, patches: r.plan.patches, missing: r.plan.missing, layers: r.layerIds }));
    await browser.close(); return;
  }
  const r = await page.evaluate((o) => window.render(o), { withMusic: process.env.MUSIC === '1', ducking: process.env.MUSIC === '1' ? { enabled: true, depth: 0.7, attackSec: 0.1, releaseSec: 0.4 } : undefined });
  clearInterval(poll);
  if (!r.ok) { console.log('\nRENDER FAILED', JSON.stringify(r)); process.exit(2); }
  const name = process.env.NAME || 'smart-speech-test';
  fs.writeFileSync(`${OUT}/${name}.${r.ext}`, Buffer.from(r.b64, 'base64'));
  console.log('\nrendered', JSON.stringify({ ms: r.ms, mime: r.mime, ext: r.ext, size: r.size, warning: r.warning }));
  fs.writeFileSync(`${OUT}/${name}.requests.json`, JSON.stringify(seen, null, 1));
  console.log('external requests:', seen.length, [...new Set(seen.map((u) => new URL(u).host))].join(','));
  await browser.close();
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
