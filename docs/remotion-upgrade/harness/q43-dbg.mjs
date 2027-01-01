import { chromium } from 'playwright'
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const page = await browser.newPage({ viewport: { width: 500, height: 400 } })
await page.setContent('<body style="margin:0"><canvas id=c width=300 height=240></canvas></body>')
const r = await page.evaluate(() => {
  const mk = (ctx) => { const g = ctx.createLinearGradient(0, 20, 20, 0)  // approximating 45deg
    return g }
  const t = document.createElement('canvas'); t.width = 20; t.height = 20; const tc = t.getContext('2d')
  const cv = document.getElementById('c'), ctx = cv.getContext('2d')
  const g = tc.createLinearGradient(0,20,20,0); g.addColorStop(.25,'#000'); g.addColorStop(.25,'#fff'); g.addColorStop(.5,'#fff');g.addColorStop(.5,'#000'); g.addColorStop(.75,'#000'); g.addColorStop(.75,'#fff')
  tc.fillStyle = g; tc.fillRect(0,0,20,20)
  const ref = tc.getImageData(0,0,20,20).data
  ctx.translate(10, 10)
  for (let x = 0; x < 200; x += 20) ctx.drawImage(t, x, 0)
  let bad = 0
  for (let i = 0; i < 10; i++) { const d = ctx.getImageData(10 + i*20, 10, 20, 20).data; let n = 0; for (let k = 0; k < d.length; k++) if (d[k] !== ref[k]) n++; bad += n }
  return bad
})
console.log('getImageData mismatches', r)
await browser.close()
