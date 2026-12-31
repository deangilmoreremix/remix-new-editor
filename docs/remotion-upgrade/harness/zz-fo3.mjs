import { setup } from './zz-sa.mjs'
const { browser, page, url } = await setup()
const [l,t,w,h,s] = [392.921875,599.171875,294.140625,345.4375,1.0189069891904385]
const variants = {
  absolute: { dx: 0, dy: 0, ex: 390, ey: 770 },
  shift_387_592: { dx: -387, dy: -592, ex: 3, ey: 178 },
  shift_100_100: { dx: -100, dy: -100, ex: 290, ey: 670 },
  shift_1_0: { dx: -1, dy: 0, ex: 389, ey: 770 },
  shift_300_500: { dx: -300, dy: -500, ex: 90, ey: 270 },
}
for (const [n, v] of Object.entries(variants)) {
  const css = `position:absolute;left:${l + v.dx}px;top:${t + v.dy}px;width:${w}px;height:${h}px;border-radius:14px;overflow:hidden;transform:scale(${s});transform-origin:50% 50%;background:url(${url}) 50% 50% / cover no-repeat`
  const res = await page.evaluate(async ({ css, W, H, ovh, ex, ey }) => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><foreignObject width="${W}" height="${H}"><div xmlns="http://www.w3.org/1999/xhtml" style="position:relative;width:${W}px;height:${H}px;background:#000;${ovh ? 'overflow:hidden' : ''}"><div style="${css.replace(/"/g, "'")}"></div></div></foreignObject></svg>`
    const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); await img.decode()
    const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'); x.drawImage(img, 0, 0)
    const d = x.getImageData(0, 0, W, H).data
    return [d[(ey * W + ex) * 4] / 255, d[(ey * W + ex + 1) * 4] / 255]
  }, { css, W: 1000, H: 1000, ovh: true, ex: v.ex, ey: v.ey })
  console.log(n, res.map((x) => x.toFixed(3)).join(' '))
}
await browser.close()
