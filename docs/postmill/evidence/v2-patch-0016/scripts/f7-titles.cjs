// F7: tab title and auth shell copy on / and /auth, SSO mode vs non-SSO mode. usage: PM_SSO_BASE=http://localhost:4210 PM_PLAIN_BASE=http://localhost:4200 OUT=<dir> node f7-titles.cjs
const fs = require('fs'); const { chromium } = require(process.env.PLAYWRIGHT_PATH || '/opt/node22/lib/node_modules/playwright');
const OUT = process.env.OUT; fs.mkdirSync(OUT, { recursive: true });
const MODES = { sso: process.env.PM_SSO_BASE || 'http://localhost:4210', plain: process.env.PM_PLAIN_BASE || 'http://localhost:4200' };
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox', '--no-proxy-server'] }); const rows = [];
  for (const [mode, base] of Object.entries(MODES)) for (const route of ['/', '/auth']) for (const loc of ['en', 'de', 'ar']) {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
    await ctx.addCookies([{ name: 'i18next', value: loc, url: base }, { name: 'mode', value: 'dark', url: base }]);
    await ctx.route(/^https?:\/\/.*/, (r) => { const u = r.request().url(); if (/auth\/oauth\/GENERIC/.test(u)) return r.fulfill({ status: 500, contentType: 'text/plain', body: 'mock-down', headers: { 'access-control-allow-origin': base, 'access-control-allow-credentials': 'true' } }); return /^https?:\/\/(localhost|127\.0\.0\.1)[:/]/.test(u) ? r.continue() : r.abort('blockedbyclient'); });
    const p = await ctx.newPage(); const rec = { mode, route, loc };
    try {
      await p.goto(base + route, { waitUntil: 'domcontentloaded', timeout: 30000 }); await p.waitForTimeout(2500);
      Object.assign(rec, await p.evaluate(() => ({ url: location.pathname + location.search, title: document.title, h1: [...document.querySelectorAll('h1')].map((e) => e.innerText), text45: /45\+/.test(document.body.innerText), tagline: /Create\. Post\. Track\. Engage\./.test(document.body.innerText), shell: [...document.querySelectorAll('span')].map((e) => e.innerText).filter((t) => /channel|composer|calendar|analytics|AI writer|kanal|قنوات/i.test(t)).slice(0, 6), body: document.body.innerText.replace(/\n+/g, ' | ').slice(0, 600) })));
      if (loc === 'en' || loc === 'ar') await p.screenshot({ path: `${OUT}/f7-${mode}-${route === '/' ? 'root' : 'auth'}-${loc}.png` });
    } catch (e) { rec.error = String(e.message).split('\n')[0]; }
    rows.push(rec); await ctx.close();
  }
  await b.close(); fs.writeFileSync(OUT + '/f7-titles.json', JSON.stringify(rows, null, 1)); console.log(rows.map((r) => `${r.mode} ${r.route} ${r.loc} -> ${r.url} | ${r.title} | 45+:${r.text45} tag:${r.tagline}`).join('\n'));
})();
