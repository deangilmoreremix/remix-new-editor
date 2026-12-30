import { chromium } from 'playwright'
import { PNG } from 'pngjs'
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const page = await browser.newPage({ viewport: { width: 600, height: 700 }, deviceScaleFactor: 1 })
await page.setContent('<html><body style="margin:0;background:#000"></body></html>')
const url = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 480; c.height = 640; const x = c.getContext('2d'); for (let j = 0; j < 16; j++) for (let i = 0; i < 12; i++) { x.fillStyle = (i + j) % 2 ? '#ffffff' : '#e0e0e0'; x.fillRect(i * 40, j * 40, 40, 40) } return c.toDataURL() })
async function dom(style) {
  await page.evaluate(({ url, style }) => { document.body.innerHTML = `<div id=c style="position:absolute;${style}"></div>`; const c = document.getElementById('c'); c.style.cssText += `;background:${url ? `url(${url}) center/cover no-repeat` : '#e8e8e8'}` }, { url: style.includes('PLAIN') ? '' : url, style: style.replace('PLAIN', '') })
  return PNG.sync.read(await page.screenshot({ clip: { x: 0, y: 0, width: 600, height: 700 } }))
}
const g = (p, x, y) => p.data[(y * p.width + x) * 4]
const base = 'left:82.797px;top:108.203px;width:294.125px;height:388.609px;transform:scale(.999094);transform-origin:147.062px 194.305px;'
for (const [nm, st] of [['img r14 ovh op1', base + 'border-radius:14px;overflow:hidden;'], ['img r14 ovh op.9955', base + 'border-radius:14px;overflow:hidden;opacity:.99547;'], ['plain r14 ovh op.9955', 'PLAIN' + base + 'border-radius:14px;overflow:hidden;opacity:.99547;'], ['img r0 op.9955', base + 'opacity:.99547;'], ['img r14 op.9955 noovh', base + 'border-radius:14px;opacity:.99547;']]) {
  const p = await dom(st); const cy = 300
  console.log(nm, 'left x80..86', [80, 81, 82, 83, 84, 85].map((x) => g(p, x, cy)), 'top y106..111', [106, 107, 108, 109, 110].map((y) => g(p, 200, y)))
}
await browser.close()
