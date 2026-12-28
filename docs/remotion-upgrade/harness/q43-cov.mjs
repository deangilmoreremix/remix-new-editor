import { chromium } from 'playwright'
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const page = await browser.newPage()
await page.setContent('<body></body>')
console.log(await page.evaluate(() => {
  const mk = () => { const c = document.createElement('canvas'); c.width = 400; c.height = 400; return c }
  const out = {}
  for (const op of ['fill', 'mask', 'both']) {
    const c = mk(), x = c.getContext('2d'); x.translate(250, 160); x.scale(0.9, 0.9); x.translate(-250, -160)
    // padding box left = 100 + 4 -> device 250 - 150*.9 + 3.6 = 118.6
    if (op === 'fill' || op === 'both') { x.fillStyle = '#d63c7c'; x.fillRect(104, 64, 292, 192) }
    if (op === 'mask' || op === 'both') { if (op === 'mask') { x.fillStyle = '#d63c7c'; x.fillRect(0, 0, 400, 400) } x.globalCompositeOperation = 'destination-in'; x.fillStyle = '#000'; x.beginPath(); x.rect(104, 64, 292, 192); x.fill() }
    out[op] = [118, 119].map((px) => Array.from(x.getImageData(px, 160, 1, 1).data).join(','))
  }
  return JSON.stringify(out)
}))
await browser.close()
