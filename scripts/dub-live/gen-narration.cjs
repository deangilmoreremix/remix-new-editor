const { chromium } = require('playwright');
const fs = require('fs');
const APP = process.env.APP || 'http://127.0.0.1:5537';
const SENTENCES = [
  'Welcome to Acme Dental. We are happy to see you today.',
  'Our friendly team offers free checkups for new patients this month.',
  'Call us now to book your appointment.',
];
(async () => {
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH, args: ['--no-sandbox', '--disable-gpu'], proxy: proxy ? { server: proxy, bypass: 'localhost,127.0.0.1' } : undefined });
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  page.on('console', (m) => { if (['error'].includes(m.type())) console.log('[console]', m.text().slice(0, 200)); });
  page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 300)));
  await page.route('**/__h.html', (r) => r.fulfill({ contentType: 'text/html', body: '<html><body><script type="module">' +
   "import { generatePiperSpeech } from '/src/lib/editor/agent/piperSpeech.js';" +
   "window.speak = async (text) => { const u = await generatePiperSpeech({ text, voice: 'en_US-lessac-medium', speed: 1 }, { confirmDownload: async () => true, storage: { getItem: () => null, setItem: () => {} } }); const b = await (await fetch(u)).arrayBuffer(); let s=''; const a=new Uint8Array(b); for (let i=0;i<a.length;i+=0x8000) s+=String.fromCharCode(...a.subarray(i,i+0x8000)); return btoa(s); };" +
   'window.ready=true;</script></body></html>' }));
  await page.goto(APP + '/__h.html');
  await page.waitForFunction(() => window.ready, null, { timeout: 120000 });
  for (const [i, t] of SENTENCES.entries()) {
    const t0 = Date.now();
    const b64 = await page.evaluate((x) => window.speak(x), t);
    fs.writeFileSync(`narr-${i + 1}.wav`, Buffer.from(b64, 'base64'));
    console.log('sentence', i + 1, 'done', (Date.now() - t0) / 1000, 's', Buffer.from(b64, 'base64').length);
  }
  await browser.close();
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
