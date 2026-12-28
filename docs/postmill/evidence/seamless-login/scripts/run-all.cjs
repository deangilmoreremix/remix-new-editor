// Seamless-login evidence on the LOCAL rig (simulated Clerk, real host functions, real broker, patched Postmill). No clicks in the happy paths.
const L = require('./lib.cjs')
const { execSync } = require('child_process')
const R = {}
const users = (pat) => L.sql(`select u."providerName",u."providerId",u.email,u.activated,o.name as org,(o."setupCompletedAt" is not null) as setup_done from postmill."User" u join postmill."UserOrganization" uo on uo."userId"=u.id join postmill."Organization" o on o.id=uo."organizationId" where u."providerId" like '${pat}' order by u."createdAt"`)
const noWall = (o) => !o.seen.signInWithButton && !o.seen.companyField && !o.seen.emailOrPasswordInput && !o.seen.setupWizard && o.popups.length === 0 && o.clicks === 0
;(async () => {
  const b = await L.launch()
  // ---- (0) configuration of the rig for this run
  R.rig = { smartvideoSso: '1', disableRegistration: 'true', canRegister: await (await fetch(L.PM + '/api/auth/can-register')).json(), providers: await (await fetch(L.PM + '/api/auth/providers')).json().then((j) => j.providers.map((p) => p.provider)) }

  // ---- (i-a) first-time user, host iframe -> dashboard, zero clicks
  R.firstBefore = users('smartvid:user_sl_ada')
  const ctx1 = await L.newCtx(b)
  const a = await L.openSocial(ctx1, L.HOSTS.remix, 'user_sl_ada', { shotName: 'i-first-time-dashboard' })
  R.firstTime = { ...a.out, noLoginOrWizardOrCompanyOrPopup: noWall(a.out) }
  R.firstAfter = users('smartvid:user_sl_ada')
  R.firstTime.cookies = (await ctx1.cookies(L.PM)).map((c) => ({ name: c.name, secure: c.secure, httpOnly: c.httpOnly, sameSite: c.sameSite }))

  // ---- (vi) AI Designer + Agent remain gated (same session, no AI call)
  const page1 = a.page
  const outbound = []; page1.on('request', (r) => { const u = r.url(); if (!/smartvid\.test|localhost/.test(u) && !/^(data|blob):/.test(u)) outbound.push(u.slice(0, 90)) })
  const ai = await ctx1.newPage()
  await ai.setViewportSize({ width: 1440, height: 900 })
  await ai.goto(L.PM + '/media/ai-designer'); await ai.waitForTimeout(4500)
  const apiCalls = []; ai.on('response', (r) => { if (/\/api\//.test(r.url()) || /5605/.test(r.url())) apiCalls.push(`${r.request().method()} ${r.status()} ${new URL(r.url()).pathname.slice(0, 70)}`) })
  await ai.getByText('Instagram Post').first().click().catch(() => {})
  await ai.getByText('Prompt', { exact: true }).first().click().catch(() => {})
  await ai.locator('textarea').first().fill('Launch post for our autumn coffee blend, warm and editorial').catch(() => {})
  await ai.getByRole('button', { name: 'Start designing' }).click({ timeout: 8000 }).catch(() => {})
  await ai.waitForTimeout(5000)
  const body = await ai.locator('body').innerText()
  const at = body.indexOf("isn't configured")
  R.aiDesigner = {
    gateText: at > -1 ? body.slice(Math.max(0, at - 40), at + 330).replace(/\n+/g, ' | ') : null,
    gateShown: at > -1,
    wizardRedirect: /\/setup/.test(ai.url()),
    aiProviderConfigRows: L.sql(`select count(*) from postmill."AIOrgProviderConfig"`),
    aiDesignerSessions: L.sql(`select count(*) from postmill."AiDesignerSession"`),
    externalRequests: [...new Set(outbound)],
  }
  await ai.setViewportSize({ width: 1280, height: 860 }); await ai.evaluate(() => window.scrollTo(0, 0)); await L.shot(ai, 'vi-ai-designer-gated')
  const ag = await ctx1.newPage(); await ag.goto(L.PM + '/agents'); await ag.waitForTimeout(4500)
  const agText = (await ag.locator('body').innerText()).replace(/\n+/g, ' | ')
  R.agents = { url: ag.url(), notConfiguredShown: /not configured|add your|connect an? (AI|LLM)|isn't configured|No AI provider/i.test(agText), excerpt: agText.slice(0, 400) }
  await L.shot(ag, 'vi-agents-gated')

  // ---- (i-b) returning user: new browser context (no Postmill cookies), same customer
  const ctx2 = await L.newCtx(b)
  const before = L.sql(`select count(*) from postmill."User" where "providerId"='smartvid:user_sl_ada'`) + '/' + L.sql(`select count(*) from postmill."Organization"`)
  const r2 = await L.openSocial(ctx2, L.HOSTS.remix, 'user_sl_ada', { shotName: 'i-returning-dashboard' })
  R.returning = { ...r2.out, noLoginOrWizardOrCompanyOrPopup: noWall(r2.out), usersOrgsBefore: before, usersOrgsAfter: L.sql(`select count(*) from postmill."User" where "providerId"='smartvid:user_sl_ada'`) + '/' + L.sql(`select count(*) from postmill."Organization"`) }

  // ---- (i-c) first-time user from the OTHER host app (go) with its own first sign-in
  const ctx3 = await L.newCtx(b)
  const g = await L.openSocial(ctx3, L.HOSTS.go, 'user_sl_gia', { shotName: 'i-go-first-time-dashboard' })
  R.goFirstTime = { ...g.out, noLoginOrWizardOrCompanyOrPopup: noWall(g.out), db: users('go:user_sl_gia') }

  // ---- (iv) same Clerk id in both apps -> two separate Postmill users and organizations
  const c4 = await L.newCtx(b); const s1 = await L.openSocial(c4, L.HOSTS.remix, 'user_sl_bo')
  const c5 = await L.newCtx(b); const s2 = await L.openSocial(c5, L.HOSTS.go, 'user_sl_bo', { shotName: 'iv-go-same-clerk-id' })
  R.separateUsers = { remix: { final: s1.out.finalFrameUrl, noWall: noWall(s1.out) }, go: { final: s2.out.finalFrameUrl, noWall: noWall(s2.out) }, db: users('%:user_sl_bo'), distinctUserIds: L.sql(`select count(distinct id) from postmill."User" where "providerId" like '%:user_sl_bo'`), distinctOrgs: L.sql(`select count(distinct uo."organizationId") from postmill."UserOrganization" uo join postmill."User" u on u.id=uo."userId" where u."providerId" like '%:user_sl_bo'`) }

  // ---- (v) SSO provisioning with registration closed (the rig runs DISABLE_REGISTRATION=true for everything above too)
  const reg = await (await fetch(L.PM + '/api/auth/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ provider: 'LOCAL', email: 'someone@example.com', password: 'password123', name: 'Some One', company: 'Some Co' }) }))
  const regC = await L.newCtx(b); const rr = await L.openSocial(regC, L.HOSTS.remix, 'user_sl_reg', { shotName: 'v-registration-closed-first-time' })
  R.registrationClosed = { disableRegistration: true, canRegister: R.rig.canRegister, emailPasswordSignUp: { status: reg.status, body: (await reg.text()).slice(0, 120) }, ssoFirstTime: { final: rr.out.finalFrameUrl, noWall: noWall(rr.out), db: users('smartvid:user_sl_reg') } }

  // ---- (ii) direct visit, no handoff cookie: branded page, no form
  const dctx = await L.newCtx(b); const dp = await dctx.newPage()
  const statuses = []; dp.on('response', (r) => { if (r.request().resourceType() === 'document') statuses.push(`${r.status()} ${L.redact(r.url()).slice(0, 110)}`) })
  await dp.goto(L.PM + '/'); await dp.waitForTimeout(6000)
  const dtxt = await dp.locator('body').innerText()
  R.directVisit = { finalUrl: L.redact(dp.url()), documentResponses: statuses, text: dtxt.replace(/\n+/g, ' | '), formsOrInputs: await dp.locator('form, input, textarea, button').count(), links: await dp.locator('a').evaluateAll((as) => as.map((a) => a.href)) }
  await L.shot(dp, 'ii-direct-visit-no-cookie')
  const raw = await fetch(L.PM + '/sso/authorize?client_id=' + encodeURIComponent(process.env.POSTMILL_OAUTH_CLIENT_ID || '') + '&response_type=code&redirect_uri=' + encodeURIComponent(L.PM + '/settings'), { redirect: 'manual' })
  R.directVisit.rawAuthorize = { status: raw.status, contentType: raw.headers.get('content-type'), cacheControl: raw.headers.get('cache-control') }

  // ---- (iii) replayed handoff
  const ctxA = await L.newCtx(b), ctxB = await L.newCtx(b)
  const pa = await ctxA.newPage(); await pa.goto(L.HOSTS.remix + '/')
  const tok = await L.mint('sub=user_sl_ada')
  const fn = await pa.evaluate(async (t) => (await fetch('/.netlify/functions/postmill-session', { method: 'POST', headers: { Authorization: 'Bearer ' + t } })).json(), tok)
  const first = await pa.goto(fn.url); await pa.waitForTimeout(3500)
  const pb = await ctxB.newPage(); const second = await pb.goto(fn.url)
  const secondBody = await pb.locator('body').innerText()
  R.replay = { firstStatusAfterRedirects: first.status(), firstFinal: L.redact(pa.url()), secondStatus: second.status(), secondBody, secondFinal: L.redact(pb.url()) }

  // ---- unchanged: entitlement
  const ne = await L.openSocial(await L.newCtx(b), L.HOSTS.remix, 'user_sl_noent', { fea: '' })
  R.notEntitled = { functionStatus: ne.out.functionStatus, error: ne.out.functionError }

  // ---- DB summary (only this run's seamless users)
  R.dbSeamlessUsers = users('%user_sl_%')
  L.save('seamless-login', R)
  console.log(JSON.stringify(R, (k, v) => (k === 'samples' ? undefined : v), 1).slice(0, 9000))
  await b.close()
})().catch((e) => { console.error(e); process.exit(1) })
