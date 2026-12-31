// SSO sign-in panel (patch 0006 + translations of 0018): 4 states x 16 locales x 3 viewports against the patched frontend started with SMARTVIDEO_SSO=1.
// The browser call GET /auth/oauth/GENERIC is answered by the script (never sent anywhere); every non-local host is aborted.
// usage: PM_SSO_BASE=http://localhost:4210 OUT=<dir> node panel16.cjs
const fs = require('fs'); const path = require('path');
const { chromium } = require(process.env.PLAYWRIGHT_PATH || '/opt/node22/lib/node_modules/playwright');
const BASE = process.env.PM_SSO_BASE || 'http://localhost:4210'; const OUT = process.env.OUT || '/tmp/claude-0/s/590833020237/scratchpad/v2parity/out/panel16';
fs.mkdirSync(OUT + '/png', { recursive: true });
const LOCALES = ['en', 'ru', 'zh', 'fr', 'es', 'pt', 'de', 'it', 'ja', 'ko', 'ar', 'tr', 'vi', 'nl', 'id', 'pl'];
const VPS = { desktop: { width: 1440, height: 900 }, mobile: { width: 390, height: 844 }, narrow: { width: 320, height: 640 } };
const KEY = 'postmill:smartvideo-sso-attempts';
const STATES = ['arrival', 'error', 'retry', 'stopped'];
const SHOT = new Set((process.env.SHOT_LOCALES || 'en,ar,de,ja,ru,pl').split(','));
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox', '--no-proxy-server'] });
  const res = [];
  for (const loc of LOCALES) for (const [vpn, vp] of Object.entries(VPS)) for (const st of STATES) {
    const ctx = await b.newContext({ viewport: vp, deviceScaleFactor: 1, locale: 'en-US', isMobile: vpn !== 'desktop', hasTouch: vpn !== 'desktop', reducedMotion: 'reduce' });
    await ctx.addCookies([{ name: 'i18next', value: loc, url: BASE }, { name: 'mode', value: 'dark', url: BASE }]);
    const blocked = []; let oauthCalls = 0;
    await ctx.route(/^https?:\/\/.*/, (r) => {
      const u = r.request().url();
      if (/auth\/oauth\/GENERIC/.test(u)) { oauthCalls++; return st === 'arrival' ? new Promise(() => {}) : r.fulfill({ status: 500, contentType: 'text/plain', body: 'mock-down', headers: { 'access-control-allow-origin': BASE, 'access-control-allow-credentials': 'true' } }); }
      if (/^https?:\/\/(localhost|127\.0\.0\.1)[:/]/.test(u)) return r.continue();
      blocked.push(new URL(u).host); return r.abort('blockedbyclient');
    });
    if (st === 'stopped') await ctx.addInitScript((k) => sessionStorage.setItem(k, JSON.stringify({ n: 2, ts: Date.now() })), KEY);
    const p = await ctx.newPage(); const cons = []; p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) cons.push(m.type()[0] + ': ' + m.text().slice(0, 140)); });
    const rec = { loc, vp: vpn, state: st };
    try {
      await p.goto(BASE + '/auth/login', { waitUntil: 'domcontentloaded', timeout: 30000 }); await p.waitForTimeout(1800);
      if (st === 'retry') { await p.getByRole('link').filter({ hasText: /.+/ }).last().click({ timeout: 5000 }); await p.waitForTimeout(1500); }
      Object.assign(rec, await p.evaluate(() => {
        const vw = document.documentElement.clientWidth; const root = document.querySelector('[role=alert],[role=status]');
        const over = []; document.querySelectorAll('body *').forEach((el) => { const r = el.getBoundingClientRect(); if (r.width > 0 && (r.right > vw + 1 || r.left < -1)) over.push(el.tagName + '.' + String(el.className).slice(0, 40)); });
        const cl = []; document.querySelectorAll('h1,p,a,div').forEach((el) => { if (el.children.length === 0 && el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflow !== 'visible') cl.push((el.innerText || '').slice(0, 40)); });
        // end-of-sentence glyph position: in RTL the last character of a sentence must sit to the LEFT of the one before it
        let endCheck = null;
        if (root) {
          const paras = [...root.querySelectorAll('p')]; const para = paras.length ? paras[paras.length - 1] : root;
          const w = document.createTreeWalker(para, NodeFilter.SHOW_TEXT); let tn, last = null; while ((tn = w.nextNode())) if (tn.nodeValue.trim()) last = tn;
          if (last) { const s = last.nodeValue.replace(/\s+$/, ''); const n = s.length;
            const rg = (i) => { const r = document.createRange(); r.setStart(last, i); r.setEnd(last, i + 1); const b = r.getBoundingClientRect(); return { x: b.x, r: b.right, y: b.y }; };
            if (n >= 2) { const a = rg(n - 2), z = rg(n - 1); endCheck = { lastChar: s[n - 1], prevChar: s[n - 2], lastX: Math.round(z.x), prevX: Math.round(a.x), sameLine: Math.abs(z.y - a.y) < 4, lastIsLeftOfPrev: z.x < a.x }; } }
        }
        return { dir: document.documentElement.dir, lang: document.documentElement.lang, text: (root ? root.innerText : document.body.innerText).trim().replace(/\n+/g, ' | ').slice(0, 300), role: root && root.getAttribute('role'), docW: document.documentElement.scrollWidth, vw, hScroll: document.documentElement.scrollWidth > vw + 1, offscreen: over.slice(0, 5), clipped: cl.slice(0, 5), rawKey: /smartvideo_sso_/.test(document.body.innerText), panelBox: root ? (({ x, y, width, height }) => ({ x: Math.round(x), y: Math.round(y), w: Math.round(width), h: Math.round(height) }))(root.getBoundingClientRect()) : null, title: document.title, endCheck, shellText: (document.querySelector('h1.text-\\[28px\\]') || {}).innerText || null };
      }));
      rec.oauthCalls = oauthCalls;
      if (SHOT.has(loc)) await p.screenshot({ path: `${OUT}/png/${loc}-${vpn}-${st}.png` });
    } catch (e) { rec.error = String(e.message).split('\n')[0]; }
    rec.console = [...new Set(cons)].slice(0, 4); rec.blocked = [...new Set(blocked)];
    res.push(rec); await ctx.close();
  }
  await b.close(); fs.writeFileSync(OUT + '/panel16.json', JSON.stringify(res, null, 1)); console.log('done', res.length, 'errors', res.filter((r) => r.error).length);
})();
