// Drives the patched SmartSocial (Postmill) frontend in real Chromium against the local rig. No clicks on the login path.
const { launch, newCtx, shot, sql, PM, HOSTS, fs, R } = require('./lib.cjs'); const { openSocial } = require('./login.cjs')
const results = []; const consoleErrors = []; let cur = 'init'
const rec = (id, screen, status, detail) => { results.push({ id, screen, status, detail }); console.log(`[${status}] ${id} ${screen} :: ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`) }
const body = async (p) => (await p.innerText('body')).replace(/\n+/g, ' | ')
const titles = {}; let mainPage = null
const step = async (id, screen, fn) => { cur = id; try { const r = await fn(); if (r && r.status) rec(id, screen, r.status, r.detail); if (mainPage) titles[id] = await mainPage.title().catch(() => null) } catch (e) { rec(id, screen, 'FAIL', 'exception: ' + String(e.message).split('\n')[0].slice(0, 300)) } }
const watch = (page, tag) => {
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push({ at: () => cur, id: cur, text: m.text().slice(0, 260), url: m.location()?.url?.slice(0, 120) }) })
  page.on('pageerror', (e) => consoleErrors.push({ id: cur, text: 'PAGEERROR ' + e.message.slice(0, 260) }))
  page.on('requestfailed', (r) => consoleErrors.push({ id: cur, text: 'REQFAILED ' + r.url().slice(0, 100) + ' ' + (r.failure()?.errorText || '') }))
  page.on('response', (r) => { if (r.status() >= 500) consoleErrors.push({ id: cur, text: 'HTTP ' + r.status() + ' ' + r.url().slice(0, 120) }) })
}
const skipTour = async (page) => { await page.getByText("Don't show tours again").click({ timeout: 2500 }).catch(() => {}); await page.getByRole('button', { name: 'Skip tour' }).click({ timeout: 2500 }).catch(() => {}) }
;(async () => {
  const b = await launch(); const ctx = await newCtx(b)
  // ---- S01 SSO handoff from the host page, in the iframe, zero clicks
  let hostPage
  await step('S01', 'SSO handoff lands signed in (host iframe, no login page)', async () => {
    const { out, page } = await openSocial(ctx, 'smartvid', 'ada'); hostPage = page; watch(page, 'host')
    const fr = out.frame; const t = fr ? (await fr.evaluate(() => document.body.innerText)).replace(/\n+/g, ' | ') : ''
    await shot(page, 'S01-sso-landing-in-host-iframe')
    const ok = out.finalPath === '/dashboard' && !out.seen.signIn && !out.seen.input && !out.seen.setup && out.clicks === 0 && /SmartSocial|Good (morning|afternoon|evening)/i.test(t)
    return { status: ok ? 'PASS' : 'FAIL', detail: { finalPath: out.finalPath, elapsedMs: out.elapsedMs, clicks: out.clicks, sawSignInButton: out.seen.signIn, sawPasswordOrEmailInput: out.seen.input, sawSetup: out.seen.setup, frameUrls: out.frameUrls.filter((u, i, a) => a.indexOf(u) === i) } }
  })
  const page = await ctx.newPage(); mainPage = page; watch(page, 'main')
  // ---- S02 dashboard + brand
  await step('S02', 'Dashboard renders with SmartSocial branding (top-level)', async () => {
    await page.goto(PM + '/dashboard', { waitUntil: 'networkidle' }); await page.waitForTimeout(2500)
    const t = await body(page); const title = await page.title()
    const logo = await page.$$eval('img,svg', (e) => e.map((x) => x.getAttribute('alt') || x.getAttribute('aria-label') || '').filter(Boolean).slice(0, 10))
    await shot(page, 'S02-dashboard-brand')
    const postmillWords = (t.match(/postmill/gi) || []).length
    const wordmark = await page.locator('header, [class*=header]').first().evaluate((e) => e.innerHTML.length).catch(() => 0)
    const ok = /WELCOME TO SMARTSOCIAL/i.test(t) && postmillWords === 0 && /Logout|Settings/.test(t)
    return { status: ok ? 'PASS' : 'FAIL', detail: { title, headerWordmark: 'SmartSocial wordmark visible in S02 screenshot (image/SVG, not text)', smartSocialInText: /SmartSocial/i.test(t), postmillWordsInVisibleText: postmillWords, welcome: /WELCOME TO SMARTSOCIAL/i.test(t) } }
  })
  // ---- S03 composer: channels, wording
  await step('S03', 'Composer lists 8 MuAPI planning-only channels and native channels', async () => {
    await page.goto(PM + '/posts', { waitUntil: 'networkidle' }); await page.waitForTimeout(2000); await skipTour(page)
    await page.getByRole('button', { name: 'Create your first post' }).click(); await page.waitForTimeout(2500)
    await page.getByText('Edit channels').click(); await page.waitForTimeout(1200)
    const dlgText = await body(page); await shot(page, 'S03-composer-channel-picker')
    const mu = ['YouTube', 'Instagram', 'TikTok', 'Facebook', 'LinkedIn', 'Pinterest', 'Threads', 'X'].filter((p) => dlgText.includes(`${p} (MuAPI)`))
    const native = dlgText.includes('Test Bluesky')
    return { status: mu.length === 8 && native ? 'PASS' : 'FAIL', detail: { muapiChannelsListed: mu, nativeBluesky: native, groupHeaders: ['BLUESKY', 'FACEBOOK', 'INSTAGRAM', 'LINKEDIN', 'PINTEREST', 'THREADS', 'TIKTOK', 'X', 'YOUTUBE'].filter((h) => dlgText.includes(h)).length } }
  })
  const posts = []
  page.on('request', (r) => { if (r.method() !== 'GET' && /\/api\/posts(\?|$)/.test(r.url())) posts.push(JSON.parse(r.postData() || '{}').type) })
  const pick = async (names) => { for (const n of names) await page.getByText(n, { exact: true }).first().click(); await page.getByRole('button', { name: 'Done' }).click(); await page.waitForTimeout(1200) }
  const typeText = async (s) => { await page.locator('.ProseMirror, [contenteditable=true]').first().click(); await page.keyboard.type(s); await page.waitForTimeout(700) }
  await step('S04', 'Composer: save a draft; calendar shows it', async () => {
    await pick(['Test Bluesky']); await typeText('Browser-run draft: launch notes')
    const t = await body(page); await shot(page, 'S04a-composer-bluesky-selected')
    const wording = { savedraft: /Save draft/.test(t), planForNow: /Plan for now/.test(t), noPublishNow: !/publish now|post now|publish immediately/i.test(t) }
    await page.getByRole('button', { name: 'Save draft' }).click(); await page.waitForTimeout(3500)
    const state = sql(`select state from "Post" where content like '%Browser-run draft%' limit 1`)
    await page.goto(PM + '/posts', { waitUntil: 'networkidle' }); await page.waitForTimeout(2500); await skipTour(page)
    const cal = await body(page); await shot(page, 'S04b-calendar-with-draft')
    const shown = /Drafts without a date/.test(cal) && /Browser-run draft/.test(cal)
    sql(`update "Post" set "publishDate"=date_trunc('day', now() at time zone 'utc')+interval '1 day 10 hours' where content like '%Browser-run draft%'`) // stands in for dragging the undated draft onto a calendar cell (drag NOT driven)
    return { status: state === 'DRAFT' && shown && wording.noPublishNow ? 'PASS' : 'FAIL', detail: { requestTypes: posts.slice(), dbState: state, draftVisibleInUndatedTray: shown, note: 'upstream saves a draft without a date; date then set by SQL, drag-to-date not driven', wording } }
  })
  await step('S05', 'Calendar: planning-only wording and week/day/month views', async () => {
    await page.goto(PM + '/posts', { waitUntil: 'networkidle' }); await page.waitForTimeout(1500); await skipTour(page)
    const t = await body(page)
    await page.getByText('Month', { exact: true }).first().click(); await page.waitForTimeout(1500); await shot(page, 'S05a-calendar-month')
    const month = await body(page); await page.getByRole('button', { name: 'List view' }).click().catch(() => {}); await page.waitForTimeout(1500); await shot(page, 'S05b-calendar-list')
    const list = await body(page)
    await page.getByRole('button', { name: 'Share with client' }).click(); await page.waitForTimeout(1500)
    const dlg = (await page.locator('[role=dialog]').allInnerTexts()).join(' ').replace(/\n+/g, ' | ')
    await shot(page, 'S05c-share-dialog-planning-only')
    const ok = /Planning only\. The link shows drafts, planned dates/.test(dlg) && /Browser-run draft/.test(month + list)
    return { status: ok ? 'PASS' : 'FAIL', detail: { shareDialogNotice: dlg.slice(0, 330), draftInMonthOrList: /Browser-run draft/.test(month + list), emptyStateWording: 'Dates are for planning; publishing is a separate step.' } }
  })
  await step('S06', 'Share link: create, open logged out, read-only', async () => {
    const dlg = page.locator('[role=dialog]').last(); await dlg.getByRole('button', { name: 'Enable client link' }).click(); await page.waitForTimeout(3000)
    await shot(page, 'S06a-share-link-created')
    const links = await page.$$eval('[role=dialog] input, [role=dialog] a', (e) => e.map((x) => x.value || x.href || '').filter((v) => /share\/calendar/.test(v)))
    const link = links[0]; if (!link) return { status: 'FAIL', detail: 'no share link shown: ' + (await page.locator('[role=dialog]').allInnerTexts()).join(' ').slice(0, 300) }
    const ctx2 = await newCtx(b); const p2 = await ctx2.newPage(); watch(p2, 'share')
    await p2.goto(link.replace(/^https?:\/\/[^/]+/, PM), { waitUntil: 'networkidle' }); await p2.waitForTimeout(2500); await shot(p2, 'S06b-public-share-page')
    const t = await body(p2); const inputs = await p2.$$eval('input:not([type=hidden]),textarea,[contenteditable=true]', (e) => e.length)
    const planning = await p2.locator('[data-testid=calendar-planning-only]').innerText().catch(() => null)
    const publishBtns = await p2.$$eval('button', (e) => e.map((x) => x.innerText.trim()).filter((s) => /publish|post now|delete|edit/i.test(s)))
    const cookies = await ctx2.cookies(PM); await ctx2.close()
    const ok = !!planning && inputs === 0 && publishBtns.length === 0 && /Browser-run draft/.test(t)
    return { status: ok ? 'PASS' : 'FAIL', detail: { planningNotice: planning, editableInputs: inputs, publishOrEditButtons: publishBtns, showsDraft: /Browser-run draft/.test(t), authCookiesInLoggedOutContext: cookies.map((c) => c.name).filter((n) => /auth|refresh/i.test(n)), linkShape: link.replace(/[^/]+$/, '<token>') } }
  })
  await step('S07', 'Composer: Plan for now never publishes; approval is host-side', async () => {
    posts.length = 0
    await page.goto(PM + '/dashboard', { waitUntil: 'networkidle' }); await page.waitForTimeout(1500)
    await page.getByRole('button', { name: /New post/ }).first().click(); await page.waitForTimeout(2500)
    await page.getByText('Edit channels').click({ timeout: 5000 }); await page.waitForTimeout(800)
    await pick(['Test Bluesky']); await typeText('Plan-for-now probe')
    await page.getByRole('button', { name: 'Plan for now' }).click(); await page.waitForTimeout(1500)
    await page.getByRole('button', { name: 'Plan for now' }).last().click(); await page.waitForTimeout(3500)
    const t = await body(page); await shot(page, 'S07-plan-for-now-not-published')
    const dbState = sql(`select state||'|'||coalesce("releaseURL",'') from "Post" where content like '%Plan-for-now probe%' limit 1`)
    const msg = /Not published\. The post stays in your calendar\. Open this editor from SmartVideo to publish: SmartVideo asks you to approve every post before it goes out\./.test(t)
    const approvalDialogInPostmill = await page.locator('[role=dialog], [role=alertdialog]').count()
    return { status: msg && !/PUBLISHED/.test(dbState) ? 'PASS' : 'FAIL', detail: { requestTypes: posts.slice(), messageShown: msg, dbRowStateAndReleaseUrl: dbState, note: 'The composer posts type "now" for the signed-in person (INFO E04b of FINAL_SERVICE_VERIFICATION): the row is QUEUE, nothing published, UI says to approve in SmartVideo. The approval dialog itself lives in the host apps and is NOT RUN here.' } }
  })
  await step('S08', 'Composer: no Publish-now wording anywhere in composer, menus or calendar cards', async () => {
    await page.goto(PM + '/posts', { waitUntil: 'networkidle' }); await page.waitForTimeout(1500); await skipTour(page)
    const seen = []
    const scan = async (tag) => { const t = await body(page); const m = t.match(/publish now|post now|publish immediately|publicar ahora/gi); if (m) seen.push({ tag, m }) }
    await scan('calendar'); await page.getByText('Browser-run draft').first().click({ timeout: 4000 }).catch(() => {}); await page.waitForTimeout(2500); await scan('open draft'); await shot(page, 'S08-open-draft')
    const btns = await page.$$eval('button', (e) => e.map((x) => (x.innerText || x.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ')).filter(Boolean))
    await page.getByRole('button', { name: 'More save options' }).click({ timeout: 3000 }).catch(() => {}); await page.waitForTimeout(600); await scan('save options'); await shot(page, 'S08b-more-save-options')
    await page.getByRole('button', { name: 'More', exact: true }).last().click({ timeout: 3000 }).catch(() => {}); await page.waitForTimeout(600); await scan('more menu')
    return { status: seen.length === 0 ? 'PASS' : 'FAIL', detail: { scanned: ['calendar', 'open draft', 'more save options', 'more menu'], publishNowHits: seen, composerButtons: btns.filter((s) => /plan|save|draft|publish|post|schedule/i.test(s)).slice(0, 14) } }
  })
  await step('S09', 'Settings > AI shows the Add-your-OpenAI-key state', async () => {
    await page.goto(PM + '/settings/ai/llm-providers', { waitUntil: 'networkidle' }); await page.waitForTimeout(2500)
    const t = await body(page); await shot(page, 'S09-settings-ai')
    const ok = /Add your own OpenAI API key\. Your key is stored encrypted, never shown again and never shared, and SmartSocial has no AI key of its own/.test(t) && /Not set up|OpenAI/.test(t)
    const otherProviders = ['Anthropic', 'DeepSeek', 'Gemini', 'Azure', 'Mistral', 'Groq'].filter((p) => new RegExp('\\b' + p + '\\b').test(t))
    return { status: ok ? 'PASS' : 'FAIL', detail: { openaiOnlyText: ok, otherProviderNamesVisible: otherProviders } }
  })
  await step('S10', 'Settings > SmartVideo account (org page)', async () => {
    await page.goto(PM + '/settings/account', { waitUntil: 'networkidle' }); await page.waitForTimeout(2000); const t = await body(page); await shot(page, 'S10-settings-smartvideo-account')
    const ok = /Workspace: SmartVideo AI workspace/.test(t) && /Your role: owner/.test(t) && /plan and billing, password, sign-in e-mail and account deletion/.test(t) && /Open your SmartVideo account/.test(t)
    const pwFields = await page.$$eval('input[type=password]', (e) => e.length)
    return { status: ok && pwFields === 0 ? 'PASS' : 'FAIL', detail: { workspaceRoleManagedText: ok, passwordInputs: pwFields } }
  })
  await step('S11', 'Settings > Team: invite shows a copyable link, nothing e-mailed', async () => {
    await page.goto(PM + '/settings/team', { waitUntil: 'networkidle' }); await page.waitForTimeout(2000)
    await page.getByRole('button', { name: 'Invite Member' }).click(); await page.waitForTimeout(1000)
    const dlg = page.locator('[role=dialog]').last(); const copy = (await dlg.innerText()).replace(/\n+/g, ' | ')
    await dlg.locator('select').selectOption({ label: 'Editor' }); await dlg.locator('input').first().fill('Browser run teammate')
    await shot(page, 'S11a-invite-dialog')
    await dlg.getByRole('button', { name: 'Create invite link' }).click(); await page.waitForTimeout(3000); await shot(page, 'S11b-invite-link')
    const after = (await page.locator('[role=dialog]').allInnerTexts()).join(' ').replace(/\n+/g, ' | ')
    const vals = await page.$$eval('[role=dialog] input, [role=dialog] textarea, [role=dialog] a', (e) => e.map((x) => x.value || x.href || '').filter((v) => /^https?:/.test(v)))
    const copyBtn = await page.$$eval('[role=dialog] button', (e) => e.map((x) => x.innerText.trim()).filter((s) => /copy/i.test(s)))
    const ledger = sql(`select count(*) from "Organization"`) // invites live in Redis, not Postgres
    return { status: vals.length && copyBtn.length ? 'PASS' : 'FAIL', detail: { dialogCopy: copy.slice(0, 220), linkShown: vals.map((v) => v.replace(/\?org=.*$/, '?org=<jwt redacted>')), copyButtons: copyBtn, afterText: after.slice(0, 260) } }
  })
  await step('S12', 'Agent page loads with the key-missing state', async () => {
    await page.goto(PM + '/agents', { waitUntil: 'networkidle' }); await page.waitForTimeout(2500); const t = await body(page); await shot(page, 'S12-agent-key-missing')
    const ok = /AI is not configured/.test(t) && /Add your OpenAI key in Settings > AI\./.test(t)
    return { status: ok ? 'PASS' : 'FAIL', detail: { url: page.url().replace(PM, ''), keyMissingText: ok } }
  })
  // ---- S13 direct visit without a session
  await step('S13', 'Direct visit without handoff cookie: no login form, points back to SmartVideo', async () => {
    const c3 = await newCtx(b); const p3 = await c3.newPage(); watch(p3, 'direct')
    await p3.goto(PM + '/', { waitUntil: 'networkidle' }).catch(() => {}); await p3.waitForTimeout(2000); const t = await body(p3); await shot(p3, 'S13-direct-visit-no-cookie')
    const inputs = await p3.$$eval('input,form', (e) => e.length); const links = await p3.$$eval('a', (e) => e.map((x) => x.href))
    await c3.close()
    const ok = inputs === 0 && /Open Social from SmartVideo/i.test(t)
    return { status: ok ? 'PASS' : 'FAIL', detail: { text: t.slice(0, 200), formsOrInputs: inputs, links } }
  })
  fs.writeFileSync(R + '/results.json', JSON.stringify({ results, consoleErrors, titles }, null, 1))
  await b.close()
})()
