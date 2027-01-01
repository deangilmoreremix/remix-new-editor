import { chromium } from 'playwright'
import { PNG } from 'pngjs'
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const page = await browser.newPage({ viewport: { width: 500, height: 400 }, deviceScaleFactor: 1 })
// vertical-stripe gradient (90deg hard stops) to read the horizontal tile pitch directly
const img = 'linear-gradient(90deg, #000 50%, #fff 50%)'
for (const [size, scale] of [[24, 0.8], [24, 0.9], [20, 0.8], [30, 0.8], [25, 0.8]]) {
  await page.setContent(`<body style="margin:0;background:#fff"><div style="position:absolute;left:10px;top:10px;width:200px;height:20px;background-image:${img};background-size:${size}px ${size}px;transform:scale(${scale});transform-origin:0 0"></div></body>`)
  const p = PNG.sync.read(await page.screenshot({ clip: { x: 0, y: 0, width: 300, height: 60 } }))
  let row = ''; const edges = []
  let prev = null
  for (let x = 0; x < 200; x++) { const v = p.data[(20 * 300 + 10 + x) * 4]; const bit = v < 128 ? 1 : 0; if (prev !== null && bit !== prev) edges.push(x); prev = bit }
  console.log(size, scale, 'ideal pitch', size * scale, 'edges', edges.slice(0, 14).join(' '))
}
await browser.close()
