import { chromium } from 'playwright'
import { PNG } from 'pngjs'
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const page = await browser.newPage({ viewport: { width: 800, height: 800 }, deviceScaleFactor: 1 })
await page.setContent('<html><body style="margin:0;background:#000"></body></html>')
const mode = process.argv[2]
const rows = []
for (const fr of [0, .1, .2, .3, .4, .5, .6, .7, .8, .9]) {
  const tr = mode === 'scale' ? `transform:scale(1);` : `transform:translate(${fr}px,${fr}px);`
  const extra = mode === 'plain' ? '' : mode === 'noradius' ? '' : ''
  const css = `position:absolute;left:${100 + (mode==='scale'?fr:0)}px;top:${100 + (mode==='scale'?fr:0)}px;width:200px;height:200px;${mode==='noradius'?'':'border-radius:14px;'}${mode==='noovh'?'':'overflow:hidden;'}${mode==='plain'?'':tr}background:#fff;`
  await page.evaluate((c) => { document.body.innerHTML = `<div style="${c}"></div>` }, css)
  const p = PNG.sync.read(await page.screenshot())
  const g = (x, y) => p.data[(y * 800 + x) * 4] / 255
  console.log(mode, 'frac', fr, 'left px100', g(100, 200).toFixed(3), 'top px100', g(200, 100).toFixed(3), ' right px299/300', g(299, 200).toFixed(3), g(300, 200).toFixed(3), 'bottom px299/300', g(200, 299).toFixed(3), g(200, 300).toFixed(3))
}
await browser.close()
