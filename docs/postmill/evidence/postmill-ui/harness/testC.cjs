const fs = require('fs');
const { launch, shots, newDesign, addText, openBulk } = require('./lib2.cjs');
const out = { steps: [] };
const note = (k, v) => { out.steps.push({ k, v }); console.log(k, JSON.stringify(v)); };
(async () => {
  const { browser, ctx } = await launch();
  // ---- C1: wrong-origin page talks to the host window
  const att = await ctx.newPage();
  await att.goto('http://localhost:5601/');
  await att.evaluate(() => { window.__got = []; window.addEventListener('message', (e) => window.__got.push({ origin: e.origin, type: e.data && e.data.type })); });
  const hostP = ctx.waitForEvent('page');
  await att.evaluate(() => window.openHost());
  const host = await hostP;
  await host.waitForLoadState('load'); await host.waitForTimeout(1500);
  note('attacker-origin', await att.evaluate(() => location.origin));
  note('host-origin', await host.evaluate(() => location.origin));
  // a token that is VALID for the real Postmill origin (legit issuance), replayed from the wrong origin
  const tok = await host.evaluate(async () => (await (await fetch('/token', { method: 'POST', body: JSON.stringify({ appId: 'smartvid', origin: 'http://localhost:4200', batchId: 'bAttack000001' }) })).json()).token);
  note('legit-token-obtained-for-postmill-origin', !!tok);
  await att.evaluate((tok) => {
    const env = (type, payload, token) => ({ v: 1, type, appId: 'smartvid', batchId: 'bAttack000001', nonce: 'n' + Math.random().toString(36).slice(2, 12) + 'abcdef', expiresAt: Date.now() + 30000, ...(token ? { token } : {}), payload });
    window.send(env('hello', { client: 'postmill-bulk-create', protocol: 1 }));
    window.send(env('start-batch', { masterId: 'default', mode: 'free', aspectRatios: ['16:9'], fieldMap: { businessName: 'businessName' }, rows: [{ businessName: 'Evil Co' }] }, tok));
    window.send(env('cancel', {}, tok));
  }, tok);
  await att.waitForTimeout(2000);
  note('host-bridge-events', await host.evaluate(() => window.__events || []));
  note('host-saw-messages-from', await host.evaluate(() => (window.__recv || []).map((m) => `${m.origin}:${m.type}`)));
  note('host-renders-started', await host.evaluate(() => window.__ctl.renders.length));
  note('host-sent-anything', await host.evaluate(() => window.__log.filter((l) => l.kind === 'send').length));
  note('attacker-received-replies', await att.evaluate(() => window.__got));
  await host.screenshot({ path: `${shots}/C-1-host-rejects-wrong-origin.png` });
  // ---- C2: Postmill opened by a wrong-origin opener cannot reach a host
  const popupP = ctx.waitForEvent('page');
  await att.evaluate(() => window.open('http://localhost:4200/media/designer', 'pm2'));
  const pm = await popupP;
  await pm.waitForLoadState('networkidle');
  await newDesign(pm);
  await addText(pm, '{{business_name}}', 700, 330);
  await openBulk(pm);
  const dlg = pm.getByRole('dialog', { name: 'Bulk Create' });
  await dlg.locator('input[name=bulk-output][value=video]').check();
  await pm.waitForTimeout(600);
  await pm.screenshot({ path: `${shots}/C-2a-postmill-wrong-opener-connecting.png` });
  await pm.waitForTimeout(5000);
  await pm.screenshot({ path: `${shots}/C-2b-postmill-wrong-opener-no-host.png` });
  note('postmill-with-wrong-opener-dialog', (await dlg.getByLabel('Personalized video options').innerText()));
  note('attacker-received-after-postmill-hello', await att.evaluate(() => window.__got));
  // ---- C3: Postmill standalone (no opener/parent at all)
  const solo = await ctx.newPage();
  await solo.goto('http://localhost:4200/media/designer', { waitUntil: 'networkidle' });
  await newDesign(solo);
  await openBulk(solo);
  const d3 = solo.getByRole('dialog', { name: 'Bulk Create' });
  await d3.locator('input[name=bulk-output][value=video]').check();
  await solo.waitForTimeout(800);
  note('standalone-dialog', (await d3.getByLabel('Personalized video options').innerText()));
  await solo.screenshot({ path: `${shots}/C-3-standalone-no-host.png` });
  fs.writeFileSync('/tmp/postmill-run/e2e/testC.json', JSON.stringify(out, null, 2));
  await browser.close();
})().catch((e) => { console.error('FAIL', e); fs.writeFileSync('/tmp/postmill-run/e2e/testC.json', JSON.stringify(out, null, 2)); process.exit(1); });
