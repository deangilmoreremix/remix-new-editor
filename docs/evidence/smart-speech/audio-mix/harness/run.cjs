const { chromium } = require('playwright');
const fs = require('fs');
const OUT = process.env.OUT || '/tmp/claude-0/s/371114032132/scratchpad/ms/out';
fs.mkdirSync(OUT, { recursive: true });
const MODEL = '/tmp/claude-0/s/371114032132/scratchpad/st3/model';
const TEXT = process.env.LINE || 'Hi Sarah, welcome to Acme Dental. We would love to see you this week. Schedule your appointment today.';
(async () => {
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  const browser = await chromium.launch({ args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'], proxy: proxy ? { server: proxy, bypass: 'localhost,127.0.0.1' } : undefined });
  const ctx = await browser.newContext({ acceptDownloads: true });
  const page = await ctx.newPage();
  await ctx.route('**/huggingface.co/Supertone/supertonic-3/resolve/**', (route) => {
    const rel = new URL(route.request().url()).pathname.split(/\/resolve\/[0-9a-f]{40}\//)[1];
    const f = `${MODEL}/${rel}`;
    if (!fs.existsSync(f)) return route.continue();
    route.fulfill({ status: 200, body: fs.readFileSync(f), headers: { 'content-type': 'application/octet-stream', 'access-control-allow-origin': '*' } });
  });
  page.on('console', (m) => { if (true) console.log('[console]', m.text().slice(0, 300)); });
  page.on('crash', () => console.log('[PAGE CRASH]')); page.on('close', () => console.log('[page closed]')); page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 300)));
  await page.goto('http://localhost:5701/mp4.html');
  await page.waitForFunction(() => window.ready, null, { timeout: 180000 });
  const sp = await page.evaluate((t) => window.speak(t, 'F1', 'en'), TEXT);
  fs.writeFileSync(`${OUT}/speech.wav`, Buffer.from(sp.b64, 'base64'));
  console.log('speech', sp.duration);
  const norm = await page.evaluate(() => window.normalize());
  fs.writeFileSync(`${OUT}/normalize.json`, JSON.stringify(norm, null, 1));
  console.log('normalize', JSON.stringify(norm.plan), 'measured', JSON.stringify({ lufs: norm.measured.lufs, tp: norm.measured.truePeakDb, clip: norm.measured.clippedSamples, sil: norm.measured.silenceRatio, spans: norm.measured.activity.length }));
  const g = norm.plan.gainDb;
  const jobs = JSON.parse(process.env.JOBS || '[]');
  const all = {
    before: { narration: true, music: true, gainDb: 0 },
    after: { narration: true, music: true, gainDb: g, ducking: { enabled: true, depth: 0.7, attackSec: 0.1, releaseSec: 0.4 } },
    afterNoDuck: { narration: true, music: true, gainDb: g },
    narrBefore: { narration: true, music: false, gainDb: 0 },
    narrAfter: { narration: true, music: false, gainDb: g },
    musicDuck: { narration: true, narrationMuted: false, music: true, gainDb: g, ducking: { enabled: true, depth: 0.7, attackSec: 0.1, releaseSec: 0.4 } },
    musicOnly: { narration: false, music: true },
    musicDuckOnly: { narration: false, music: true, ducking: { enabled: true, depth: 0.7, attackSec: 0.1, releaseSec: 0.4, windows: norm.measured.activity.map((a) => ({ startSec: 0.5 + a.startSec, endSec: 0.5 + a.endSec })) } },
    hot: { narration: true, music: true, musicVol: 0.9, gainDb: g + 6 },
  };
  for (const name of jobs.length ? jobs : Object.keys(all)) {
    const r = await page.evaluate((o) => window.render(o), all[name]);
    if (!r.ok) { console.log(name, 'FAILED', JSON.stringify(r)); continue; }
    fs.writeFileSync(`${OUT}/${name}.mp4`, Buffer.from(r.b64, 'base64'));
    console.log(name, JSON.stringify({ ms: r.ms, size: r.size, mixLimiter: r.mixLimiter }));
  }
  await browser.close();
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
