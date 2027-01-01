// host page (fake /social) -> postmill-session -> iframe on handoff URL; returns {page, frame, ...}
const { HOSTS, shot } = require('./lib.cjs')
async function openSocial(ctx, app, user, { timeoutMs = 90000 } = {}) {
  const page = await ctx.newPage()
  const out = { app, user, clicks: 0, frameUrls: [], seen: { signIn: false, input: false, setup: false }, finalPath: null }
  const redact = (u) => String(u).replace(/token=[^&]+/, 'token=<handoff>').replace(/code=[^&#]+/, 'code=<code>').replace(/state=[^&#]+/, 'state=<state>')
  page.on('framenavigated', (fr) => out.frameUrls.push(redact(fr.url())))
  await page.goto(`${HOSTS[app]}/fake-sign-in?user=${user}`)
  await page.goto(`${HOSTS[app]}/social`)
  await page.waitForFunction(() => document.getElementById('s') && document.getElementById('s').dataset.status, null, { timeout: 15000 }).catch(() => {})
  out.functionLine = await page.evaluate(() => document.getElementById('s')?.textContent).catch(() => null)
  const t0 = Date.now()
  const target = () => page.frames().find((x) => x !== page.mainFrame())
  while (Date.now() - t0 < timeoutMs) {
    const fr = target()
    if (fr) {
      try {
        const s = await fr.evaluate(() => ({ inputs: document.querySelectorAll('input[type=password],input[type=email]').length, text: (document.body?.innerText || '').slice(0, 3000), path: location.pathname }))
        if (s.inputs) out.seen.input = true
        if (/sign in with|continue with smartvideo|login with/i.test(s.text)) out.seen.signIn = true
        if (/\/setup/.test(s.path)) out.seen.setup = true
        out.finalPath = s.path
        if (/^\/(launches|dashboard|analytics|media|settings)(\/|$)/.test(s.path)) break
      } catch {}
    }
    await page.waitForTimeout(150)
  }
  out.elapsedMs = Date.now() - t0
  await page.waitForTimeout(2500)
  out.frame = target()
  return { out, page }
}
module.exports = { openSocial }
