// axe-core sample (offline copy of axe-core). usage: TREE=upstream|patched node axe.cjs
const L = require('./lib.cjs'); const fs = require('fs');
const AXE = '/tmp/bv/patched4/node_modules/axe-core/axe.min.js';
const T = { timeout: 12000 };
const pages = [
  { id: 'dashboard', path: '/dashboard' },
  { id: 'calendar-week', path: '/posts', cookies: [{ name: 'calendar-display', value: 'week' }] },
  { id: 'calendar-month', path: '/posts', cookies: [{ name: 'calendar-display', value: 'month' }] },
  { id: 'calendar-list', path: '/posts', cookies: [{ name: 'calendar-display', value: 'list' }] },
  { id: 'composer', path: '/posts/post', steps: async (p) => { await p.getByRole('button', { name: 'Add channels' }).click(T); await p.waitForTimeout(600); await p.getByText('Parity Bluesky', { exact: true }).first().click(T); await p.getByRole('button', { name: 'Done', exact: true }).first().click(T); await p.waitForTimeout(700); await p.locator('[contenteditable=true]').first().click(T); await p.keyboard.type('axe sample'); await p.waitForTimeout(500); } },
  { id: 'settings', path: '/settings' },
  { id: 'settings-channels', path: '/settings/channels' },
  { id: 'agents', path: '/agents' },
  { id: 'analytics', path: '/analytics' },
  { id: 'user-security', path: '/user/me/security' },
  { id: 'files', path: '/files' },
  { id: 'campaigns', path: '/campaigns' },
  { id: 'add-channel-modal', path: '/posts', steps: async (p) => { await p.getByRole('button', { name: 'Create new' }).click(T); await p.getByText('Connect a channel', { exact: true }).first().click(T); await p.waitForTimeout(1000); } },
  { id: 'login', path: '/auth/login', auth: false },
];
(async () => {
  const b = await L.launch(); const out = {};
  for (const vp of ['desktop', 'mobile']) for (const pg of pages) {
    const ctx = await L.newCtx(b, { vp, auth: pg.auth !== false, cookies: pg.cookies || [] }); const p = await L.newPage(ctx);
    try {
      await p.goto(L.BASE + pg.path, { waitUntil: 'domcontentloaded', timeout: 40000 }); await L.settle(p, 900); if (pg.steps) { await pg.steps(p); await L.settle(p, 500); }
      await p.addScriptTag({ path: AXE });
      const res = await p.evaluate(async () => { const r = await axe.run(document, { resultTypes: ['violations'] }); return r.violations.map((v) => ({ id: v.id, impact: v.impact, n: v.nodes.length, sample: v.nodes.slice(0, 3).map((n) => n.target.join(' ').slice(0, 120)) })); });
      out[`${pg.id}__${vp}`] = res;
    } catch (e) { out[`${pg.id}__${vp}`] = { error: String(e.message).split('\n')[0] }; }
    await ctx.close();
  }
  await b.close();
  fs.writeFileSync(`${L.ROOT}/out/axe-${process.env.TREE}.json`, JSON.stringify(out, null, 1)); console.log('axe done', Object.keys(out).length);
})();
