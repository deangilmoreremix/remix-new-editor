const { launch, newCtx, shot, PM, sql, fs, R } = require('./lib.cjs'); const { openSocial } = require('./login.cjs')
const body = async (p) => (await p.innerText('body')).replace(/\n+/g, ' | ')
;(async () => {
  const b = await launch(); const ctx = await newCtx(b); await openSocial(ctx, 'smartvid', 'ada'); const page = await ctx.newPage(); const types = []
  page.on('request', (r) => { if (r.method() !== 'GET' && /\/api\/posts(\?|$)/.test(r.url())) types.push(JSON.parse(r.postData() || '{}').type) })
  await page.goto(PM + '/dashboard', { waitUntil: 'networkidle' }); await page.waitForTimeout(1500)
  await page.getByText("Don't show tours again").click({ timeout: 3000 }).catch(() => {}); await page.getByRole('button', { name: 'Skip tour' }).click({ timeout: 3000 }).catch(() => {})
  await page.getByRole('button', { name: /New post/ }).first().click(); await page.waitForTimeout(2500)
  await page.getByText("Don't show tours again").click({ timeout: 3000 }).catch(() => {}); await page.getByRole('button', { name: 'Skip tour' }).click({ timeout: 3000 }).catch(() => {}); await page.waitForTimeout(500)
  await page.getByText('Edit channels').click(); await page.waitForTimeout(800)
  await page.getByText('X (MuAPI)', { exact: true }).first().click(); await page.getByRole('button', { name: 'Done' }).click(); await page.waitForTimeout(1200)
  await page.locator('.ProseMirror, [contenteditable=true]').first().click(); await page.keyboard.type('MuAPI planning-only probe'); await page.waitForTimeout(800)
  const t0 = await body(page); await shot(page, 'S15a-composer-muapi-x')
  await page.getByRole('button', { name: 'Plan for now' }).click(); await page.waitForTimeout(1500); await page.getByRole('button', { name: 'Plan for now' }).last().click().catch(() => {}); await page.waitForTimeout(3500)
  const t = await body(page); await shot(page, 'S15b-muapi-plan-for-now')
  const row = sql(`select state||'|'||coalesce("releaseURL",'') from "Post" where content like '%MuAPI planning-only probe%'`)
  const out = { requestTypes: types, previewNote: /general preview|platform-specific preview/i.test(t0) ? t0.match(/[^|]*preview[^|]*/i)?.[0] : null, notPublishedMessage: /Not published/.test(t), dbRow: row, text: t.slice(0, 250) }
  console.log(JSON.stringify(out)); fs.writeFileSync(R + '/mu-results.json', JSON.stringify(out, null, 1)); await b.close()
})()
