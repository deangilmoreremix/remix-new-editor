// PM-03: drives the new Matrix "Sync now" button (patch 0025) in Chromium against the local patched build, and the same page on pristine upstream.
// usage: TREE=<upstream|patched> PARITY_ROOT=... node drive-new.cjs <outFile>
const fs = require('fs'); const path = require('path');
const L = require('./lib.cjs');
(async () => {
  const out = { tree: process.env.TREE, steps: {} };
  const browser = await L.launch();
  const ctx = await L.newCtx(browser, { vp: 'desktop', auth: true, mode: 'dark' });
  await ctx.addCookies([{ name: 'csrf_token', value: 'fixture-csrf-token-0001', url: L.BASE }]);
  const page = await L.newPage(ctx);
  const sync = [];
  page.on('response', async (r) => { if (/\/settings\/comms\/config\/matrix\/sync/.test(r.url())) { let body = ''; try { body = (await r.text()).slice(0, 200); } catch {} sync.push({ method: r.request().method(), status: r.status(), body }); } });
  await page.goto(L.BASE + '/settings/comms', { waitUntil: 'domcontentloaded' }); await L.settle(page, 1500);
  out.steps.rowsVisible = await page.getByText('Matrix', { exact: false }).count();
  const btn = page.getByRole('button', { name: 'Sync now' });
  out.steps.syncButtonCount = await btn.count();
  fs.mkdirSync(path.dirname(process.argv[2]), { recursive: true });
  await page.screenshot({ path: process.argv[2].replace(/\.json$/, '-before.png'), fullPage: false });
  if (out.steps.syncButtonCount) {
    await btn.first().click(); await page.waitForTimeout(1500);
    out.steps.syncRequests = sync.slice();
    out.steps.toastText = await page.evaluate(() => (document.body.innerText.match(/(Background jobs[^\n]*|Sync[^\n]*|cooldown[^\n]*|wait[^\n]*)/gi) || []).slice(0, 6));
    await page.screenshot({ path: process.argv[2].replace(/\.json$/, '-after.png'), fullPage: false });
    await btn.first().click().catch(() => {}); await page.waitForTimeout(1200);
    out.steps.syncRequestsAfterSecondClick = sync.slice();
    out.steps.dialogOpened = await page.getByRole('dialog').count();
  }
  out.errs = { console: page._errs.console.slice(0, 10), http: page._errs.http.slice(0, 10) };
  fs.writeFileSync(process.argv[2], JSON.stringify(out, null, 1)); console.log(JSON.stringify(out, null, 1));
  await browser.close();
})();
