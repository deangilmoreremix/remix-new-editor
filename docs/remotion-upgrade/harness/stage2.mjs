// Usage: BASE=http://127.0.0.1:5182 CHROMIUM_PATH=... node stage2.mjs <out.json>
import { chromium } from 'playwright'
import fs from 'node:fs'
const out = process.argv[2]
const BASE = process.env.BASE ?? 'http://127.0.0.1:5182'
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined, args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } })
page.on('pageerror', (e) => console.log('pageerror', e.message.slice(0, 200)))
await page.route('**/*', (r) => (/^https?:\/\/(127\.0\.0\.1|localhost)/.test(r.request().url()) ? r.continue() : r.abort()))
await page.goto(`${BASE}/stage2.html`, { waitUntil: 'load' })
await page.waitForFunction(() => window.__ready === true, null, { timeout: 120000 })
const LONG = 'Zeta one now, Zeta two today, Zeta three here, Zeta four tonight and Zeta five for a long, long line of words that wraps onto several lines'
const TEXT = { headline: 'Fast, friendly repairs\nCall us today\nBook this week', cta: 'Book now\nCall today\nGet a quote', tagline: LONG, offer: 'Save 20% this week\nOn every repair\nBook today', businessName: 'Acme Plumbing and Heating\nof Greater Springfield\nSince 1998' }
const aspects = (process.env.ASPECTS ?? '16:9,9:16,1:1,4:5,4:3,21:9').split(',')
const kinds = (process.env.KINDS ?? 'headline,cta,tagline,offer').split(',')
const ys = (process.env.YS ?? '0.97').split(',').map(Number)
const typo = { fontWeight: 900, italic: true, paragraphSpacing: 0.8 }
const results = []
for (const aspect of aspects) for (const kind of kinds) for (const y of ys) {
  const c = { aspect, kind, y, text: TEXT[kind], typography: kind === 'tagline' ? {} : typo }
  const r = await page.evaluate((c) => window.__run(c), c).catch((e) => ({ case: c, error: String(e).slice(0, 300) }))
  results.push(r)
  const ink = r.afterExport?.ink, f = r.frame
  console.log(aspect.padEnd(5), kind.padEnd(12), 'y', y, '| before', (r.issuesBefore ?? []).map((i) => i.code).join(',') || '-', '| fitted', JSON.stringify(r.fitted), '| after', (r.issuesAfter ?? []).map((i) => i.code).join(',') || '-', '| ink', ink ? `${ink.l}-${ink.r} x ${ink.t}-${ink.b} of ${f?.join('x')}` : (r.error ?? 'none'))
}
fs.writeFileSync(out, JSON.stringify(results, null, 1))
await browser.close()
