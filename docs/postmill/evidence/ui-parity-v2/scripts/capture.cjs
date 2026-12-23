// usage: node capture.cjs <treeLabel> [--only=regex] [--skip-routes] [--skip-inter] [--skip-light]
const fs = require('fs');
const path = require('path');
const L = require('./lib.cjs');
const { routeStates, extraStates } = require('./states.cjs');
const { list: INTER } = require('./interactions.cjs');
const tree = process.argv[2];
const arg = (n) => (process.argv.find((a) => a.startsWith('--' + n + '=')) || '').split('=')[1];
const flag = (n) => process.argv.includes('--' + n);
const only = arg('only') ? new RegExp(arg('only')) : null;
const OUT = path.join(L.ROOT, 'out', process.env.OUTDIR || 'ui', tree);
fs.mkdirSync(path.join(OUT, 'png'), { recursive: true });
const LIGHT_IDS = /^(r-user-me|r-replies|r-analytics|r-campaigns|r-billing|r-setup|i-cal-day|i-cal-list|i-composer-repeat-menu|i-composer-typed|i-settings-index|i-user-security-sessions|i-cal-share-with-client|x-share-calendar|r-dashboard|r-posts|r-agents|r-settings|r-media-designer|r-files|r-media|r-brands|r-campaigns|r-auth-login|r-auth|r-share-design-parity-share-token|i-composer|i-add-channel|i-cal-week|i-cal-month)$/;
const DATA = path.join(OUT, 'data.json');
const data = fs.existsSync(DATA) ? JSON.parse(fs.readFileSync(DATA, 'utf8')) : {};
const save = () => fs.writeFileSync(DATA, JSON.stringify(data));

async function run(browser, st, vp, mode) {
  const key = `${st.id}__${vp}__${mode}`;
  if (only && !only.test(key)) return;
  const rec = { key, id: st.id, group: st.group, vp, mode, url: st.url || st.path, auth: st.auth !== false };
  const ctx = await L.newCtx(browser, { vp, auth: st.auth !== false, mode, cookies: st.cookies || [], tour: !!st.tour });
  const page = await L.newPage(ctx);
  try {
    const resp = await page.goto(L.BASE + (st.url || st.path), { waitUntil: 'domcontentloaded', timeout: 45000 });
    rec.status = resp ? resp.status() : null;
    await L.settle(page, 1000);
    if (st.steps) { await st.steps(page); await L.settle(page, 700); }
    rec.finalUrl = page.url().replace(L.BASE, '');
    const ex = await L.extract(page);
    Object.assign(rec, ex);
    const file = `${key}.png`;
    await page.screenshot({ path: path.join(OUT, 'png', file), fullPage: true, animations: 'disabled', timeout: 30000 });
    rec.png = file;
    fs.mkdirSync(path.join(OUT, 'png-n'), { recursive: true });
    await L.neutralise(page);
    await page.screenshot({ path: path.join(OUT, 'png-n', file), fullPage: true, animations: 'disabled', timeout: 30000 });
    rec.pngN = file;
    rec.rendered = true;
  } catch (e) {
    rec.rendered = false;
    rec.error = String(e.message || e).split('\n')[0].slice(0, 300);
    try { rec.finalUrl = page.url().replace(L.BASE, ''); await page.screenshot({ path: path.join(OUT, 'png', key + '.png'), fullPage: true, timeout: 15000 }); rec.png = key + '.png'; } catch {}
  }
  rec.errs = { console: page._errs.console.slice(0, 20), failed: page._errs.failed.slice(0, 20), http: page._errs.http.slice(0, 20), blocked: [...new Set(page._errs.blocked)] };
  const cnt = {}; for (const a of page._errs.api) cnt[a] = (cnt[a] || 0) + 1; rec.api = cnt;
  data[key] = rec;
  save();
  await ctx.close();
  process.stdout.write(`${rec.rendered ? 'ok ' : 'ERR'} ${key} ${rec.finalUrl || ''} ${rec.error || ''}\n`);
}
(async () => {
  const browser = await L.launch();
  const jobs = [];
  if (flag('extra')) for (const st of extraStates()) { for (const vp of ['desktop', 'mobile']) jobs.push([st, vp, 'dark']); }
  if (!flag('skip-routes') && !flag('extra')) for (const st of routeStates()) { for (const vp of ['desktop', 'mobile']) { jobs.push([st, vp, 'dark']); if (!flag('skip-light') && LIGHT_IDS.test(st.id)) jobs.push([st, vp, 'light']); } }
  if (!flag('skip-inter') && !flag('extra')) for (const st of INTER) { st.group = 'interaction'; for (const vp of ['desktop', 'mobile']) { jobs.push([st, vp, 'dark']); if (!flag('skip-light') && LIGHT_IDS.test(st.id) && vp === 'desktop') jobs.push([st, vp, 'light']); } }
  // modest concurrency: 3 workers
  let i = 0;
  const worker = async () => { while (i < jobs.length) { const j = jobs[i++]; await run(browser, ...j); } };
  await Promise.all(Array.from({ length: Number(process.env.WORKERS || 3) }, () => worker()));
  await browser.close();
  console.log('done', Object.keys(data).length);
})();
