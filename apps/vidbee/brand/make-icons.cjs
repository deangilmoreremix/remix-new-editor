// Renders icons/icon.svg to the PNG / ICO sizes the two apps ship (run once; outputs are committed).
// Usage: node apps/vidbee/brand/make-icons.cjs   (needs Playwright's Chromium; PLAYWRIGHT_MODULE=<path> picks another Playwright install)
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright')
const fs = require('fs')
const path = require('path')

const dir = path.join(__dirname, 'icons')
const svg = fs.readFileSync(path.join(dir, 'icon.svg'), 'utf8')
const PNGS = { 'app-icon.png': 512, 'logo192.png': 192, 'logo512.png': 512 }
const ICO_SIZES = [16, 24, 32, 64]

/** Pack PNG buffers into one .ico (PNG-in-ICO, supported by every current browser). */
const ico = (images) => {
  const head = Buffer.alloc(6)
  head.writeUInt16LE(1, 2)
  head.writeUInt16LE(images.length, 4)
  let offset = 6 + 16 * images.length
  const entries = images.map(({ size, data }) => {
    const e = Buffer.alloc(16)
    e.writeUInt8(size >= 256 ? 0 : size, 0)
    e.writeUInt8(size >= 256 ? 0 : size, 1)
    e.writeUInt16LE(1, 4)
    e.writeUInt16LE(32, 6)
    e.writeUInt32LE(data.length, 8)
    e.writeUInt32LE(offset, 12)
    offset += data.length
    return e
  })
  return Buffer.concat([head, ...entries, ...images.map((i) => i.data)])
}

;(async () => {
  const browser = await chromium.launch()
  const render = async (size) => {
    const page = await browser.newPage({ viewport: { width: size, height: size } })
    await page.setContent(`<body style="margin:0;background:transparent">${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body>`)
    const data = await page.screenshot({ omitBackground: true })
    await page.close()
    return data
  }
  for (const [name, size] of Object.entries(PNGS)) fs.writeFileSync(path.join(dir, name), await render(size))
  fs.writeFileSync(path.join(dir, 'favicon.ico'), ico(await Promise.all(ICO_SIZES.map(async (size) => ({ size, data: await render(size) })))))
  await browser.close()
  console.log('icons written to', dir)
})()
