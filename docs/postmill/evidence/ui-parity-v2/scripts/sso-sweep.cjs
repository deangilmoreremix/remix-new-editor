const fs = require('fs'); const { chromium } = require('/opt/node22/lib/node_modules/playwright');
const BASE = 'http://localhost:6690'; const OUT = '/tmp/claude-0/s/590833020237/scratchpad/v2parity/out/login'; const AXE = '/tmp/bv/patched4/node_modules/axe-core/axe.min.js';
const ROUTES = ['/', '/auth', '/auth/login', '/auth/login-required', '/auth/forgot', '/auth/forgot/parity-token', '/auth/activate', '/auth/activate/parity-code', '/auth/verify-email/parity-code', '/auth/native/invite-outcome', '/auth/logout'];
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox', '--no-proxy-server'] }); const out = [];
  for (const r of ROUTES) for (const [vpn, vp] of [['desktop', { width: 1440, height: 900 }], ['mobile', { width: 390, height: 844 }]]) {
    const ctx = await b.newContext({ viewport: vp, deviceScaleFactor: 1, locale: 'en-US', isMobile: vpn === 'mobile' });
    await ctx.route(/^https?:\/\/(?!localhost[:/])(?!127\.0\.0\.1[:/]).*/, (rt) => /auth\/oauth\/GENERIC/.test(rt.request().url()) ? rt.fulfill({ status: 500, body: 'x', headers: { 'access-control-allow-origin': BASE, 'access-control-allow-credentials': 'true' } }) : rt.abort());
    const p = await ctx.newPage(); const rec = { route: r, vp: vpn };
    try { await p.goto(BASE + r, { waitUntil: 'domcontentloaded', timeout: 25000 }); await p.waitForTimeout(2000); rec.final = p.url().replace(BASE, ''); rec.title = await p.title(); rec.text = (await p.evaluate(() => document.body.innerText)).replace(/\n+/g, ' | ').slice(0, 260); rec.inputs = await p.evaluate(() => document.querySelectorAll('input,textarea').length);
      if (vpn === 'desktop' && ['/auth/login', '/auth/forgot'].includes(r)) { await p.addScriptTag({ path: AXE }); rec.axe = await p.evaluate(async () => (await axe.run(document)).violations.map((v) => ({ id: v.id, impact: v.impact, n: v.nodes.length, sample: v.nodes.slice(0, 2).map((n) => n.target.join(' ').slice(0, 90)) }))); }
      await p.screenshot({ path: `${OUT}/png/sso-route-${r.replace(/[\/]/g, '_') || 'root'}-${vpn}.png` });
    } catch (e) { rec.error = String(e.message).split('\n')[0]; }
    out.push(rec); await ctx.close();
  }
  await b.close(); fs.writeFileSync(OUT + '/sso-sweep.json', JSON.stringify(out, null, 1)); console.log('sweep done', out.length);
})();
