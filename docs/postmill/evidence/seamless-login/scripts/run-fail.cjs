// Failure path: the OIDC code exchange is made to fail (broker started with a different client secret). Shows the message, the
// retry link, and that automatic attempts are capped (no redirect loop).
const L = require('./lib.cjs')
;(async () => {
  const b = await L.launch(); const ctx = await L.newCtx(b)
  const R = { steps: [] }
  const a = await L.openSocial(ctx, L.HOSTS.remix, 'user_sl_fail', { timeoutMs: 7000, until: () => false })
  const page = a.page; const fr = () => page.frames().find((x) => x !== page.mainFrame())
  const snap = async (label) => { const f = fr(); const url = L.redact(f.url()); const text = (await f.locator('body').innerText()).replace(/\n+/g, ' | ').slice(0, 260); R.steps.push({ label, url, text }); return { url, text } }
  await snap('1 after first automatic attempt (code exchange fails)')
  await L.shot(page, 'fail-1-sign-in-failed')
  await fr().getByText('Back to login').click(); await page.waitForTimeout(5000)
  await snap('2 after clicking Back to login: second automatic attempt, fails again')
  await fr().getByText('Back to login').click().catch(() => {}); await page.waitForTimeout(5000)
  const last = await snap('3 after Back to login again: automatic attempts are capped')
  await L.shot(page, 'fail-2-capped-with-retry')
  R.cappedMessageShown = /could not sign you in automatically/.test(last.text)
  R.retryLinkPresent = (await fr().getByText('Try again').count()) > 0
  R.attemptsStored = await fr().evaluate(() => sessionStorage.getItem('postmill:smartvideo-sso-attempts'))
  R.frameUrlsSeen = a.out.frameUrls.length
  L.save('failure-no-loop', R); console.log(JSON.stringify(R, null, 1)); await b.close()
})().catch((e) => { console.error(e); process.exit(1) })
