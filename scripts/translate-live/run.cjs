// Usage: APP=http://127.0.0.1:5611 OUT=docs/evidence/smart-speech/translation/run.json TO=ar,zh,ja node scripts/translate-live/run.cjs
const { chromium } = require('playwright');
const fs = require('fs');
const APP = process.env.APP || 'http://127.0.0.1:5611';
const TO = (process.env.TO || 'ar,zh,ja').split(',');
const OUT = process.env.OUT || 'translate-run.json';
const LINES = [
  { id: 'welcome', text: 'Hello {{firstName}}, welcome to Acme Dental. Visit https://acme-dental.example to book. Schedule your appointment today.', terms: ['Acme Dental'] },
  { id: 'price', text: 'Hi Sarah, thanks for choosing Acme Dental. Your cleaning is only $49.99 this month.', terms: ['Sarah', 'Acme Dental'] },
  { id: 'confirm', text: 'Hello {{firstName}}, we saved a table for you at {{company}}. Reply to this video to confirm.', terms: [] },
];
const PROVIDERS = process.env.PROVIDERS ? process.env.PROVIDERS.split(',') : null;
(async () => {
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  const ctx = await chromium.launchPersistentContext(process.env.PROFILE || '/tmp/claude-0/s/371114032132/scratchpad/tl-profile', { executablePath: process.env.PW_CHROMIUM_PATH, args: ['--no-sandbox', '--disable-gpu'], proxy: proxy ? { server: proxy, bypass: 'localhost,127.0.0.1' } : undefined });
  const hosts = new Set();
  ctx.on('request', (r) => { try { const u = new URL(r.url()); if (!['127.0.0.1', 'localhost'].includes(u.hostname) && u.protocol.startsWith('http')) hosts.add(u.host); } catch {} });
  const page = await ctx.newPage();
  page.on('crash', () => console.log('[page crashed]'));
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.log('[console]', m.text().slice(0, 300)); });
  page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 300)));
  await page.goto(APP + '/index.html');
  await page.waitForFunction(() => window.ready, null, { timeout: 240000 });
  const caps = await page.evaluate(() => ({ Translator: typeof globalThis.Translator, LanguageDetector: typeof globalThis.LanguageDetector, ua: navigator.userAgent }));
  // what this Chromium's own Translator / LanguageDetector says (nothing is created, so nothing is downloaded)
  const probe = await page.evaluate(async (tos) => {
    const out = { translator: {}, detector: null };
    const w = (p) => Promise.race([p, new Promise((r) => setTimeout(() => r('timeout'), 4000))]);
    for (const to of tos) { try { out.translator['en-' + to] = await w(globalThis.Translator.availability({ sourceLanguage: 'en', targetLanguage: to })); } catch (e) { out.translator['en-' + to] = 'error: ' + e.message; } }
    try { out.detector = await w(globalThis.LanguageDetector.availability()); } catch (e) { out.detector = 'error: ' + e.message; }
    return out;
  }, ['es', 'fr', 'de', 'ar', 'zh', 'ja']);
  if (process.env.BACKONLY) {
    // second pass in a fresh page (the large model is not loaded): translate each saved result back to English with the matching *-en OPUS-MT model
    const saved = JSON.parse(fs.readFileSync(process.env.BACKONLY, 'utf8'));
    for (const r of saved.results) if (r.ok && ['ar', 'zh', 'ja'].includes(r.to)) { r.backTranslation = await page.evaluate(([t, f]) => window.backTranslate(t, f), [r.text, r.to]); console.log(r.to, r.line, '<-', r.backTranslation); }
    fs.writeFileSync(OUT, JSON.stringify(saved, null, 1));
    await ctx.close();
    return;
  }
  const results = [];
  for (const to of TO) for (const L of LINES.filter((l) => !process.env.LINE || l.id === process.env.LINE)) {
    const r = await page.evaluate((a) => window.translateOne(a), { ...L, from: 'en', to, providerIds: PROVIDERS });
    if (r.ok && process.env.BACK !== '0' && ['ar', 'zh', 'ja'].includes(to)) r.backTranslation = await page.evaluate(([t, f]) => window.backTranslate(t, f), [r.text, to]);
    results.push({ line: L.id, source: L.text, to, ...r });
    console.log(to, L.id, r.ok ? JSON.stringify(r.text) : 'REJECTED ' + r.error, r.engine || '', r.ms + 'ms');
  }
  fs.writeFileSync(OUT, JSON.stringify({ when: new Date().toISOString(), browser: { ...caps, probe }, externalHosts: [...hosts].sort(), results }, null, 1));
  await ctx.close();
})();
