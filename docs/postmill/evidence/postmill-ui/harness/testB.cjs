// Video-output path of the patched dialog against a local cross-origin TEST host page (real postMessage, real bridge host code, fake exporter).
const fs = require('fs');
const { launch, shots, newDesign, addText, openBulk } = require('./lib2.cjs');
const out = { steps: [] };
const note = (k, v) => { out.steps.push({ k, v }); console.log(k, JSON.stringify(v)); };
const HOST = 'http://127.0.0.1:5600/';
(async () => {
  const { browser, ctx } = await launch();
  const host = await ctx.newPage();
  await host.goto(HOST); await host.waitForTimeout(1500);
  note('host-ready', await host.evaluate(() => window.__log.at(-1)));
  // Open Postmill from the host via window.open (cross-origin popup with window.opener = host)
  const popupP = ctx.waitForEvent('page');
  await host.click('#open');
  const pm = await popupP;
  await pm.waitForLoadState('networkidle');
  note('popup-url', pm.url());
  await newDesign(pm);
  await addText(pm, '{{business_name}}', 700, 330);
  await openBulk(pm);
  const dlg = pm.getByRole('dialog', { name: 'Bulk Create' });
  await dlg.locator('input[name=bulk-output][value=video]').check();
  await pm.waitForTimeout(2500);
  await dlg.locator('input[type=file]').setInputFiles('/tmp/postmill-run/data/businesses-https.csv');
  await pm.waitForTimeout(1000);
  await pm.screenshot({ path: `${shots}/B-1-video-options-connected.png` });
  const optionsText = await dlg.getByLabel('Personalized video options').innerText();
  note('video-options-ui', optionsText.slice(0, 900));
  note('mode-radios', await dlg.locator('input[name=bulk-video-mode]').evaluateAll((els) => els.map((e) => ({ v: e.value, disabled: e.disabled, checked: e.checked }))));
  note('aspect-boxes', await dlg.locator('input[type=checkbox]').evaluateAll((els) => els.map((e) => ({ label: e.parentElement.innerText.trim(), checked: e.checked }))));
  note('master-options', await dlg.getByLabel('Master video').locator('option').allInnerTexts());
  note('auto-mapping', await dlg.locator('select[aria-label^="Column for"]').evaluateAll((els) => els.map((e) => [e.getAttribute('aria-label'), e.value])));
  await host.screenshot({ path: `${shots}/B-2-host-after-hello.png` });
  note('host-log-after-hello', await host.evaluate(() => window.__log.filter((l) => ['recv', 'token-issued', 'send'].includes(l.kind)).map((l) => `${l.kind}:${l.type || ''}:${l.origin || ''}`)));

  // Batch 1: 16:9 + 9:16, one row fails once (retry demo)
  await dlg.getByLabel('Aspect ratios', { exact: false }).locator('label:has-text("9:16") input').check().catch(async () => { await dlg.locator('label:has-text("9:16") input').check(); });
  await host.evaluate(() => { window.__ctl.delayMs = 500; window.__ctl.failOnceNames.add('Harbor Coffee Roasters'); window.__ctl.renders.length = 0; window.__ctl.peak = 0; });
  const startBtn = dlg.getByRole('button', { name: /^Create \d+ videos$/ });
  note('start-button', await startBtn.innerText());
  await startBtn.click();
  await pm.waitForTimeout(2200);
  await pm.screenshot({ path: `${shots}/B-3-progress-midrun.png` });
  note('midrun-dialog', (await dlg.innerText()).split('\n').filter((l) => /rendered|Rendering|%|Row|·/.test(l)).slice(0, 10));
  for (let i = 0; i < 60; i++) { if (/Videos rendered/.test(await dlg.innerText())) break; await pm.waitForTimeout(500); }
  await pm.screenshot({ path: `${shots}/B-4-finished-with-failure.png` });
  const recv = await host.evaluate(() => window.__recv.filter((m) => m.type === 'start-batch').map((m) => ({ origin: m.origin, hasToken: m.hasToken, mode: m.payload.mode, masterId: m.payload.masterId, aspects: m.payload.aspectRatios, rows: m.payload.rows.length, fieldMap: m.payload.fieldMap, row0: m.payload.rows[0] })));
  note('host-received-start-batch', recv);
  note('host-max-concurrent-renders', await host.evaluate(() => window.__ctl.peak));
  note('host-render-order', await host.evaluate(() => window.__ctl.renders.map((r) => `${r.name}|${r.aspect}`)));
  note('finished-dialog-rows', (await dlg.innerText()).split('\n').filter((l) => /rendered|failed|Retry|Open video|fake|Row|·/.test(l)).slice(0, 40));
  // Retry the failed row
  const retry = dlg.getByRole('button', { name: 'Retry' });
  note('retry-buttons', await retry.count());
  await host.evaluate(() => { window.__ctl.renders.length = 0; });
  await retry.first().click();
  await pm.waitForTimeout(2500);
  await pm.screenshot({ path: `${shots}/B-5-after-retry.png` });
  note('after-retry-host-renders', await host.evaluate(() => window.__ctl.renders.map((r) => `${r.name}|${r.aspect}`)));
  note('after-retry-retry-buttons', await retry.count());
  note('after-retry-counts', (await dlg.innerText()).split('\n').filter((l) => /rendered ·/.test(l)));
  note('host-recv-types', await host.evaluate(() => window.__recv.map((m) => m.type)));
  note('host-sent-log-tail', await host.evaluate(() => window.__log.filter((l) => l.kind === 'send').map((l) => `${l.type}${l.state ? ':' + l.state : ''}${l.status ? ':' + l.status : ''}${l.row !== undefined ? '#' + l.row : ''}`).slice(-14)));

  // Batch 2: Cancel
  await dlg.getByRole('button', { name: 'Start another batch' }).click();
  await pm.waitForTimeout(2500);
  await host.evaluate(() => { window.__ctl.delayMs = 2000; window.__ctl.renders.length = 0; window.__ctl.failOnceNames.clear(); window.__recv.length = 0; });
  // after reset the file/mapping are kept by the dialog; check state
  note('post-reset-dialog', (await dlg.innerText()).split('\n').filter((l) => /rows loaded|Create \d+|Connecting|SmartVideo/.test(l)));
  await dlg.locator('input[type=file]').setInputFiles('/tmp/postmill-run/data/businesses-https.csv');
  await pm.waitForTimeout(800);
  const start2 = dlg.getByRole('button', { name: /^Create \d+ videos$/ });
  await start2.click();
  await pm.waitForTimeout(3200);
  await pm.screenshot({ path: `${shots}/B-6-before-cancel.png` });
  await dlg.getByRole('button', { name: 'Cancel', exact: true }).click();
  await pm.waitForTimeout(4500);
  await pm.screenshot({ path: `${shots}/B-7-after-cancel.png` });
  note('after-cancel-dialog', (await dlg.innerText()).split('\n').filter((l) => /cancel|Cancel|rendered ·|Rendering|Videos/.test(l)));
  note('host-recv-after-cancel', await host.evaluate(() => window.__recv.map((m) => `${m.type}:${m.hasToken}`)));
  note('host-renders-after-cancel', await host.evaluate(() => window.__ctl.renders.length));
  note('host-events', await host.evaluate(() => window.__events || []));
  fs.writeFileSync('/tmp/postmill-run/e2e/testB.json', JSON.stringify(out, null, 2));
  await browser.close();
})().catch((e) => { console.error('FAIL', e); fs.writeFileSync('/tmp/postmill-run/e2e/testB.json', JSON.stringify(out, null, 2)); process.exit(1); });
