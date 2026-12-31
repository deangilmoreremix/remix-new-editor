// F8: calendar share with the switch ON and NO share row: the modal offers the form, Enable creates the link. usage: PM_FRONT=http://localhost:4200 OUT=<dir> node f8-first-link.cjs <label>
const fs = require('fs'); const L = require('./lib16.cjs'); const OUT = process.env.OUT; fs.mkdirSync(OUT, { recursive: true }); const label = process.argv[2] || 'on';
(async () => {
  const b = await L.launch(); const c = await L.newCtx(b, {}); const p = await L.newPage(c); const calls = [];
  p.on('response', async (r) => { if (/\/calendar-share/.test(r.url())) { let n = -1; try { n = (await r.body()).length; } catch {} calls.push(`${r.status()} ${r.request().method()} bodyBytes=${n}`); } });
  await p.goto(L.BASE + '/posts'); await L.settle(p, 1800);
  const btn = p.getByRole('button', { name: 'Share with client' }); const buttons = await btn.count(); const out = { label, shareButtons: buttons, apiBefore: [...p._errs.api].filter((x) => /calendar-share/.test(x)) };
  if (buttons) {
    await btn.first().click(); await p.waitForTimeout(2500);
    const t = () => p.evaluate(() => document.body.innerText);
    let txt = await t();
    out.afterOpen = { unavailable: /Client sharing is unavailable/.test(txt), enableButton: await p.getByRole('button', { name: 'Enable client link' }).count(), expiry: await p.getByLabel('Expiry date').count(), clientLinkInput: await p.getByLabel('Client link').count(), calls: [...calls] };
    await p.screenshot({ path: `${OUT}/f8-${label}-modal-open.png` });
    if (out.afterOpen.enableButton) {
      await p.getByRole('button', { name: 'Enable client link' }).click(); await p.waitForTimeout(2500);
      txt = await t(); const val = await p.getByLabel('Client link').first().inputValue().catch(() => '');
      out.afterSave = { clientLinkValue: val.replace(/[0-9a-f]{64}/, '<64-hex-token>'), tokenIsHex64: /\/share\/calendar\/[0-9a-f]{64}$/.test(val), saveSettingsButton: await p.getByRole('button', { name: 'Save settings' }).count(), disableButton: await p.getByRole('button', { name: 'Disable link' }).count(), saveError: /Could not save/.test(txt), calls: [...calls] };
      await p.screenshot({ path: `${OUT}/f8-${label}-modal-saved.png` });
      // close and reopen: the row now exists, GET returns it
      await p.keyboard.press('Escape'); await p.waitForTimeout(800); calls.length = 0;
      await p.reload(); await L.settle(p, 1500); await p.getByRole('button', { name: 'Share with client' }).first().click(); await p.waitForTimeout(2500);
      out.reopen = { saveSettingsButton: await p.getByRole('button', { name: 'Save settings' }).count(), clientLink: (await p.getByLabel('Client link').count()), calls: [...calls] };
      await p.screenshot({ path: `${OUT}/f8-${label}-modal-reopen.png` });
    }
  }
  out.pageErrors = p._errs.console.filter((x) => /^e:/.test(x)).slice(0, 5); out.blockedHosts = [...new Set(p._errs.blocked)];
  fs.writeFileSync(`${OUT}/f8-${label}.json`, JSON.stringify(out, null, 1)); console.log(JSON.stringify(out, null, 1)); await b.close();
})();
