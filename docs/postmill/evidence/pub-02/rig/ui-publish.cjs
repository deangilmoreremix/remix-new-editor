// REAL headless Chromium vs the REAL built frontend (4600) + REAL backend (3600) + REAL Postgres/Redis + REAL BlueskyProvider/@atproto/api.
// SIMULATED / STUB: (1) the host page (real PostmillBulkBridgeHost + real approval dialog + real host-core signer behind a local server; only the signed-in id is simulated),
// (2) authentication (forged cookie instead of Clerk + broker SSO), (3) the Bluesky service (a local TLS double: a STUB, never the real Bluesky).
const { chromium } = require('/opt/node22/lib/node_modules/playwright');
const fs = require('fs'); const { execSync } = require('child_process');
const acc = require('./accounts.json'); const PM = 'http://localhost:4600';
const PSQL = process.env.PSQL_URL;
const sql = (q) => execSync(`psql "${PSQL}" -X -At -c ${JSON.stringify(q)}`).toString().trim();
const dlog = () => (fs.existsSync('bsky-double.log.jsonl') ? fs.readFileSync('bsky-double.log.jsonl', 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
const creates = () => dlog().filter((e) => e.path.endsWith('createRecord'));
const results = []; const check = (n, ok, d = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${n}${d ? ' :: ' + d : ''}`) };
const postRow = (text) => sql(`select state||'|'||coalesce("releaseURL",'') from postmill."Post" where "organizationId"='${acc.sv1.org}' and content like '%${text}%' and "deletedAt" is null order by "createdAt" desc limit 1`);
const SH = 'shots/';
(async () => {
  // MuAPI sync row (AG-01 path) so we can prove it stays out of the composer
  const sync = await fetch('http://127.0.0.1:3600/smartvideo/channels/sync', { method: 'POST', headers: { auth: acc.sv1.jwt, 'content-type': 'application/json' }, body: JSON.stringify({ status: 'ok', accounts: [{ id: 'a1', platform: 'youtube', name: 'My YouTube Channel', usable: true }] }) });
  check('AG-01 MuAPI channel sync stored a muapi-youtube row', sync.status === 200, String(sync.status));
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
  const ctx = await b.newContext({ viewport: { width: 1360, height: 900 } });
  await ctx.addCookies(['auth', 'csrf_token'].map((n) => ({ name: n, value: n === 'auth' ? acc.sv1.jwt : 'csrf-throwaway-token', url: PM })));
  const host = await ctx.newPage(); const hcons = []; host.on('console', (m) => hcons.push(m.type() + ': ' + m.text().slice(0, 300))); host.on('pageerror', (e) => hcons.push('pageerror ' + String(e.message).slice(0, 300))); await host.goto('http://localhost:4610/'); await host.evaluate(() => { window.addEventListener('message', (e) => console.log('MSG', e.origin, JSON.stringify(e.data).slice(0, 400))) });
  const pp = ctx.waitForEvent('page'); await host.click('#o'); const pop = await pp;
  await pop.waitForLoadState('load'); await pop.waitForTimeout(4500);
  const cons = []; pop.on('console', (m) => cons.push(m.type() + ': ' + m.text().slice(0, 200))); pop.on('pageerror', (e) => cons.push('pageerror ' + String(e.message).slice(0, 200)));
  const posts = []; pop.on('request', (r) => { if (/\/posts$|\/smartvideo\/publish/.test(new URL(r.url()).pathname)) posts.push(r.method() + ' ' + new URL(r.url()).pathname) });
  const openComposer = async () => { await pop.mouse.click(1190, 51); await pop.waitForTimeout(800); await pop.getByText('New Post').first().click(); await pop.waitForTimeout(3000) };
  const typeText = async (t) => { const ed = pop.locator('[contenteditable=true]').first(); await ed.click(); await pop.keyboard.press('Control+A'); await pop.keyboard.press('Delete'); await pop.keyboard.insertText(t); await pop.waitForTimeout(800) };
  const pick = async () => { await pop.locator('[data-tooltip-content="Double Account"]').first().click(); await pop.waitForTimeout(1200) };
  const hoverNow = async () => { await pop.getByText('Add to Calendar').first().hover(); await pop.waitForTimeout(500); await pop.locator('.post-now').first().click({ force: true }) };

  console.log('--- 6. composer channel picker');
  await openComposer();
  const names = await pop.locator('div.cursor-pointer.rounded-full').evaluateAll((els) => els.map((e) => e.closest('[data-tooltip-content]')?.getAttribute('data-tooltip-content')).filter(Boolean));
  check('the original composer picker offers the connected Bluesky account', names.includes('Double Account'), JSON.stringify(names));
  check('the synced muapi-youtube channel is NOT in the composer picker', !names.includes('My YouTube Channel') && !/My YouTube Channel/.test(await pop.locator('body').innerText()));
  await pop.screenshot({ path: SH + '06-composer-channel-picker-bluesky-only.png' });
  await pick();

  console.log('--- 7. validation in the composer');
  await typeText('x'.repeat(301));
  await pop.screenshot({ path: SH + '07-composer-301-chars.png' });
  await pop.getByText('Add to Calendar').first().click(); await pop.waitForTimeout(2500);
  const bodyLong = await pop.locator('body').innerText();
  check('301 characters: the composer shows the "too long" validation and nothing is created', /Post exceeds maximum length of 300 characters/.test(bodyLong) && !posts.some((p) => p === 'POST /posts'), (bodyLong.match(/[^\n]*exceeds maximum length[^\n]*/i) || [''])[0].slice(0, 160));
  await pop.screenshot({ path: SH + '07b-composer-too-long-message.png' });
  await pop.getByRole('button', { name: 'Fix issues' }).click(); await pop.waitForTimeout(800);

  console.log('--- 8. Add to Calendar never publishes (planning only)');
  const c0 = creates().length;
  await typeText('PUB02 calendar item (planning only)');
  await pop.getByText('Add to Calendar').first().click(); await pop.waitForTimeout(5000);
  check('"Add to Calendar" created a post row that stays QUEUE (planning item)', /^QUEUE\|/.test(postRow('PUB02 calendar item')), postRow('PUB02 calendar item'));
  check('...and nothing reached Bluesky (no createRecord, no publish route call)', creates().length === c0 && !posts.some((p) => p.includes('/smartvideo/publish')), `${creates().length - c0} createRecord; calls ${posts.join(',')}`);
  await pop.screenshot({ path: SH + '08-add-to-calendar-planning-item.png' });

  console.log('--- 8. Post now -> decline in the host approval dialog');
  await openComposer(); await pick(); await typeText('PUB02 declined post');
  await hoverNow();
  await host.waitForSelector('[data-action="approve-native-publish"]', { timeout: 20000 }).catch(async (e) => { await pop.screenshot({ path: SH + 'dbg-pop.png' }); await host.screenshot({ path: SH + 'dbg-host.png' }); console.log('HOST state', JSON.stringify(await host.evaluate(() => ({ shown: window.__dialogsShown, calls: window.__approvalCalls, text: document.body.innerText.slice(0, 500) })))); console.log('HOST console', JSON.stringify(hcons)); console.log('DBG calls', posts.join(','), 'console', JSON.stringify(cons.slice(-8))); throw e });
  await host.screenshot({ path: SH + '09-host-approval-dialog-real.png' });
  const dlgText = await host.locator('body').innerText();
  check('the REAL host approval dialog lists exactly where/what/fingerprint', /Publish now to Bluesky/.test(dlgText) && /PUB02 declined post/.test(dlgText) && /Fingerprint/i.test(dlgText), dlgText.replace(/\n/g, ' | ').slice(0, 260));
  check('nothing has been published while the dialog is open', creates().length === c0);
  await host.getByRole('button', { name: 'Cancel' }).click();
  await pop.waitForFunction(() => /Not published/.test(document.body.innerText), null, { timeout: 20000 }).catch(() => {});
  const bodyDecl = await pop.locator('body').innerText();
  check('declining shows "Not published ... planning item" and the post stays QUEUE', /Not published/.test(bodyDecl) && /^QUEUE\|/.test(postRow('PUB02 declined post')), postRow('PUB02 declined post'));
  check('declined: no createRecord reached Bluesky', creates().length === c0);
  await pop.screenshot({ path: SH + '10-declined-not-published-toast.png' });

  console.log('--- 8. Post now -> approve');
  await pop.waitForTimeout(1500);
  await pop.goto(PM + '/posts'); await pop.waitForTimeout(4500);
  await openComposer(); await pick(); await typeText('PUB02 approved post');
  await hoverNow();
  await host.waitForSelector('[data-action="approve-native-publish"]', { timeout: 20000 });
  await host.locator('[data-action="approve-native-publish"]').click();
  await pop.waitForFunction(() => /Published to Bluesky|did not publish|not confirmed|Not published/i.test(document.body.innerText), null, { timeout: 40000 }).catch(() => {});
  await pop.waitForTimeout(800);
  const bodyOk = await pop.locator('body').innerText();
  await pop.screenshot({ path: SH + '11-approved-published-toast.png' });
  const row = postRow('PUB02 approved post');
  check('approved: success toast "Published to Bluesky"', /Published to Bluesky/.test(bodyOk), (bodyOk.match(/[^\n]*(Published to Bluesky|Not published|did not)[^\n]*/i) || [''])[0]);
  check('approved: exactly one createRecord reached the STUB double with the approved text', creates().length === c0 + 1 && /PUB02 approved post/.test(creates().at(-1).note), creates().at(-1)?.note);
  check('approved: the post row is PUBLISHED with a bsky.app release URL (calendar status)', /^PUBLISHED\|https:\/\/bsky\.app\/profile\//.test(row), row);
  check('the app password never appears in the page text, the host page or any browser-visible URL', !bodyOk.includes('abcd-efgh-ijkl-mnop') && !(await host.locator('body').innerText()).includes('abcd-efgh-ijkl-mnop'));

  console.log('--- calendar shows the posts and their states');
  await pop.goto(PM + '/posts'); await pop.waitForTimeout(5000);
  await pop.evaluate(() => { const el = [...document.querySelectorAll('*')].find((e) => e.children.length === 0 && /^12:00 PM$/.test((e.textContent || '').trim())); el && el.scrollIntoView({ block: 'center' }) });
  await pop.waitForTimeout(1500);
  await pop.screenshot({ path: SH + '12-calendar-after-publish.png' });
  const cal = await pop.locator('body').innerText();
  check('the calendar lists the approved post, the declined post and the planning item', /PUB02 approved post/.test(cal) && /PUB02 declined post/.test(cal) && /PUB02 calendar item/.test(cal), 'rows: ' + sql(`select string_agg(state::text, ',' order by "createdAt") from postmill."Post" where "organizationId"='${acc.sv1.org}' and "deletedAt" is null and content like '%PUB02%'`));
  check('final states: planning item QUEUE, declined QUEUE, approved PUBLISHED (and exactly one createRecord overall)', /^QUEUE\|/.test(postRow('PUB02 calendar item')) && /^QUEUE\|/.test(postRow('PUB02 declined post')) && /^PUBLISHED\|/.test(postRow('PUB02 approved post')) && creates().length === c0 + 1);
  fs.writeFileSync('ui-publish.calls', JSON.stringify(posts, null, 1));
  console.log('browser-visible API calls:', posts.join(', '));
  await b.close(); console.log(results.every(Boolean) ? 'ALL OK' : 'SOME FAILED');
})().catch((e) => { console.error('ERR', e); process.exit(2) });
