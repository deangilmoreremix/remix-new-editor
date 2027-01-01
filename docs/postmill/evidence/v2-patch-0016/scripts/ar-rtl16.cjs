// Arabic RTL check: in each sentence of the panel the final full stop must sit to the LEFT of the preceding glyph on the same line (RTL line end). usage: PM_SSO_BASE=http://localhost:4210 OUT=<dir> node ar-rtl16.cjs
const fs = require('fs'); const { chromium } = require(process.env.PLAYWRIGHT_PATH || '/opt/node22/lib/node_modules/playwright');
const BASE = process.env.PM_SSO_BASE || 'http://localhost:4210'; const OUT = process.env.OUT; fs.mkdirSync(OUT, { recursive: true });
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox', '--no-proxy-server'] }); const rows = [];
  for (const loc of ['ar', 'en']) for (const [vpn, vp] of Object.entries({ desktop: [1440, 900], mobile: [390, 844], narrow: [320, 640] })) for (const st of ['error', 'stopped']) {
    const ctx = await b.newContext({ viewport: { width: vp[0], height: vp[1] }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
    await ctx.addCookies([{ name: 'i18next', value: loc, url: BASE }, { name: 'mode', value: 'dark', url: BASE }]);
    await ctx.route(/^https?:\/\/.*/, (r) => { const u = r.request().url(); if (/auth\/oauth\/GENERIC/.test(u)) return r.fulfill({ status: 500, contentType: 'text/plain', body: 'mock-down', headers: { 'access-control-allow-origin': BASE, 'access-control-allow-credentials': 'true' } }); return /^https?:\/\/(localhost|127\.0\.0\.1)[:/]/.test(u) ? r.continue() : r.abort('blockedbyclient'); });
    if (st === 'stopped') await ctx.addInitScript(() => sessionStorage.setItem('postmill:smartvideo-sso-attempts', JSON.stringify({ n: 2, ts: Date.now() })));
    const p = await ctx.newPage(); await p.goto(BASE + '/auth/login', { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(1800);
    const r = await p.evaluate(() => {
      const root = document.querySelector('[role=alert],[role=status]'); const out = [];
      const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let n;
      while ((n = w.nextNode())) { const s = n.nodeValue.replace(/\s+$/, ''); if (!/[.。]$/.test(s) || s.length < 5) continue;
        const rg = (i) => { const q = document.createRange(); q.setStart(n, i); q.setEnd(n, i + 1); const bb = q.getBoundingClientRect(); return { x: bb.x, y: bb.y }; };
        const a = rg(s.length - 2), z = rg(s.length - 1); out.push({ sentenceEnd: s.slice(-18), dir: getComputedStyle(n.parentElement).direction, periodX: Math.round(z.x), prevX: Math.round(a.x), sameLine: Math.abs(z.y - a.y) < 4, periodLeftOfPrev: z.x < a.x }); }
      return out; });
    rows.push({ loc, vp: vpn, state: st, sentences: r }); await p.screenshot({ path: `${OUT}/rtl-${loc}-${vpn}-${st}.png` }); await ctx.close();
  }
  await b.close(); fs.writeFileSync(OUT + '/ar-rtl16.json', JSON.stringify(rows, null, 1)); console.log(JSON.stringify(rows.map((x) => [x.loc, x.vp, x.state, x.sentences.map((s) => `${s.sentenceEnd}|dir=${s.dir}|periodLeftOfPrev=${s.periodLeftOfPrev}|sameLine=${s.sameLine}`)])));
})();
