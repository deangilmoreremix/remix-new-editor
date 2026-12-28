import { chromium } from '/home/user/remix-new-editor/node_modules/playwright/index.mjs'
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH }); const p = await b.newPage()
await p.goto(`http://localhost:${process.env.PORT}/`, { waitUntil: 'networkidle' }); await p.waitForFunction(() => window.__ready === true)
const ids = (await p.evaluate(() => window.__auditCatalog())).designs.map((d) => d.id)
const ok = []
for (const id of ids) if ((await p.evaluate(([i, a]) => window.__auditSupported(i, a), [id, '16:9'])).supported) ok.push(id)
console.log(ok.join(' ')); await b.close()
