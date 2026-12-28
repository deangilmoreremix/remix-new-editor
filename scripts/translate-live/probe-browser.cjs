// What this Chromium's own Translator / LanguageDetector can do. Usage: OUT=probe.json node scripts/translate-live/probe-browser.cjs
const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  const ctx = await chromium.launchPersistentContext('/tmp/claude-0/s/371114032132/scratchpad/probe-profile', { executablePath: process.env.PW_CHROMIUM_PATH, args: ['--no-sandbox', '--disable-gpu'], proxy: proxy ? { server: proxy, bypass: 'localhost,127.0.0.1' } : undefined });
  const page = await ctx.newPage();
  await page.goto((process.env.APP || 'http://127.0.0.1:5611') + '/index.html'); // a secure context (localhost); the APIs do not exist on about:blank
  await page.setContent('<button id="b">go</button>');
  // the click is the user activation Chrome requires before it starts a language-pack download
  const run = page.evaluate(() => new Promise((resolve) => {
    const res = { hasTranslator: typeof globalThis.Translator, hasDetector: typeof globalThis.LanguageDetector, create: {}, detect: {} };
    const w = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(() => r('timeout after ' + ms + ' ms'), ms))]);
    document.getElementById('b').onclick = async () => {
      for (const to of ['es', 'ar']) {
        try { const mon = []; const t = await w(globalThis.Translator.create({ sourceLanguage: 'en', targetLanguage: to, monitor(m) { m.addEventListener('downloadprogress', (e) => mon.push(e.loaded)); } }), 20000); res.create['en-' + to] = typeof t === 'string' ? t : { created: true, sample: await w(t.translate('Hello, welcome to our clinic.'), 8000), downloadEvents: mon.slice(-3) }; }
        catch (e) { res.create['en-' + to] = 'error: ' + e.name + ': ' + e.message; }
      }
      try { res.detect.availability = await w(globalThis.LanguageDetector.availability(), 4000); const d = await w(globalThis.LanguageDetector.create(), 15000); res.detect.create = typeof d === 'string' ? d : 'created'; } catch (e) { res.detect.create = 'error: ' + e.name + ': ' + e.message; }
      resolve(res);
    };
  }));
  await page.click('#b');
  const out = { when: new Date().toISOString(), userAgent: await page.evaluate(() => navigator.userAgent), ...(await run) };
  fs.writeFileSync(process.env.OUT || 'probe.json', JSON.stringify(out, null, 1));
  console.log(JSON.stringify(out));
  await ctx.close();
})();
