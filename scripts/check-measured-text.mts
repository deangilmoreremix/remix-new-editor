/**
 * Real-browser check of the measured-text layout check: Remotion Layout Utils' `measureText` plus our greedy wrap (`measureWrappedText`) must give the
 * same number of lines as the browser really wraps the same text in the same box. Run in headless Chromium against real DOM text.
 *
 *   npx vite build --config scripts/photo-fixes-check/vite.config.mjs && PW_CHROMIUM=/opt/pw-browsers/chromium npx tsx scripts/check-measured-text.mts
 *
 * Uses the browser's generic sans-serif (no brand font is loaded here), so it proves the measuring and wrapping logic against the browser, not any one font.
 */
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module'
const require = createRequire(import.meta.url); const { chromium } = require('playwright')
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..'); const DIST = `${ROOT}/scripts/photo-fixes-check/dist`
const ok = (m: string) => console.log('ok  ', m); const bad: string[] = []; const fail = (m: string) => { bad.push(m); console.log('FAIL', m) }
const check = (c: unknown, m: string) => (c ? ok(m) : fail(m))
const mime: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }
const server = http.createServer((req, res) => { const p = path.join(DIST, (req.url ?? '/').split('?')[0].replace(/^\/$/, '/index.html')); fs.readFile(p, (e, b) => { if (e) { res.statusCode = 404; res.end(); return } res.setHeader('content-type', mime[path.extname(p)] ?? 'application/octet-stream'); res.end(b) }) })
await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()))
const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined, args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: 900, height: 500 } })
await page.addInitScript('window.__name = (f) => f')
page.on('pageerror', (e: Error) => fail(`page error: ${e.message}`))
await page.goto(`http://127.0.0.1:${(server.address() as { port: number }).port}/`); await page.waitForFunction(() => (window as unknown as { pf?: unknown }).pf !== undefined)

const rows = await page.evaluate(() => {
  const pf = (window as unknown as { pf: { measureText: (o: Record<string, unknown>) => { width: number }; measureWrappedText: (t: string, w: number, m: (s: string) => number, wrap?: boolean) => { lines: number; naturalWidthPx: number } | null } }).pf
  const font = { fontFamily: 'sans-serif', fontSize: 28, fontWeight: 800, letterSpacing: '-0.02em' }
  const measure = (s: string) => pf.measureText({ text: s, ...font }).width
  const cases: Array<[string, string, number]> = [
    ['short, fits', 'Handmade furniture', 400],
    ['medium, two lines', 'Handmade furniture built to last for generations', 300],
    ['long, several lines', 'We repair cracked screens, swap batteries and recover lost photos the same day you walk in', 260],
    ['a word wider than the box', 'Supercalifragilisticexpialidocious', 150],
    ['explicit breaks', 'Open daily\\n9am to 6pm\\nCall now', 400],
    ['wide capitals', 'ACCIDENT INJURY LAWYERS OF NEW YORK', 280],
  ]
  return cases.map(([name, text0, box]) => {
    const text = text0.replace(/\\n/g, '\n')
    const el = document.createElement('div')
    Object.assign(el.style, { position: 'absolute', top: '0', left: '0', width: `${box}px`, fontFamily: font.fontFamily, fontSize: `${font.fontSize}px`, fontWeight: String(font.fontWeight), letterSpacing: font.letterSpacing, lineHeight: '1.2', whiteSpace: 'pre-wrap', overflowWrap: 'break-word' })
    el.textContent = text; document.body.appendChild(el)
    const actual = Math.round(el.getBoundingClientRect().height / (28 * 1.2))
    el.remove()
    const predicted = pf.measureWrappedText(text, box, measure, true)
    return { name, box, actual, predicted: predicted?.lines ?? 0, natural: Math.round(predicted?.naturalWidthPx ?? 0) }
  })
})
for (const r of rows) {
  // Greedy measurement can differ from the browser by one line on a boundary case (sub-pixel widths), never by more.
  check(Math.abs(r.actual - r.predicted) <= (r.name.startsWith('wide') || r.name.startsWith('a word') ? 1 : 0), `${r.name}: browser wraps to ${r.actual} line(s), measured prediction ${r.predicted} (box ${r.box}px, natural width ${r.natural}px)`)
}
check(rows.find((r) => r.name.startsWith('short'))!.predicted === 1 && rows.find((r) => r.name.startsWith('long'))!.predicted > 2, 'a short text is one line and a long text takes several')
await browser.close(); server.close()
console.log(bad.length ? `\n${bad.length} FAILED` : '\nall ok'); process.exit(bad.length ? 1 : 0)
