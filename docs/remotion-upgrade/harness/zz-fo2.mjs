import { setup } from './zz-sa.mjs'
const { browser, page, url } = await setup()
const [l,t,w,h,s] = [392.921875,599.171875,294.140625,345.4375,1.0189069891904385]
const variants = {
  base: { origin: `${w/2}px ${h/2}px`, bg: `url(${url}) center/cover no-repeat`, ovh: false, W: 1000, H: 1000 },
  origin50: { origin: '50% 50%', bg: `url(${url}) center/cover no-repeat`, ovh: false, W: 1000, H: 1000 },
  bgshort: { origin: `${w/2}px ${h/2}px`, bg: `url(${url}) 50% 50% / cover no-repeat`, ovh: false, W: 1000, H: 1000 },
  ovh: { origin: `${w/2}px ${h/2}px`, bg: `url(${url}) center/cover no-repeat`, ovh: true, W: 1000, H: 1000 },
  size700: { origin: `${w/2}px ${h/2}px`, bg: `url(${url}) center/cover no-repeat`, ovh: false, W: 700, H: 960 },
  size700ovh: { origin: '50% 50%', bg: `url(${url}) 50% 50% / cover no-repeat`, ovh: true, W: 700, H: 960 },
}
for (const [n, v] of Object.entries(variants)) {
  const css = `position:absolute;left:${l}px;top:${t}px;width:${w}px;height:${h}px;border-radius:14px;overflow:hidden;transform:scale(${s});transform-origin:${v.origin};background:${v.bg}`
  const res = await page.evaluate(async ({ css, W, H, ovh }) => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><foreignObject width="${W}" height="${H}"><div xmlns="http://www.w3.org/1999/xhtml" style="position:relative;width:${W}px;height:${H}px;background:#000;${ovh ? 'overflow:hidden' : ''}"><div style="${css.replace(/"/g, "'")}"></div></div></foreignObject></svg>`
    const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); await img.decode()
    const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'); x.drawImage(img, 0, 0)
    const d = x.getImageData(0, 0, W, H).data
    return [d[(770 * W + 390) * 4] / 255, d[(770 * W + 391) * 4] / 255]
  }, { css, W: v.W, H: v.H, ovh: v.ovh })
  console.log(n, res.map((x) => x.toFixed(3)).join(' '))
}
await browser.close()
